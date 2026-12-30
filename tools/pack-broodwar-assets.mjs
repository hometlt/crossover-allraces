// Repacks the Brood War asset mods as two archives in dist/: graphics (without portraits) and
// sounds (voices, effects and the portraits, which play together with the voices).
// Updates dist/Separate-Assets.build.json, the list build-dist.mjs --separate-assets depends on.
import assert from 'node:assert/strict'
import {mkdtemp,readdir,readFile,rename,rm,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {packCompressedMpq} from './pack-mpq.mjs'
import {capDds} from './dds-cap.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const sources=path.resolve(root,'..','crossover-broodwar','assets')
const modkit=process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/Projects/ModKit/modkit-extensions-blizzard'
const load=file=>import(pathToFileURL(path.resolve(modkit,file)).href)
const {openMpqArchiveLayer}=await load('mpq/dist/mpq/layer-node.js')
const {replaceDocumentHeaderDependencies}=await load('starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js')
const work=await mkdtemp(path.join(process.env.CROSSOVER_ALLRACES_WORK ?? 'C:/Temp/crossover-allraces/asset-pack','bw-'))
const dist=process.env.CROSSOVER_ALLRACES_DIST ?? path.join(root,'dist')
const maxTexture=Number(process.env.CROSSOVER_ALLRACES_MAX_TEXTURE ?? 512)
const limit=300*1024**2
const compression=Number(process.env.CROSSOVER_ALLRACES_COMPRESSION ?? 18)
const sectorSize=Number(process.env.CROSSOVER_ALLRACES_SECTOR_SIZE ?? 524288)
const names=['scevo-assets','scevo-assets-localized','scevo-assets-protoss','scevo-assets-terran','scevo-assets-zerg']

const members=[]
for(const source of names){
  const folder=path.join(sources,source+'.SC2Mod')
  for(const entry of await readdir(folder,{recursive:true,withFileTypes:true})){
    if(!entry.isFile()) continue
    const file=path.join(entry.parentPath,entry.name)
    members.push({source,file,path:path.relative(folder,file).replaceAll('\\','/')})
  }
}
const isAsset=member=>/^(?:(?:[^/]+\.SC2Assets|Assets|UI)\/)/i.test(member)
const isSound=member=>/\.(?:ogg|wav|mp3)$/i.test(member)
const base=member=>member.slice(member.lastIndexOf('/')+1).toLowerCase()

// A texture belongs to the portraits when only portrait models name it.
const namedBy=new Map()
for(const member of members.filter(member=>/\.m3$/i.test(member.path))){
  const portrait=/portrait/i.test(member.path)
  for(const match of (await readFile(member.file)).toString('latin1').matchAll(/[A-Za-z0-9_@\- .\/\\]{3,200}\.(?:dds|tga)/g)){
    const name=base(match[0].replaceAll('\\','/'))
    namedBy.set(name,(namedBy.get(name) ?? true) && portrait)
  }
}
const isPortrait=member=>/portrait/i.test(member) || namedBy.get(base(member))===true

const packs=[
  {name:'broodwar-assets-graphics',metadata:'scevo-assets',keep:member=>!isSound(member) && !isPortrait(member)},
  {name:'broodwar-assets-sounds',metadata:'scevo-assets-localized',keep:member=>isSound(member) || isPortrait(member)},
]
const assets=members.filter(member=>isAsset(member.path))
const written=[]
for(const pack of packs){
  const files=new Map()
  for(const member of members.filter(member=>member.source===pack.metadata && !isAsset(member.path)))
    files.set(member.path.toLowerCase(),{path:member.path,bytes:await readFile(member.file)})
  for(const member of assets.filter(member=>pack.keep(member.path))){
    const bytes=await readFile(member.file), key=member.path.toLowerCase(), earlier=files.get(key)
    if(earlier) assert(earlier.bytes.equals(bytes),'Two sources differ at '+member.path)
    else files.set(key,{path:member.path,bytes})
  }
  const list=[...files.values()]
  for(const file of list) if(/\.dds$/i.test(file.path)) file.bytes=capDds(file.bytes,file.path,maxTexture) ?? file.bytes
  const info=list.find(file=>file.path==='DocumentInfo'), header=list.find(file=>file.path==='DocumentHeader')
  assert(info && header,pack.name+': DocumentInfo and DocumentHeader')
  info.bytes=Buffer.from(info.bytes.toString('utf8').replace(/<Dependencies>[\s\S]*?<\/Dependencies>/,'<Dependencies/>'))
  header.bytes=Buffer.from(replaceDocumentHeaderDependencies(new Uint8Array(header.bytes),[]))
  const output=path.join(dist,pack.name+'.SC2Mod'), stage=output+'.tmp'
  await rm(stage,{force:true})
  const bytes=await packCompressedMpq({work,stage,files:list,openMpqArchiveLayer,mpqcli:{compression,sectorSize}})
  await rename(stage,output)
  await writeFile(path.join(dist,pack.name+'.build.json'),JSON.stringify({sources:names,bytes,files:list.length},null,2)+'\n')
  console.log(pack.name,(bytes/1e6).toFixed(1),'MB,',list.length,'files',bytes<limit?'':'OVER THE LIMIT')
  written.push({name:pack.name+'.SC2Mod',bytes,source:'crossover-broodwar/assets'})
  for(const entry of await readdir(work)) if(entry.startsWith('mpq-files-')) await rm(path.join(work,entry),{recursive:true,force:true})
}
// Every asset file went into one of the two archives.
assert.equal(assets.filter(member=>!packs.some(pack=>pack.keep(member.path))).length,0)

const manifestPath=path.join(dist,'Separate-Assets.build.json')
const manifest=JSON.parse(await readFile(manifestPath,'utf8'))
const replaced=new Set([...names,...packs.map(pack=>pack.name)].map(name=>name+'.SC2Mod'))
const at=manifest.packages.findIndex(entry=>replaced.has(entry.name))
manifest.packages=manifest.packages.filter(entry=>!replaced.has(entry.name))
manifest.packages.splice(at<0?manifest.packages.length:at,0,...written)
await writeFile(manifestPath,JSON.stringify(manifest,null,2))
console.log('packages',manifest.packages.length)
