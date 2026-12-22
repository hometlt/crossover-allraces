import { readdir } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const install = path.resolve(root, '../..')
const modkit = process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/MODDING/modkit-extensions-blizzard'
const load = file => import(pathToFileURL(path.join(modkit, file)).href)
const [{ createM3SectionReader }, { decodeMaterialParameters }, { Sc2DesktopContentSources }] = await Promise.all([
  load('models/src/m3/runtime/read-sections.js'),
  load('models/dist/m3/material-parameters.js'),
  load('starcraft2/dist/modules/game/battlenet/content-sources/local-content-sources.js'),
])
const key = value => value.replaceAll('\\', '/').toLowerCase()
const {values,positionals} = parseArgs({options:{package:{type:'string'}},allowPositionals:true})
const filters = positionals.map(key)
const packedTarget = values.package && path.resolve(values.package)
const packages = async dir => (await readdir(path.join(root, dir), { withFileTypes: true }))
  .filter(entry => entry.isDirectory() && /\.sc2mod$/i.test(entry.name))
  .map(entry => path.join(root, dir, entry.name))
const mods = await packages('mods')
const assets = await packages('assets')
const owned = new Map([...mods, ...assets].map(file => [key(file), file]))
const sharedPackage = key(path.resolve(install, 'Mods/crossover-library/dist/RTSShared.SC2Mod'))
const targets = packedTarget ? [packedTarget] : [...mods, ...assets]
const covered = new Set()
const layerMembers = new Map()
const resourceKey = value => key(value).replace(/^[^/]+\.sc2assets\//i, '')
const counts = { contexts: 0, models: 0, missing: 0, unresolvedTexture: 0, untextured: 0, partialMaterials: 0, decodeErrors: 0, incompleteContexts: 0 }
const sources = new Sc2DesktopContentSources({
  installationDirectory: install,
  cascOnline: false,
  ...(process.env.CROSSOVER_ALLRACES_WORK && {
    cacheDirectory: path.join(process.env.CROSSOVER_ALLRACES_WORK,'texture-cache'),
    indexCacheDirectory: path.join(process.env.CROSSOVER_ALLRACES_WORK,'texture-index'),
  }),
  sources: ['mods', 'assets'].map(dir => ({ type: 'mods', path: path.join(root, dir) })),
})
try {
  for (const target of targets) {
    if (covered.has(key(target)) && assets.includes(target)) continue
    const context = await sources.openModContext({ schemaVersion: 1, target, locales: ['enUS'] })
    counts.contexts++
    if (context.unresolved.length) {
      counts.incompleteContexts++
      console.log('UNRESOLVED_DEPENDENCIES', path.basename(target), JSON.stringify(context.unresolved))
    }
    const availableTextures = new Set()
    const textureFallback = new Map()
    const layers = []
    for (const layer of context.layers) {
      const sourcePath = path.resolve(install, layer.sourcePath)
      const isPackedAsset = packedTarget && key(path.dirname(sourcePath)) === key(path.dirname(packedTarget))
        && /^PvP2-.*-Assets(?:-\d+)*\.SC2Mod$/i.test(path.basename(sourcePath))
      const source = owned.get(key(sourcePath)) ?? (key(sourcePath) === sharedPackage || isPackedAsset ? sourcePath : undefined)
      const identity = JSON.stringify([layer.sourceId, layer.sourcePath, layer.fingerprint])
      let members = layerMembers.get(identity)
      if (!members) {
        const textures = [], models = []
        let cursor
        do {
          const page = await context.files(layer.id, { limit: 4096, ...(cursor === undefined ? {} : { cursor }) })
          for (const member of page.items) {
            if (/\.(dds|tga|png|jpg|jpeg|bmp|webp)$/i.test(member)) textures.push(resourceKey(member))
            if (source && /\.m3$/i.test(member)) models.push(member)
          }
          cursor = page.nextCursor
        } while (cursor !== undefined)
        members = { textures, models }
        layerMembers.set(identity, members)
      }
      for (const texture of members.textures) availableTextures.add(texture)
      if (source) {
        covered.add(key(source))
        layers.push({ layer, source, models: members.models })
      }
    }
    console.log('TEXTURE_INDEX', path.basename(target), availableTextures.size)
    for (const { layer, source, models } of layers) {
      for (const member of models) {
        const label = path.basename(target) + ' :: ' + path.basename(source) + '/' + member
        if (filters.length && !filters.some(filter => key(label).includes(filter))) continue
        counts.models++
        let decoded
        try {
          const sections = await createM3SectionReader(await context.read(layer.id, member, 256 * 1024 ** 2))()
          decoded = decodeMaterialParameters(sections, { maxDepth: 64, maxNodes: 500000, maxScalarBytes: 16000000 })
        } catch (error) {
          counts.decodeErrors++
          console.log('DECODE_ERROR', label, error.message)
          continue
        }
        const partial = decoded.diagnostics.length || decoded.unsupportedMaterialProjections.length
        if (partial) {
          counts.partialMaterials++
          console.log('PARTIAL_MATERIALS', label, decoded.diagnostics.map(x => x.code), decoded.unsupportedMaterialProjections)
        }
        const references = new Map(decoded.materials.flatMap(material => material.layers.map(layer => [key(layer.path), layer.path])))
        if (decoded.materials.length && !references.size && !partial) {
          counts.untextured++
          console.log('NO_TEXTURE_BINDINGS', label)
        }
        for (const [normalized, reference] of references) {
          if (availableTextures.has(resourceKey(normalized))) continue
          // Some providers resolve a file that is absent from their enumeration.
          if (!textureFallback.has(normalized)) textureFallback.set(normalized, Boolean(await context.locate(normalized)))
          if (textureFallback.get(normalized)) continue
          if (context.unresolved.length) {
            counts.unresolvedTexture++
            console.log('TEXTURE_UNVERIFIED', label, reference)
          } else {
            counts.missing++
            console.log('MISSING_TEXTURE', label, reference)
          }
        }
      }
    }
  }
} finally {
  await sources.dispose()
}
console.log(JSON.stringify(counts))
if (!counts.models || counts.missing || counts.decodeErrors || counts.partialMaterials || counts.incompleteContexts) process.exitCode = 1
