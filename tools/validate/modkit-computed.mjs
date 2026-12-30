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
import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// computed-script-fix 2026-12-28: options added to the original script.
//   --batch N            records per data.entities request (default 256, at most 1024). A request
//                        that still fails is split in half and retried, down to one record.
//   --out DIR            must be a new or empty folder: every run writes into its own folder, and
//                        nothing from an earlier run is reused or deleted. Without --out the run
//                        goes to computed/<date-time>-<pid>.
//   --self-check on|off  (default on) after the export, copy the first package's output to
//                        <out>/_self-check/original and /mutated, change one field of one
//                        non-template record in the XML and in entities.json, and run the compare
//                        script on both pairs: same vs same must find nothing, changed must fail.
//   --compare FILE       compare script for the self-check (default: compare_resolved.py,
//                        proof.py or effective.py next to this file, the first that exists).
//   --python EXE         Python for the self-check (default python on Windows, else python3).
//   --allow-missing-entities on   record, instead of failing on, records that data.entities
//                        did not answer.
const args = new Map()
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i], value = process.argv[i + 1]
  assert(key.startsWith('--') && value !== undefined, 'Usage: see the header of ' + process.argv[1])
  args.set(key, [...(args.get(key) ?? []), value])
}
const one = key => args.get(key)?.at(-1)
const modkit = path.resolve(one('--modkit') ?? process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/Projects/ModKit/modkit-extensions-blizzard')
const install = path.resolve(one('--install') ?? process.env.SC2_ROOT ?? 'C:/Program Files (x86)/StarCraft II')
const runStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') + '-' + process.pid
const out = path.resolve(one('--out') ?? path.join('computed', runStamp))
const batchSize = Number(one('--batch') ?? process.env.MODKIT_ENTITIES_BATCH ?? 256)
assert(Number.isInteger(batchSize) && batchSize >= 1 && batchSize <= 1024, '--batch must be a whole number from 1 to 1024')
const selfCheck = (one('--self-check') ?? 'on') !== 'off'
const allowMissingEntities = (one('--allow-missing-entities') ?? 'off') === 'on'
const python = one('--python') ?? process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3')
const here = path.dirname(fileURLToPath(import.meta.url))
const compareScript = one('--compare') ? path.resolve(one('--compare'))
  : ['compare_resolved.py', 'proof.py', 'effective.py'].map(name => path.join(here, name)).find(file => existsSync(file)) ?? null
if (existsSync(out) && readdirSync(out).length) {
  console.error(`${out} is not empty. Each run needs its own --out folder; give a new one or remove the old run.`)
  process.exit(2)
}
const locales = (one('--locales') ?? 'enUS,ruRU').split(',').map(s => s.trim()).filter(Boolean)
const packages = (args.get('--package') ?? []).map(spec => {
  const at = spec.indexOf('=')
  assert(at > 0, '--package label=path')
  return { label: spec.slice(0, at), dir: path.resolve(spec.slice(at + 1)) }
})
assert(packages.length >= 2, 'Give at least two --package label=path')
assert.equal(new Set(packages.map(p => p.label)).size, packages.length, 'Every --package needs its own label')
assert(packages.every(p => /^[\w.-]+$/.test(p.label)), 'A --package label may hold only letters, digits, ".", "_" and "-"')
const missing = [
  [modkit, 'Modkit extensions checkout (--modkit or MODKIT_BLIZZARD_ROOT)'],
  [path.join(modkit, 'package.json'), 'Modkit package.json'],
  [install, 'StarCraft II installation (--install or SC2_ROOT)'],
  ...packages.flatMap(p => {
    const info = existsSync(path.join(p.dir, 'DocumentInfo')) ? readFileSync(path.join(p.dir, 'DocumentInfo'), 'utf8') : ''
    return [...info.matchAll(/<Value>(?:[^<,]*,)?file:([^<]+)<\/Value>/g)]
      .filter(m => !/^Mods[\\/]Void\.SC2Mod$/i.test(m[1].trim())) // stock mod, read from CASC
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
    assert(!existsSync(target), `${target} already exists`)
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
    const entities = [], requests = []
    const fetchEntities = async slice => {
      let answer
      try {
        answer = await context.query({ kind: 'data.entities', refs: slice })
      } catch (error) {
        if (slice.length === 1) throw error
        const half = Math.ceil(slice.length / 2)
        console.error(`${label}: data.entities failed for ${slice.length} records (${error?.message ?? error}); retrying as ${half} + ${slice.length - half}`)
        await fetchEntities(slice.slice(0, half))
        await fetchEntities(slice.slice(half))
        return
      }
      assert(answer.entities.length <= slice.length, `${label}: data.entities answered ${answer.entities.length} records for ${slice.length}`)
      requests.push(slice.length)
      entities.push(...answer.entities.map(({ namespace, entityId, fields }) => ({ namespace, entityId, fields })))
    }
    for (let i = 0; i < refs.length; i += batchSize) await fetchEntities(refs.slice(i, i + batchSize))
    const answered = new Set(entities.map(e => e.namespace + '/' + e.entityId))
    const missingEntities = refs.map(r => r.namespace + '/' + r.entityId).filter(key => !answered.has(key))
    if (entities.length !== refs.length) {
      const message = `${label}: data.entities answered ${entities.length} of ${refs.length} records` +
        (missingEntities.length ? `, e.g. not ${missingEntities.slice(0, 5).join(', ')}` : '')
      assert(allowMissingEntities, message + ' (give --allow-missing-entities on to record this instead)')
      console.error('Warning: ' + message)
    }
    await writeFile(path.join(target, 'entities.json'), JSON.stringify(entities) + '\n')
    const manifest = {
      label, package: dir, packageSha256: await folderSha(dir), packageGit: git(dir, 'rev-parse', 'HEAD'),
      modkit: modkitInfo, installation: install, locales, layers, unresolved: context.unresolved,
      export: { mode: 'full', processingInstructions: 'preserve', missingLinks: 'keep', report, diagnostics },
      catalogs: catalogs.map(file => file.path), records: refs.length, entities: entities.length,
      entitiesBatch: batchSize, entityRequests: requests.length, missingEntities: entities.length === refs.length ? [] : missingEntities,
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
await rm(work, { recursive: true, force: true })

// Self-check: the compare must report the control change and nothing for a folder against itself.
async function runSelfCheck(label) {
  if (!compareScript) return { ok: null, skipped: 'no compare script next to this file; give --compare' }
  const root = path.join(out, '_self-check'), original = path.join(root, 'original'), mutated = path.join(root, 'mutated')
  await cp(path.join(out, label), original, { recursive: true })
  await cp(path.join(out, label), mutated, { recursive: true })
  const changes = []
  // entities.json: the first scalar field of the first record that has one
  const entities = JSON.parse(await readFile(path.join(mutated, 'entities.json'), 'utf8'))
  const bump = (value, at) => {
    if (typeof value === 'string') return [value + '-self-check', at]
    if (typeof value === 'number') return [value + 1, at]
    if (typeof value === 'boolean') return [!value, at]
    if (value && typeof value === 'object') {
      for (const key of Object.keys(value)) {
        const hit = bump(value[key], at + (Array.isArray(value) ? `[${key}]` : (at ? '.' : '') + key))
        if (hit) { value[key] = hit[0]; return [value, hit[1]] }
      }
    }
    return null
  }
  for (const entity of entities) {
    const hit = bump(entity.fields, '')
    if (hit) { changes.push({ file: 'entities.json', record: `${entity.namespace}/${entity.entityId}`, field: hit[1] }); break }
  }
  await writeFile(path.join(mutated, 'entities.json'), JSON.stringify(entities) + '\n')
  // XML: one attribute of a child field of the first non-template record that has one
  const gameData = path.join(mutated, 'Base.SC2Data', 'GameData')
  for (const name of existsSync(gameData) ? (await readdir(gameData)).sort() : []) {
    const file = path.join(gameData, name), lines = (await readFile(file, 'utf8')).split('\n')
    let record = null
    for (let i = 0; i < lines.length && changes.length < 2; i++) {
      const head = /^ {4}<(C\w+) ([^>]*)>/.exec(lines[i])
      if (head) { record = /\bdefault="1"/.test(head[2]) || head[2].endsWith('/') ? null : /\bid="([^"]+)"/.exec(head[2])?.[1] ?? null; continue }
      if (/^ {0,4}<\//.test(lines[i])) { record = null; continue }
      const field = record && /^( {6,}<\w+\b[^>]*?\s)(\w+)="([^"]*)"/.exec(lines[i])
      if (field) {
        lines[i] = lines[i].replace(field[0], `${field[1]}${field[2]}="${field[3]}-self-check"`)
        changes.push({ file: path.join('Base.SC2Data', 'GameData', name), record, line: i + 1, attribute: field[2] })
      }
    }
    if (changes.length === 2) { await writeFile(file, lines.join('\n')); break }
  }
  assert.equal(changes.length, 2, 'self-check: found no field to change in entities.json or in the XML')
  const flatten = path.basename(compareScript) === 'effective.py'
  const prefix = path.basename(compareScript) === 'proof.py' ? ['compare'] : []
  const takesEntities = !flatten && (await readFile(compareScript, 'utf8')).includes("'--entities'")
  const run = argv => {
    const result = spawnSync(python, [compareScript, ...argv], { encoding: 'utf8' })
    if (result.error) throw new Error(`self-check: cannot run ${python} (${result.error.message}); give --python`)
    return { status: result.status, output: (result.stdout + result.stderr).trim().split('\n').slice(0, 8).join('\n') }
  }
  const compare = async (before, after, mode) => {
    if (!flatten) return run([...prefix, before, after, ...(mode === 'entities' ? ['--entities'] : [])])
    const flat = folder => path.join(root, path.basename(folder) + '.json')
    for (const folder of new Set([before, after])) {
      const step = run(['flatten', '--resolved', folder, '--out', flat(folder)])
      assert.equal(step.status, 0, 'self-check: flatten failed\n' + step.output)
    }
    return run(['compare', flat(before), flat(after)])
  }
  const checks = []
  for (const mode of takesEntities ? ['xml', 'entities'] : ['xml']) {
    const same = await compare(original, original, mode), changed = await compare(original, mutated, mode)
    checks.push({ mode, sameExit: same.status, changedExit: changed.status, ok: same.status === 0 && changed.status === 1,
      ...(same.status === 0 && changed.status === 1 ? {} : { sameOutput: same.output, changedOutput: changed.output }) })
  }
  return { ok: checks.every(c => c.ok), compare: compareScript, changes, checks,
    ...(takesEntities ? {} : { note: 'this compare script takes no --entities; entities.json was not compared' }) }
}
const selfCheckResult = selfCheck ? await runSelfCheck(summary[0].label) : { ok: null, skipped: '--self-check off' }
const result = { out, entitiesBatch: batchSize, modkit: modkitInfo, locales, packages: summary, selfCheck: selfCheckResult }
await writeFile(path.join(out, 'run.json'), JSON.stringify({ ...result, command: process.argv.slice(1) }, null, 1) + '\n')
console.log(JSON.stringify(result, null, 1))
if (selfCheckResult.ok === false) {
  console.error('Self-check failed: the compare script did not tell a changed field from an unchanged one. See ' + path.join(out, 'run.json'))
  process.exitCode = 1
}
