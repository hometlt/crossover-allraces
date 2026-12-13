import { ignoredBuildPaths } from './build-ignore.mjs'
import { compactVorbis } from './compact-vorbis.mjs'
import { packCompressedMpq } from './pack-mpq.mjs'
import { limitUnitTextures } from './limit-unit-textures.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const assetPackages = ['AllRaces-Assets.SC2Mod','Scion-Assets.SC2Mod','ThaBombs-Assets.SC2Mod']
export const sharedAssetDependency = 'file:Mods/crossover-library/dist/RTSShared.SC2Mod'
/** The mechanics mods split out of RTSShared (power, aircraft, naval; 25.11.2026) are packed next to it by
 *  crossover-library/tools/build-rts-shared-dist.mjs; a built package names them there, not by their source folders. */
export const mechanicsDependency = value => value.replace(/^file:Mods\/crossover-library\/mods\/(RTSNaval|RTSPower|RTSAircraft)\.SC2Mod$/i, 'file:Mods/crossover-library/dist/$1.SC2Mod')
const assetKey = member => member.replace(/^Base\.SC2Assets\//i,'').toLowerCase()
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const packageFor = name => ['luxoria-assets.sc2mod','taldarim-assets.sc2mod','umojan-assets.sc2mod'].includes(name.toLowerCase())
  ? assetPackages[2]
  : assetPackages.slice(1).find(x=>x.toLowerCase()===name.toLowerCase()) ?? assetPackages[0]

export async function buildAssets({root, repo, work, context, selected, merged, report, exportGroup, openMpqArchiveLayer}) {
  const dist = path.resolve(process.env.CROSSOVER_ALLRACES_ASSETS_DIST ?? path.join(root, 'dist'))
  await mkdir(dist, {recursive:true})
  const files = merged.map(file => ({path:file.path, bytes:Buffer.from(file.content)}))
  const written = new Set(files.map(file=>file.path.toLowerCase()))
  const overrides = []
  const winners = new Map()
  const generated = /^(DocumentInfo|DocumentHeader|ComponentList\.SC2Components|[^/]+\.version|[^/]+\.SC2Data\/GameData\/.+\.xml|[^/]+\.SC2Data\/LocalizedData\/[^/]+\.txt)$/i
  for (const layer of selected) {
    let cursor
    do {
      const page = await context.files(layer.id, {limit:4096, ...(cursor ? {cursor} : {})})
      for (const member of page.items) {
        const key = member.toLowerCase()
        if (written.has(key) || generated.test(member)) continue
        if (winners.has(key)) overrides.push({member, replaced:winners.get(key).layer, kept:layer.displayName})
        winners.set(key,{id:layer.id,layer:layer.displayName,member})
      }
      cursor = page.nextCursor
    } while (cursor !== undefined)
  }
  const sharedRoot = path.resolve(root,'../crossover-library/dist')
  const sharedReport = JSON.parse(await readFile(path.join(sharedRoot,'RTSShared.build.json'),'utf8'))
  const shared = new Map(sharedReport.assets.map(asset=>[assetKey(asset.path),asset]))
  const sharedArchive = await openMpqArchiveLayer(path.join(sharedRoot,'RTSShared.SC2Mod'),{maxArchiveBytes:1024**3,maxEntryBytes:256*1024**2,maxEntries:32768})
  try {
    for (const asset of shared.values()) assert.equal(sha256(await sharedArchive.read(asset.path,256*1024**2)),asset.sha256,asset.path)
  } finally { await sharedArchive.close() }
  const sharedOmissions = [], sharedOverrides = []
  const keep = file => {
    const asset = shared.get(assetKey(file.path))
    if (!asset) return true
    const sourceSha256 = sha256(file.bytes)
    const details = {path:file.path, package:file.package, sourceSha256, sharedSha256:asset.sha256}
    if (sourceSha256 === asset.sha256 || asset.replaces?.includes(sourceSha256)) {
      sharedOmissions.push(details)
      return false
    }
    sharedOverrides.push(details)
    return true
  }
  const candidates = [...winners.values()]
  const sourcePath = entry => 'assets/'+path.basename(entry.layer)+'/'+entry.member.split(String.fromCharCode(92)).join('/')
  const ignored = await ignoredBuildPaths({root,work,paths:candidates.map(sourcePath)})
  const excluded = candidates.filter(entry=>ignored.has(sourcePath(entry))).map(entry=>({source:sourcePath(entry),member:entry.member}))
  const entries = candidates.filter(entry=>!ignored.has(sourcePath(entry)))
  const resources = []
  for (let start=0; start<entries.length; start+=16) {
    const batch = entries.slice(start,start+16)
    resources.push(...await Promise.all(batch.map(async ({id,member,layer}) => {
      let bytes
      try { bytes = await context.read(id,member,256*1024*1024) }
      catch (error) {
        const asset = shared.get(assetKey(member))
        if (!asset || !String(error.message).includes('is not a file of')) throw error
        const archive = await openMpqArchiveLayer(path.join(sharedRoot,'RTSShared.SC2Mod'),{maxArchiveBytes:1024**3,maxEntryBytes:256*1024**2,maxEntries:32768})
        try {
          bytes = await archive.read(asset.path,256*1024*1024)
          assert.equal(sha256(bytes),asset.sha256,member)
        } finally { await archive.close() }
      }
      return {path:member,package:packageFor(layer),bytes}
    })))
  }
  const retained = resources.filter(keep)
  const unitTextures = await limitUnitTextures(retained,repo)
  assert(written.has('documentheader') && winners.size)
  const compact = process.argv.includes('--compact-scion')
  const compactName = 'AllRaces-Scion-Assets.SC2Mod'
  const withScion = process.argv.includes('--with-scion')
  assert(!(compact && withScion), 'Choose --compact-scion or --with-scion')
  const outputs = compact ? [compactName] : withScion ? assetPackages.filter(name=>name!==assetPackages[1]) : assetPackages
  const packages = []
  let audio
  const belongs = (name,source) => compact ? source!==assetPackages[2] : source===name || (withScion && name===assetPackages[0] && source===assetPackages[1])
  for (const name of outputs) {
    const layers=selected.filter(layer=>belongs(name,packageFor(layer.displayName)))
    assert(layers.length,name)
    const generated=await exportGroup(layers,report.dependencies)
    const members=[...generated.map(file=>({path:file.path,bytes:Buffer.from(file.content),package:name})).filter(keep),
      ...retained.filter(file=>belongs(name,file.package))]
    if (compact) audio=compactVorbis(members)
    const stage=path.join(dist,name+'.'+path.basename(work)+'.tmp')
    const bytes=await packCompressedMpq({work,stage,files:members,openMpqArchiveLayer})
    packages.push({name,sources:layers.map(layer=>layer.displayName),files:members.length,bytes,stage})
  }
  for (const {name,stage} of packages) await rename(stage,path.join(dist,name))
  await writeFile(path.join(dist,compact ? 'AllRaces-Scion-Assets.build.json' : 'AllRaces-Assets.build.json'),JSON.stringify({
    ...report,withScion,buildIgnore:".buildignore",excluded,sharedAssetDependency,sharedOmissions,sharedOverrides,sources:packages.flatMap(entry=>entry.sources),compression:'zlib',
    files:packages.reduce((sum,entry)=>sum+entry.files,0),
    packages:packages.map(({stage,...entry})=>entry),overrides,unitTextures,...(audio ? {audio} : {}),
  },null,2)+'\n')
  console.log('Verified compressed asset packages',packages.map(({name,files,bytes})=>({name,files,bytes})))
}
