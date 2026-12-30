// Packs every asset mod of the CNC chain into dist/ as its own archive, without trimming files.
// Asset packs never depend on data mods: the merged extension mod brings the shared libraries itself.
// Usage: node tools/pack-assets-each.mjs [ModName ...]  (finished packs are skipped)
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readdir,readFile,rename,rm,stat,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {packCompressedMpq} from './pack-mpq.mjs'
import {ignoredBuildPaths} from './build-ignore.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const mods=path.resolve(root,'..')
const modkit=process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/Projects/ModKit/modkit-extensions-blizzard'
const load=file=>import(pathToFileURL(path.resolve(modkit,file)).href)
const {openMpqArchiveLayer}=await load('mpq/dist/mpq/layer-node.js')
const {replaceDocumentHeaderDependencies}=await load('starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js')
const work=await mkdtemp(path.join(process.env.CROSSOVER_ALLRACES_WORK ?? 'C:/Temp/crossover-allraces/asset-pack','each-'))
const dist=path.join(root,'dist')
// bzip2 with 64 KiB sectors: smallest of zlib/bzip2 on Umojan-Assets (30.8 MB against 33.9 MB for zlib).
const compression=Number(process.env.CROSSOVER_ALLRACES_COMPRESSION ?? 16)
const sectorSize=Number(process.env.CROSSOVER_ALLRACES_SECTOR_SIZE ?? 65536)

export const assetSources=[
  'crossover-library/assets/common-assets',
  ...['tib-assets','tib-sounds','red-assets','cnc-music'].map(name=>'crossover-tiberium/assets/'+name),
  ...['Dragons','Hybrids','Luxoria','Scion','Synoid','TalDarim','UED','UPL','Umojan'].map(name=>`crossover-allraces/assets/${name}-Assets`),
  ...['','-localized','-protoss','-terran','-zerg'].map(suffix=>'crossover-broodwar/assets/scevo-assets'+suffix),
  'crossover-warcraft/assets/Hyperwar-Versus-Vise-Assets','crossover-greygoo/assets/GreyGooAssets',
  'crossover-generals/assets/generals-assets','crossover-emperor/assets/Emperor-Assets',
  'crossover-warzone/assets/WarZone-Assets','crossover-battleaces/assets/battleaces-assets',
]
const names=new Map(assetSources.map(source=>[path.basename(source).toLowerCase(),path.basename(source)]))

/** Source dependencies of a pack: packed siblings move to dist, data libraries are dropped. */
function packedDependencies(values){
  return values.flatMap(value=>{
    const normal=value.replaceAll('\\','/')
    const name=normal.match(/file:Mods\/(?:.+\/)?([^/]+)\.SC2Mod$/i)?.[1]
    assert(name,'Unexpected dependency '+value)
    if(/file:Mods\/crossover-library\/(?:mods|dist)\/RTS/i.test(normal)) return []
    const sibling=names.get(name.toLowerCase())
    return [sibling?`file:Mods/crossover-allraces/dist/${sibling}.SC2Mod`:normal]
  })
}

async function sourceFolder(source){
  const parent=path.join(mods,path.dirname(source))
  const entry=(await readdir(parent)).find(name=>name.toLowerCase()===path.basename(source).toLowerCase()+'.sc2mod')
  assert(entry,'Missing '+source)
  return path.join(parent,entry)
}

await mkdir(dist,{recursive:true})
const only=process.argv.slice(2)
for(const source of assetSources){
  const name=path.basename(source)
  if(only.length && !only.includes(name)) continue
  const report=path.join(dist,name+'.build.json'), output=path.join(dist,name+'.SC2Mod')
  if(await stat(report).catch(()=>undefined)) continue
  const started=Date.now(), folder=await sourceFolder(source)
  const relative=[]
  for(const entry of await readdir(folder,{recursive:true,withFileTypes:true}))
    if(entry.isFile()) relative.push(path.relative(folder,path.join(entry.parentPath,entry.name)).replaceAll('\\','/'))
  const inProject=member=>path.relative(root,path.join(folder,member)).replaceAll('\\','/')
  const ignored=source.startsWith('crossover-allraces/')
    ? await ignoredBuildPaths({root,work,paths:relative.map(inProject)}) : new Set()
  const files=[]
  let sourceBytes=0
  for(const member of relative){
    if(ignored.has(inProject(member))) continue
    const bytes=await readFile(path.join(folder,member))
    sourceBytes+=bytes.length
    files.push({path:member,bytes})
  }
  const info=files.find(file=>file.path==='DocumentInfo'), header=files.find(file=>file.path==='DocumentHeader')
  assert(info && header,name+': DocumentInfo and DocumentHeader')
  let text=info.bytes.toString('utf8')
  const block=text.match(/<Dependencies>[\s\S]*?<\/Dependencies>/)?.[0]
  const declared=block?[...block.matchAll(/<Value>([^<]+)<\/Value>/g)].map(match=>match[1]):[]
  const dependencies=packedDependencies(declared)
  if(block) text=text.replace(block,dependencies.length
    ?'<Dependencies>\n'+dependencies.map(value=>`        <Value>${value}</Value>\n`).join('')+'    </Dependencies>':'<Dependencies/>')
  info.bytes=Buffer.from(text)
  header.bytes=Buffer.from(replaceDocumentHeaderDependencies(new Uint8Array(header.bytes),dependencies))
  const stage=output+'.tmp'
  await rm(stage,{force:true})
  const bytes=await packCompressedMpq({work,stage,files,openMpqArchiveLayer,mpqcli:{compression,sectorSize}})
  await rename(stage,output)
  await writeFile(report,JSON.stringify({source,bytes,sourceBytes,files:files.length,ignored:relative.length-files.length,compression,sectorSize,dependencies},null,2)+'\n')
  // packCompressedMpq leaves its staged copy; drop it before the next mod.
  for(const entry of await readdir(work)) if(entry.startsWith('mpq-files-')) await rm(path.join(work,entry),{recursive:true,force:true})
  console.log(name,(bytes/1e6).toFixed(1),'MB of',(sourceBytes/1e6).toFixed(1),Math.round((Date.now()-started)/1000)+'s')
}
