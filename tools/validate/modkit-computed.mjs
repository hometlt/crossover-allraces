// Computed Data of one All Races faction package through the Modkit ModContext, for the
// before/after proof of the unit-template refactor (reports/allraces-sources-2026-12-23).
// Adapted from crossover-generals PR #1 modkit-computed.mjs; only the dependency checks and
// the labels differ: the dependencies are read from each package's own DocumentInfo.
//
// Opens every --package with the same installation, the same dependency chain (the
// package's own DocumentInfo: Void, the faction's assets package, RTSShared, RTSPower for Scion, ViseAIData for Dragons and UED) and the same
// locales, and writes per package:
//   <out>/<label>/Base.SC2Data/GameData/<Namespace>Data.xml  resolved export of the faction data layer
//                                                           (exportRetainedChain 'full', links kept)
//   <out>/<label>/entities.json   data.entities of every record the faction data layer declares
//   <out>/<label>/manifest.json   package SHA-256, Modkit commit, layers in load order, locales,
//                                 unresolved dependencies, export diagnostics
// Then compare with tools/validate/compare_resolved.py (both the XML and --entities).
//
// node tools/validate/modkit-computed.mjs \
//   --modkit C:/Projects/ModKit/modkit-extensions-blizzard --install "C:/Program Files (x86)/StarCraft II" \
//   --package base=C:/Temp/allraces-proof/base/mods/UED-Data.SC2Mod \
//   --package data=C:/Temp/allraces-proof/final/mods/UED-Data.SC2Mod \
//   --locales enUS,ruRU --out C:/Temp/allraces-proof/computed/UED
//
// Dependencies are resolved as the package names them (file:Mods/crossover-allraces/assets/…,
// file:Mods/crossover-library/mods/…), so the installation must hold those checkouts; the
// manifest records the SHA-256 of each layer folder that is on disk.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const args = new Map()
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i], value = process.argv[i + 1]
  assert(key.startsWith('--') && value !== undefined, 'Usage: see the header of ' + process.argv[1])
  args.set(key, [...(args.get(key) ?? []), value])
}
const one = key => args.get(key)?.at(-1)
const modkit = path.resolve(one('--modkit') ?? process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/Projects/ModKit/modkit-extensions-blizzard')
const install = path.resolve(one('--install') ?? process.env.SC2_ROOT ?? 'C:/Program Files (x86)/StarCraft II')
const out = path.resolve(one('--out') ?? 'computed')
const locales = (one('--locales') ?? 'enUS,ruRU').split(',').map(s => s.trim()).filter(Boolean)
const packages = (args.get('--package') ?? []).map(spec => {
  const at = spec.indexOf('=')
  assert(at > 0, '--package label=path')
  return { label: spec.slice(0, at), dir: path.resolve(spec.slice(at + 1)) }
})
assert(packages.length >= 2, 'Give at least two --package label=path')
const missing = [
  [modkit, 'Modkit extensions checkout (--modkit or MODKIT_BLIZZARD_ROOT)'],
  [path.join(modkit, 'package.json'), 'Modkit package.json'],
  [install, 'StarCraft II installation (--install or SC2_ROOT)'],
  ...packages.flatMap(p => {
    const info = existsSync(path.join(p.dir, 'DocumentInfo')) ? readFileSync(path.join(p.dir, 'DocumentInfo'), 'utf8') : ''
    return [...info.matchAll(/<Value>(?:[^<,]*,)?file:([^<]+)<\/Value>/g)]
      .map(m => [path.join(install, ...m[1].split(/[\\/]/)), `dependency ${m[1]} of ${p.label}`])
  }),
  ...packages.map(p => [path.join(p.dir, 'Base.SC2Data', 'GameData.xml'), `unpacked package ${p.label}`]),
].filter(([file]) => !existsSync(file))
if (missing.length) {
  console.error('Missing inputs:\n' + missing.map(([file, what]) => `  ${what}: ${file}`).join('\n'))
  process.exit(2)
}

async function folderSha(dir) {
  const hash = createHash('sha256')
  const walk = async rel => {
    for (const entry of (await readdir(path.join(dir, rel), { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : 1)) {
      const child = rel ? rel + '/' + entry.name : entry.name
      if (entry.isDirectory()) await walk(child)
      else if (entry.isFile()) hash.update(child + '\0').update(await readFile(path.join(dir, child))).update('\0')
    }
  }
  await walk('')
  return hash.digest('hex')
}
const git = (cwd, ...cmd) => { try { return execFileSync('git', ['-C', cwd, ...cmd], { encoding: 'utf8' }).trim() } catch { return null } }

const work = await mkdtemp(path.join(process.env.TEMP ?? process.env.TMPDIR ?? '/tmp', 'allraces-computed-'))
const require = createRequire(path.join(modkit, 'package.json'))
const bundle = path.join(work, 'modkit.mjs')
const imports = [
  ['Sc2DesktopContentSources', 'starcraft2/modules/game/battlenet/content-sources/local-content-sources.ts'],
  ['exportRetainedChain', 'starcraft2/modules/mod/codecs/mod/src/retained-chain-export.ts'],
]
await require('esbuild').build({
  stdin: { contents: imports.map(([names, file]) => 'export {' + names + '} from ' + JSON.stringify('./' + file)).join('\n'), resolveDir: modkit },
  alias: { '@modkit/blizzard-mpq/layer-node': path.join(modkit, 'mpq/src/mpq/layer-node.ts') },
  external: ['@modkit/blizzard-starcraft2/mod/localization-documents'],
  outfile: bundle, bundle: true, platform: 'node', format: 'esm', logLevel: 'error',
  banner: { js: "import {createRequire as __createRequire} from 'node:module';const require=__createRequire(import.meta.url);" },
})
const { Sc2DesktopContentSources, exportRetainedChain } = await import(pathToFileURL(bundle).href)
const modkitInfo = {
  root: modkit, commit: git(modkit, 'rev-parse', 'HEAD'), dirty: Boolean(git(modkit, 'status', '--porcelain')),
  version: JSON.parse(await readFile(path.join(modkit, 'package.json'), 'utf8')).version ?? null, node: process.version,
}

const pageBytes = 32 * 1024 * 1024
const summary = []
for (const { label, dir } of packages) {
  const sources = new Sc2DesktopContentSources({
    installationDirectory: install, sources: [{ type: 'mods', path: path.dirname(dir) }],
    catalogMaxEntities: 250_000, catalogExportMaxPageBytes: pageBytes,
    cascOnline: false, cachedMods: [], indexCaches: { s2: { data: false } },
    cacheDirectory: path.join(work, label, 'cache'), indexCacheDirectory: path.join(work, label, 'index'),
  })
  let context
  try {
    context = await sources.openModContext({ schemaVersion: 1, target: dir.replaceAll('\\', '/'), locales })
    const layers = []
    for (const layer of context.layers) {
      const source = layer.sourcePath ?? null
      const onDisk = source && existsSync(source) && statSync(source).isDirectory()
      layers.push({ id: layer.id, role: layer.role ?? null, sourceId: layer.sourceId ?? null, sourcePath: source,
        sha256: onDisk ? await folderSha(source) : null,
        git: onDisk ? git(source, 'rev-parse', 'HEAD') : null })
    }
    assert.deepEqual(context.unresolved, [], `${label}: unresolved dependencies`)
    const own = context.layers.filter(layer => layer.sourcePath && path.resolve(layer.sourcePath) === dir)
    assert.equal(own.length, 1, `${label}: the package is not one layer of its context`)
    const query = (request, signal) => ['locales', 'components'].includes(request.question.action)
      ? { revision: request.question.expectedRevision, complete: true, reasons: [], items: [] }
      : context.query({ kind: 'catalog.page', ...request,
        ...(request.question.kind === 'sc2.mod.export' && request.question.action === undefined ? { maxOutputBytes: pageBytes } : {}) }, signal)
    // 'full' = resolved (parents and tokens materialized), 'preserve' keeps processing instructions,
    // 'keep' keeps links to records no layer declares, as in crossover-allraces build-dist --resolved.
    const { files, diagnostics, ...report } = await exportRetainedChain({ query }, own.map(layer => layer.id), 'full',
      undefined, 'preserve', undefined, 512 * 1024 * 1024, 'keep')
    const target = path.join(out, label)
    await rm(target, { recursive: true, force: true })
    const catalogs = files.filter(file => /^Base\.SC2Data\/GameData\/[A-Za-z]+Data\.xml$/.test(file.path))
    for (const file of catalogs) {
      await mkdir(path.dirname(path.join(target, file.path)), { recursive: true })
      await writeFile(path.join(target, file.path), file.content)
    }
    const refs = []
    for (const file of catalogs) {
      const namespace = /GameData\/([A-Za-z]+)Data\.xml$/.exec(file.path)[1]
      for (const match of String(file.content).matchAll(/^ {4}<C\w+ [^>]*?\bid="([^"]+)"/gm)) refs.push({ namespace, entityId: match[1] })
    }
    const entities = []
    for (let i = 0; i < refs.length; i += 2000) {
      const answer = await context.query({ kind: 'data.entities', refs: refs.slice(i, i + 2000) })
      entities.push(...answer.entities.map(({ namespace, entityId, fields }) => ({ namespace, entityId, fields })))
    }
    await writeFile(path.join(target, 'entities.json'), JSON.stringify(entities) + '\n')
    const manifest = {
      label, package: dir, packageSha256: await folderSha(dir), packageGit: git(dir, 'rev-parse', 'HEAD'),
      modkit: modkitInfo, installation: install, locales, layers, unresolved: context.unresolved,
      export: { mode: 'full', processingInstructions: 'preserve', missingLinks: 'keep', report, diagnostics },
      catalogs: catalogs.map(file => file.path), records: refs.length, entities: entities.length,
      command: process.argv.slice(1),
    }
    await writeFile(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n')
    summary.push({ label, sha256: manifest.packageSha256, records: refs.length, entities: entities.length,
      layers: layers.map(layer => path.basename(layer.sourcePath ?? layer.id)), diagnostics: diagnostics?.length ?? 0 })
  } finally {
    await context?.dispose()
    await sources.dispose()
  }
}
const chains = new Set(summary.map(row => JSON.stringify(row.layers.slice(0, -1))))
assert.equal(chains.size, 1, 'The packages were opened on different dependency chains: ' + [...chains].join(' | '))
console.log(JSON.stringify({ modkit: modkitInfo, locales, packages: summary }, null, 1))
await rm(work, { recursive: true, force: true })
