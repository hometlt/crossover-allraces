// Builds the asset archives of dist/ from their source mods: merged packs, the two halves of
// Grey Goo and the single-source packs, then rewrites dist/Separate-Assets.build.json.
// The Brood War pair has its own script (pack-broodwar-assets.mjs) and is only listed here.
// Usage: node tools/pack-asset-groups.mjs [PackName ...]  (packs already at this compression are skipped)
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readdir,readFile,rename,rm,stat,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {deflateSync} from 'node:zlib'
import {packCompressedMpq} from './pack-mpq.mjs'
import {ignoredBuildPaths} from './build-ignore.mjs'
import {ddsToDxt5} from './dds-dxt5.mjs'
import {capDds} from './dds-cap.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const mods=path.resolve(root,'..')
const dist=process.env.CROSSOVER_ALLRACES_DIST ?? path.join(root,'dist')
const maxTexture=Number(process.env.CROSSOVER_ALLRACES_MAX_TEXTURE ?? 512)
const modkit=process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/Projects/ModKit/modkit-extensions-blizzard'
const load=file=>import(pathToFileURL(path.resolve(modkit,file)).href)
const {openMpqArchiveLayer}=await load('mpq/dist/mpq/layer-node.js')
const {replaceDocumentHeaderDependencies}=await load('starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js')
// LZMA (18) with 512 KiB sectors: 38% smaller than bzip2/64K on models, 14% on textures.
const compression=Number(process.env.CROSSOVER_ALLRACES_COMPRESSION ?? 18)
const sectorSize=Number(process.env.CROSSOVER_ALLRACES_SECTOR_SIZE ?? 524288)
const limit=300*1024**2

const allraces=name=>`crossover-allraces/assets/${name}-Assets`
const tiberium=name=>`crossover-tiberium/assets/${name}`
const library=name=>`crossover-library/mods/${name}`
const greygoo='crossover-greygoo/assets/GreyGooAssets'
const humansBeta=member=>{const lower=member.toLowerCase(); return !lower.includes('shroud') && (lower.includes('beta') || lower.includes('human'))}

const halo=['crossover-halo/assets/halo-wars-assets']
const stormgate=['crossover-stormgate/assets/stormgate-assets']
const warhammer=['wh-assets','wh-tyranid-assets','wh-dow-assets'].map(name=>`crossover-warhammer/assets/${name}`)
const htxl=['crossover-starwars/assets/eaw-unit-models',
  ...['CovertOps','Golden','HTXL','IhanRii','Moebius','Purifier','Taldarim','Umoya','Webby'].map(name=>`crossover-htxl/assets/${name}-Assets`)]
// A set too large for one archive is cut into `count` archives of equal packed size (estimated by deflate), in path order.
const split=(name,sources,count)=>Array.from({length:count},(_,index)=>({name:`${name}-${index+1}`,sources,dxt5:true,part:[index,count]}))

// Order is the dependency order of the extension: a later pack wins on the same path.
// In a pack the first source gives the metadata, later sources win on the same asset path.
const packs=[
  {name:'common-assets',sources:['crossover-library/assets/common-assets',
    ...['ViseAIData','RTSAircraft','RTSPower','RTSShared','RTSNaval'].map(library)]},
  {name:'tib-assets',sources:[tiberium('tib-assets')]},
  {name:'tib-sounds',sources:[tiberium('tib-sounds')]},
  {name:'red-assets',sources:[tiberium('red-assets')]},
  {name:'cnc-music',sources:[tiberium('cnc-music')]},
  // Protoss/zerg-like factions first: the Terran sources win on the few paths they share.
  {name:'allraces-assets',sources:['Scion','Dragons','Hybrids','Synoid','TalDarim','UPL','UED','Umojan'].map(allraces)},
  {name:'luxoria-hyperwar-assets',sources:[allraces('Luxoria'),'crossover-warcraft/assets/Hyperwar-Versus-Vise-Assets']},
  {name:'broodwar-assets-graphics',external:true},
  {name:'broodwar-assets-sounds',external:true},
  // Uncompressed textures are recompressed to DXT5 so that Humans and Beta fit one archive.
  {name:'greygoo-assets-humans-beta',sources:[greygoo],keep:humansBeta,dxt5:true},
  {name:'greygoo-assets-shroud-goo',sources:[greygoo],keep:member=>!humansBeta(member),dxt5:true},
  {name:'generals-assets',sources:['crossover-generals/assets/generals-assets']},
  {name:'emperor-warzone-battleaces-assets',sources:['crossover-emperor/assets/Emperor-Assets',
    'crossover-warzone/assets/WarZone-Assets','crossover-battleaces/assets/battleaces-assets']},
  {name:'halo-assets',sources:halo,dxt5:true},
  {name:'stormgate-assets',sources:stormgate,dxt5:true},
  ...split('warhammer-assets',warhammer,3),
  {name:'htxl-eaw-assets',sources:htxl,dxt5:true},
]
const isMetadata=member=>/^(?:DocumentInfo|DocumentHeader|ComponentList\.SC2Components|PreloadAssetDB\.txt|Triggers|[^/]+\.version)$/i.test(member)
  || /(?:^|\/)LocalizedData\/[^/]*Strings\.txt$/i.test(member)
const isLibraryAsset=member=>/^(?:[^/]+\.SC2Assets|Assets)\//i.test(member)
// Only the full bnet spelling survives: the Editor lists a bare or backslashed stock path as a second, nameless mod.
const stockDependency=value=>/^bnet:[^,]+,file:Mods\/[^\\/]+\.SC2Mod$/i.test(value)

async function sourceFolder(source){
  const parent=path.join(mods,path.dirname(source))
  const entry=(await readdir(parent)).find(name=>name.toLowerCase()===path.basename(source).toLowerCase()+'.sc2mod')
  assert(entry,'Missing '+source)
  return path.join(parent,entry)
}

await mkdir(dist,{recursive:true})
const work=await mkdtemp(path.join(process.env.CROSSOVER_ALLRACES_WORK ?? 'C:/Temp/crossover-allraces/asset-pack','group-'))
const only=process.argv.slice(2)
for(const pack of packs){
  if(pack.external || (only.length && !only.includes(pack.name))) continue
  const report=path.join(dist,pack.name+'.build.json'), output=path.join(dist,pack.name+'.SC2Mod')
  const previous=await readFile(report,'utf8').then(JSON.parse,()=>undefined)
  if(previous?.compression===compression && previous.maxTexture===maxTexture && previous.sectorSize===sectorSize && previous.sources?.join()===pack.sources.join() && previous.part?.join()===pack.part?.join()
    && previous.dependencies?.every(stockDependency)) continue
  const started=Date.now(), files=new Map()
  let replaced=0, ignoredCount=0
  for(const [index,source] of pack.sources.entries()){
    const folder=await sourceFolder(source)
    const relative=[]
    for(const entry of await readdir(folder,{recursive:true,withFileTypes:true}))
      if(entry.isFile()) relative.push(path.relative(folder,path.join(entry.parentPath,entry.name)).replaceAll('\\','/'))
    const inProject=member=>path.relative(root,path.join(folder,member)).replaceAll('\\','/')
    const ignored=source.startsWith('crossover-allraces/')
      ? await ignoredBuildPaths({root,work,paths:relative.map(inProject)}) : new Set()
    ignoredCount+=ignored.size
    for(const member of relative){
      if(ignored.has(inProject(member))) continue
      if(source.startsWith('crossover-library/mods/')){ if(!isLibraryAsset(member)) continue }
      else if(index && isMetadata(member)) continue
      if(pack.keep && !isMetadata(member) && !pack.keep(member)) continue
      const bytes=await readFile(path.join(folder,member)), key=member.toLowerCase(), earlier=files.get(key)
      if(earlier && !earlier.bytes.equals(bytes)){ replaced++; console.log('  replaced',pack.name,member,'by',source) }
      files.set(key,{path:member,bytes})
    }
  }
  let list=[...files.values()]
  let recompressed=0
  if(pack.dxt5) for(const file of list){
    const copy=/\.dds$/i.test(file.path) && ddsToDxt5(file.bytes,file.path)
    if(copy){ file.bytes=copy; recompressed++ }
  }
  let capped=0
  for(const file of list){
    const copy=/\.dds$/i.test(file.path) && capDds(file.bytes,file.path,maxTexture)
    if(copy){ file.bytes=copy; capped++ }
  }
  if(pack.part){
    const [index,count]=pack.part
    const assets=list.filter(file=>!isMetadata(file.path)).sort((a,b)=>a.path.toLowerCase()<b.path.toLowerCase()?-1:1)
    const weights=new Map(assets.map(file=>[file,deflateSync(file.bytes,{level:1}).length]))
    const total=assets.reduce((sum,file)=>sum+weights.get(file),0)
    let before=0
    const mine=assets.filter(file=>{const at=Math.min(count-1,Math.floor((before+weights.get(file)/2)*count/total)); before+=weights.get(file); return at===index})
    list=[...list.filter(file=>isMetadata(file.path)),...mine]
  }
  const info=files.get('documentinfo'), header=files.get('documentheader')
  assert(info && header,pack.name+': DocumentInfo and DocumentHeader')
  let text=info.bytes.toString('utf8')
  const block=text.match(/<Dependencies>[\s\S]*?<\/Dependencies>/)?.[0]
  const dependencies=(block?[...block.matchAll(/<Value>([^<]+)<\/Value>/g)].map(match=>match[1]):[]).filter(stockDependency)
  if(block) text=text.replace(block,dependencies.length
    ?'<Dependencies>\n'+dependencies.map(value=>`        <Value>${value}</Value>\n`).join('')+'    </Dependencies>':'<Dependencies/>')
  info.bytes=Buffer.from(text)
  header.bytes=Buffer.from(replaceDocumentHeaderDependencies(new Uint8Array(header.bytes),dependencies))
  const stage=output+'.tmp'
  await rm(stage,{force:true})
  const bytes=await packCompressedMpq({work,stage,files:list,openMpqArchiveLayer,mpqcli:{compression,sectorSize}})
  await rename(stage,output)
  const sourceBytes=list.reduce((sum,file)=>sum+file.bytes.length,0)
  await writeFile(report,JSON.stringify({sources:pack.sources,bytes,sourceBytes,files:list.length,part:pack.part,replaced,recompressed,capped,maxTexture,ignored:ignoredCount,compression,sectorSize,dependencies},null,2)+'\n')
  for(const entry of await readdir(work)) if(entry.startsWith('mpq-files-')) await rm(path.join(work,entry),{recursive:true,force:true})
  console.log(pack.name,(bytes/1024**2).toFixed(1),'MiB,',list.length,'files,',Math.round((Date.now()-started)/1000)+'s',bytes<=limit?'':'OVER THE LIMIT')
}

// The manifest changes only when every listed pack exists.
const manifestPath=path.join(dist,'Separate-Assets.build.json')
const manifest=JSON.parse(await readFile(manifestPath,'utf8'))
const packages=[]
for(const pack of packs){
  const size=await stat(path.join(dist,pack.name+'.SC2Mod')).then(value=>value.size,()=>undefined)
  if(size===undefined){ console.log('manifest unchanged, missing',pack.name); process.exit(0) }
  packages.push({name:pack.name+'.SC2Mod',bytes:size,source:pack.external?'crossover-broodwar/assets':pack.sources.join(' + ')})
}
manifest.packages=packages
manifest.bundledSources=[...new Set([...manifest.bundledSources,
  ...await Promise.all(packs.flatMap(pack=>pack.sources ?? []).filter(source=>!source.startsWith('crossover-library/mods/'))
    .map(async source=>'Mods/'+path.relative(mods,await sourceFolder(source)).replaceAll('\\','/')))])]
await writeFile(manifestPath,JSON.stringify(manifest,null,2))
console.log('packages',packages.length)
