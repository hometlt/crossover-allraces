// Build the asset archives of the AllRaces-CNC chain (groups in cnc-inputs.mjs) through Modkit.
// A model, texture or sound is kept only when the chain references it: Data file fields
// (ModContext `data.assets`) and textures of referenced M3 models (Models readM3TexturePaths),
// each resolved with ModContext.locate to the copy that wins in the chain. Other file types
// (animations, lighting, facial, UI flash, text) are kept as they are. Only enUS and ruRU locales
// are kept. Unit textures are limited to 1024 by limit-unit-textures.mjs. An archive that packs
// above 300 MB is split in two by path order.
//   node --max-old-space-size=12288 tools/build-cnc-assets.mjs
// Output: dist/CNC-*.SC2Mod and dist/CNC-Assets.build.json, which build-dist.mjs --cnc reads.
// --pvp2 uses the same packing and texture processing with the complete authored assets
// of its four groups. Output: dist/PvP2-*.SC2Mod and dist/PvP2-Assets.build.json.
import { cncExtraInputs, cncAssetGroups, cncDroppedAssetLayers, cncSharedAssetLayers } from './cnc-inputs.mjs'
import { limitUnitTextures } from './limit-unit-textures.mjs'
import { generateViseMods } from './vise-inputs.mjs'
import { packCompressedMpq } from './pack-mpq.mjs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const install = path.resolve(root, '../..')
const repo = path.resolve(process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/MODDING/modkit-extensions-blizzard')
const workRoot = process.env.CROSSOVER_ALLRACES_WORK ?? root
const work = await mkdtemp(path.join(workRoot, '.cnc-assets-'))
const dist = path.resolve(process.env.CROSSOVER_ALLRACES_ASSETS_DIST ?? path.join(root, 'dist'))
const MAX_ARCHIVE = 300_000_000
const integratedPvp2 = process.argv.includes('--pvp2-integrated')
const pvp2 = integratedPvp2 || process.argv.includes('--pvp2')
const pvp2Prefix = integratedPvp2 ? 'PvP2-Integrated-' : 'PvP2-'
const bundle = path.join(work, 'modkit.mjs')
await createRequire(path.join(repo, 'package.json'))('esbuild').build({
  stdin: { contents: [
    "export {Sc2DesktopContentSources} from './starcraft2/modules/game/battlenet/content-sources/local-content-sources.ts'",
    "export {createM3SectionReader} from './models/src/m3/runtime/read-sections.js'",
    "export {readM3TexturePaths} from './models/src/m3/material-parameters.ts'",
    "export {openMpqArchiveLayer} from './mpq/src/mpq/layer-node.ts'",
    "export {parseDocumentInfo, writeDocumentInfo, documentInfoDependencies} from './starcraft2/modules/mod/codecs/document-metadata/core/document-info.ts'",
    "export {parseDocumentHeader, replaceDocumentHeaderDependencies} from './starcraft2/modules/mod/codecs/document-metadata/core/document-header.ts'",
    "export {SC2_LOCALES} from './starcraft2/modules/strings/shared/core/constants.ts'",
  ].join('\n'), resolveDir: repo },
  alias: { '@modkit/blizzard-mpq/layer-node': path.join(repo, 'mpq/src/mpq/layer-node.ts') },
  external: ['@modkit/blizzard-starcraft2/mod/localization-documents'],
  outfile: bundle, bundle: true, platform: 'node', format: 'esm', logLevel: 'error',
  banner: { js: "import {createRequire as __c} from 'node:module';const require=__c(import.meta.url);" },
})
const { Sc2DesktopContentSources, createM3SectionReader, readM3TexturePaths, openMpqArchiveLayer,
  parseDocumentInfo, writeDocumentInfo, documentInfoDependencies, parseDocumentHeader, replaceDocumentHeaderDependencies, SC2_LOCALES } = await import(pathToFileURL(bundle).href)
const LOCALES = pvp2 ? SC2_LOCALES.map(({id})=>id) : ['enUS', 'ruRU']
const keptLocales = new Set(LOCALES.map(locale => locale.toLowerCase()))

// Match the data inputs of the selected build-dist.mjs profile.
const prepared = process.env.CROSSOVER_ALLRACES_PREPARED_SCEVO ?? path.join(install, 'Mods', 'SCEvo-allraces-' + path.basename(work))
if (!process.env.CROSSOVER_ALLRACES_PREPARED_SCEVO)
  execFileSync(process.execPath, [path.join(install, 'Mods', 'crossover-broodwar', 'tools', 'prepare-scevo-vanilla-overrides.mjs'), prepared], { stdio: 'inherit' })
const extra = pvp2 ? [] : [['Hyperwar-Versus-Vise-Data.SC2Mod', 'crossover-warcraft'], ['tib-data.SC2Mod', 'crossover-tiberium'], ...cncExtraInputs]
const mods = path.join(root, 'mods')
const own = (await readdir(mods, { withFileTypes: true })).filter(e => e.isDirectory() && /\.SC2Mod$/i.test(e.name) && (!pvp2 || e.name !== 'AllRaces-Data.SC2Mod')).map(e => e.name).sort()
// UED and Dragon profiles depend on the generated schema.
const viseData = pvp2 ? generateViseMods(install, path.dirname(repo), work, ['ViseAIData.SC2Mod']) : []
const inputs = ['scevo-core.SC2Mod', 'scevo-multi.SC2Mod', ...viseData, ...own, ...extra.map(([name]) => name)]
const folders = [prepared, ...(viseData.length ? [work] : []), ...new Set(extra.map(([, project]) => path.join(install, 'Mods', project, 'mods'))), mods, path.join(root, 'assets')]
const sources = new Sc2DesktopContentSources({ installationDirectory: install, sources: folders.map(p => ({ type: 'mods', path: p })),
  catalogMaxEntities: 250_000, cascOnline: false, cachedMods: [], indexCaches: { s2: { data: false } },
  cacheDirectory: path.join(work, 'cache'), indexCacheDirectory: path.join(work, 'index') })
async function openLocale(locale) {
  const context = await sources.openModContext({ schemaVersion: 1, target: root, baseMods: inputs, locales: [locale] })
  assert.deepEqual(context.unresolved, [])
  return context
}
const ctx = await openLocale(LOCALES[0])

const slash = value => value.split(String.fromCharCode(92)).join('/')
const lower = value => slash(value).replace(/^\/+/, '').toLowerCase()
// The loader names a package of a mods folder source `Mods/<name>`; packages of this project's assets folder keep their real path.
const assetsSource = `local:mods:${folders.length - 1}`
const sourceOf = layer => layer.sourceId === assetsSource ? `Mods/${path.basename(root)}/assets/${path.basename(slash(layer.sourcePath))}` : slash(layer.sourcePath ?? '')
const stem = layer => path.basename(slash(layer.sourcePath)).replace(/\.sc2mod$/i, '').toLowerCase()
const assetLayers = ctx.layers.filter(layer => layer.role === 'dependency' && /\/crossover-[^/]+\/assets\//i.test(sourceOf(layer)))
const known = new Set([...cncAssetGroups.flatMap(group => group.layers), ...cncDroppedAssetLayers, ...cncSharedAssetLayers].map(name => name.toLowerCase()))
const unknown = assetLayers.filter(layer => !known.has(stem(layer)))
assert.deepEqual(unknown.map(layer => layer.sourcePath), [], 'Asset mods without a CNC archive group')

// Referenced assets: Data file fields, then the textures of each referenced model.
if (!pvp2) console.log('Collecting asset references')
// CNC_ASSET_REFS_CACHE reuses a saved answer between runs over unchanged data mods.
const refsCache = process.env.CNC_ASSET_REFS_CACHE
const cachedRefs = refsCache ? await readFile(refsCache, 'utf8').then(JSON.parse).catch(() => undefined) : undefined
const localeRefs = {}
const used = new Set()
const usedKey = (layer, member) => JSON.stringify([lower(layer.sourcePath), lower(member)])
const ourLayers = new Set(assetLayers.map(layer => lower(layer.sourcePath)))
const budget = { maxDepth: 64, maxNodes: 4_000_000, maxScalarBytes: 256 * 1024 ** 2 }
const unreadableModels = []
const modelTextures = new Map()
// PvP2 ships the complete authored assets and every available voice locale.
// Reference pruning is specific to the CNC profile's curated asset set.
for (const locale of pvp2 ? [] : LOCALES) {
  const context = locale === LOCALES[0] ? ctx : await openLocale(locale)
  try {
    const answer = (cachedRefs?.includeSoundTemplateCandidates === true ? cachedRefs.locales?.[locale] : undefined)
      ?? await context.query({ kind: 'data.assets', maxRefs: 4_000_000, includeSoundTemplateCandidates: true })
    assert(answer.complete && !answer.truncated, `Incomplete data.assets answer for ${locale}`)
    localeRefs[locale] = answer
    const layers = new Map(context.layers.map(layer => [layer.id, layer]))
    const located = new Map()
    async function retain(file) {
      const key = lower(file)
      if (!located.has(key)) located.set(key, await context.locate(slash(file)))
      const hit = located.get(key)
      const layer = hit && layers.get(hit.layerId)
      if (!layer?.sourcePath || !ourLayers.has(lower(layer.sourcePath))) return undefined
      const assetKey = usedKey(layer, hit.path)
      used.add(assetKey)
      return { ...hit, assetKey }
    }
    console.log('Resolving asset references for', locale)
    const paths = new Map(answer.refs.map(ref => [lower(ref.file), ref.file]))
    for (const file of paths.values()) {
      const hit = await retain(file)
      if (!hit || !/\.m3$/i.test(hit.path)) continue
      if (!modelTextures.has(hit.assetKey)) {
        try {
          const bytes = await context.read(hit.layerId, hit.path, 256 * 1024 ** 2)
          const sections = await createM3SectionReader(bytes)()
          modelTextures.set(hit.assetKey, readM3TexturePaths(sections, budget))
        } catch (error) {
          unreadableModels.push({ locale, path: file, reason: String(error.message ?? error) })
          modelTextures.set(hit.assetKey, [])
        }
      }
      for (const texture of modelTextures.get(hit.assetKey)) {
        const retained = await retain(texture)
        // Keep the source DDS when the material omits its extension.
        if (!retained && !path.posix.extname(slash(texture))) await retain(texture + '.dds')
      }
    }
  } finally {
    if (context !== ctx) await context.dispose()
  }
}
if (refsCache && !pvp2) await writeFile(refsCache, JSON.stringify({ includeSoundTemplateCandidates: true, locales: localeRefs }))

const listing = async layer => {
  const members = []
  let cursor
  do {
    const page = await ctx.files(layer.id, { limit: 4096, ...(cursor ? { cursor } : {}) })
    members.push(...page.items)
    cursor = page.nextCursor
  } while (cursor !== undefined)
  return members
}
const metadata = /^(DocumentInfo|DocumentHeader|ComponentList\.SC2Components|[^/]+\.version)$/i
const checked = /\.(m3|dds|tga|png|jpg|ogg|wav|mp3|fxe)$/i
const omitted = /(^|\/)(ModkitAssetLibrary\.json|[^/]+\.receipt\.json)$|\.SC2Data\/(GameData\/|LocalizedData\/GameStrings\.txt$)/i
const removed = new Map()
const note = layer => removed.set(layer, (removed.get(layer) ?? 0) + 1)

// common-assets is shared as a whole by RTSShared (only its own metadata is absent there): never filtered here.
const groups = pvp2 ? cncAssetGroups.filter(group=>group.pvp).map(group=>({...group,name:group.name.replace(/^CNC-/,pvp2Prefix)})) : cncAssetGroups

async function groupFiles(group) {
  const layers = assetLayers.filter(layer => group.layers.some(name => name.toLowerCase() === stem(layer)))
  const files = new Map()
  for (const layer of layers) {
    for (const member of await listing(layer)) {
      const key = lower(member)
      if (metadata.test(member) || omitted.test(member)) continue
      const locale = /^([a-z]{4})\.sc2(assets|data)\//i.exec(member)
      if (locale && locale[1].toLowerCase() !== 'base' && !keptLocales.has(locale[1].toLowerCase())) continue
      if (group.member && !group.member(slash(member))) continue
      if (!pvp2 && checked.test(member) && !used.has(usedKey(layer, member))) { note(sourceOf(layer)); continue }
      files.set(key, { path: slash(member), layer, member })
    }
  }
  // ponytail: fixed pool of 16; folder-layer reads are latency-bound (lstat per path part on exFAT).
  const pending = [...files.values()]
  let next = 0
  await Promise.all(Array.from({ length: 16 }, async () => {
    while (next < pending.length) {
      const file = pending[next++]
      file.bytes = Buffer.from(await ctx.read(file.layer.id, file.member, 256 * 1024 ** 2))
    }
  }))
  return { layers, files: pending.map(({ path, bytes, layer }) => ({ path, bytes, layer: sourceOf(layer) })) }
}

// DocumentInfo/Header/ComponentList of the first source, with the sources' non-local dependencies.
// The full "bnet:Name/0.0/999,file:…" spelling of each stock dependency, as the chain's mods declare it:
// a bare "file:Mods\Liberty.SC2Mod" shows in the Editor as an unnamed dependency.
let fullForms
async function fullDependency(value) {
  if (!fullForms) {
    fullForms = new Map()
    for (const layer of ctx.layers) {
      let info
      try { info = parseDocumentInfo(Buffer.from(await ctx.read(layer.id, 'DocumentInfo', 1024 ** 2)).toString('utf8')) } catch { continue }
      for (const dep of documentInfoDependencies(info)) {
        const file = /^bnet:[^,]+,file:(.+)$/i.exec(slash(dep))?.[1]
        if (file && !fullForms.has(file.toLowerCase())) fullForms.set(file.toLowerCase(), slash(dep))
      }
    }
  }
  return fullForms.get(/(?:^|,)file:(.+)$/i.exec(slash(value))?.[1]?.toLowerCase()) ?? value
}

async function documentFiles(layers) {
  const deps = new Set()
  if (pvp2 && !integratedPvp2) deps.add('file:Mods/crossover-library/dist/RTSShared.SC2Mod')
  let first
  for (const layer of layers) {
    let info
    try { info = parseDocumentInfo(Buffer.from(await ctx.read(layer.id, 'DocumentInfo', 1024 ** 2)).toString('utf8')) } catch { continue }
    for (const dep of documentInfoDependencies(info)) if (!/file:Mods\/crossover-/i.test(slash(dep))) deps.add(await fullDependency(dep))
    first ??= layer
  }
  assert(first, 'No DocumentInfo in ' + layers.map(layer => layer.sourcePath).join(', '))
  const dependencies = [...deps]
  const info = parseDocumentInfo(Buffer.from(await ctx.read(first.id, 'DocumentInfo', 1024 ** 2)).toString('utf8'))
  const section = { name: 'Dependencies', values: [], children: dependencies.map(value => ({ name: 'Value', values: [value], children: [] })) }
  const children = info.root.children.some(node => node.name === 'Dependencies')
    ? info.root.children.map(node => node.name === 'Dependencies' ? section : node)
    : [...info.root.children, section]
  const files = [{ path: 'DocumentInfo', bytes: Buffer.from(writeDocumentInfo({ ...info, root: { ...info.root, children } })) }]
  assert.deepEqual(documentInfoDependencies(parseDocumentInfo(files[0].bytes.toString('utf8'))), dependencies)
  files.push({ path: 'DocumentHeader', bytes: Buffer.from(replaceDocumentHeaderDependencies(await ctx.read(first.id, 'DocumentHeader', 1024 ** 2), dependencies)) })
  assert.deepEqual(parseDocumentHeader(files[1].bytes).dependencies, dependencies)
  for (const member of await listing(first)) if (/^(ComponentList\.SC2Components|[^/]+\.version)$/i.test(member))
    files.push({ path: member, bytes: Buffer.from(await ctx.read(first.id, member, 1024 ** 2)) })
  return files
}

async function pack(name, documents, files) {
  const stage = path.join(pvp2 ? work : dist, name + '.SC2Mod.' + path.basename(work) + '.tmp')
  const staging = await mkdtemp(path.join(work, 'pack-'))
  const bytes = await packCompressedMpq({ work: staging, stage, files: [...documents, ...files], openMpqArchiveLayer })
  if (bytes < MAX_ARCHIVE) return [{ name: name + '.SC2Mod', stage, bytes, files: files.length }]
  assert(files.length >= 2, `${name} exceeds the MPQ size limit and cannot be split`)
  // Split in path order at half of the bytes and pack each half again.
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path))
  const total = sorted.reduce((sum, file) => sum + file.bytes.length, 0)
  let at = 0, acc = 0
  while (at < sorted.length - 1 && acc + sorted[at].bytes.length <= total / 2) acc += sorted[at++].bytes.length
  at = Math.max(1, at)
  console.log(name, 'packed', bytes, 'bytes; splitting')
  return [...await pack(name + '-1', documents, sorted.slice(0, at)), ...await pack(name + '-2', documents, sorted.slice(at))]
}

await mkdir(dist, { recursive: true })
const packages = [], unitTextures = []
process.on('unhandledRejection', error => { console.error('FAILED', error?.stack ?? error); process.exit(1) })
for (const group of groups) {
  console.log('Group', group.name)
  const { layers, files } = await groupFiles(group)
  if (!files.length) {
    assert(!pvp2, group.name + ' has no files')
    console.log(group.name, 'no files')
    continue
  }
  const limited = await limitUnitTextures(files, repo, { models: /\.m3$/i })
  unitTextures.push({ group: group.name, resized: limited.resized.length, skipped: limited.skipped.length,
    bytesSaved: limited.resized.reduce((sum, entry) => sum + entry.before - entry.after, 0) })
  const parts = await pack(group.name, await documentFiles(layers), files)
  for (const part of parts) packages.push({ ...part, sources: layers.map(sourceOf) })
  console.log(group.name, parts.map(part => part.name + ' ' + (part.bytes / 1_000_000).toFixed(1) + ' MB').join(', '))
}
for (const { name, stage } of packages) await rename(stage, path.join(dist, name))
await writeFile(path.join(dist, pvp2 ? pvp2Prefix+'Assets.build.json' : 'CNC-Assets.build.json'), JSON.stringify({
  packages: packages.map(({ stage, ...entry }) => entry),
  bundledSources: assetLayers.map(sourceOf),
  droppedSources: cncDroppedAssetLayers,
  ...(!integratedPvp2 ? {sharedDependency:'file:Mods/crossover-library/dist/RTSShared.SC2Mod'} : {}),
  removedUnreferencedFiles: Object.fromEntries(removed),
  locales: LOCALES, unitTextures, unreadableModels,
}, null, 2) + '\n')
console.log('Wrote', packages.length, 'archives; work folder', work)
process.exit(0)
