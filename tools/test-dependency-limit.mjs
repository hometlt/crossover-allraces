import { mkdir, readFile, writeFile, symlink, realpath } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const installation = process.env.MODKITX_SC2_ROOT ?? 'C:/Apps/StarCraft II'
const workspace = process.env.MODKIT_ROOT ?? 'C:/Projects/ModKit'
const count = Number(process.argv[2] ?? 30)
if (!Number.isInteger(count) || count < 0 || count > 100) throw Error('count must be 0..100; 0 is the stock-map control')
const render = !process.argv.includes('--raw-only')
const locale = process.env.SC2_TEST_LOCALE ?? 'enUS'
const work = `C:/Temp/crossover-allraces/dependency-limit-units/${count}${render ? '' : '-raw'}`
await mkdir(work, { recursive: true })
process.env.TMP = process.env.TEMP = work
const load = p => import(pathToFileURL(p).href)
const { replaceDocumentHeaderDependencies, parseDocumentHeader } = await load(`${workspace}/modkit-extensions-blizzard/starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js`)
const { openMpqReader } = await load(`${workspace}/modkit-extensions-blizzard/mpq/src/mpq/codec.js`)
const { encodeFreshMpqCooperative } = await load(`${workspace}/modkit-extensions-blizzard/mpq/src/mpq/fresh-writer.js`)
const { Sc2Api } = await load(`${installation}/Mods/crossover-tiberium/tools/sc2api/sc2api.mjs`)
const { clientRoot } = await load(`${installation}/Mods/crossover-tiberium/tools/sc2api/battle-studio/arena.mjs`)
const root = 'C:/Temp/crossover-allraces/dependency-limit-units/mods/_deplimit-units'
const installedRoot = `${installation}/Mods/_deplimit-units`
await mkdir(root, { recursive: true })
try { await symlink(root, installedRoot, 'junction') } catch (e) { if (e.code !== 'EEXIST') throw e }
if ((await realpath(root)).toLowerCase() !== (await realpath(installedRoot)).toLowerCase()) throw Error(`Conflicting fixture placement: ${installedRoot}`)
const header = await readFile(`${installation}/Mods/_deplimit-test/d001.SC2Mod/DocumentHeader`)
const enc = new TextEncoder()
const unitId = i => `DepLimitd${String(i).padStart(3, '0')}`
const names = Array.from({ length: count }, (_, i) => `d${String(i + 1).padStart(3, '0')}`)
async function stableWrite(file, bytes) {
  const buffer = Buffer.from(bytes)
  try {
    const old = await readFile(file)
    if (!old.equals(buffer)) throw Error(`Refusing to overwrite different fixture: ${file}`)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, buffer, { flag: 'wx' })
  }
}
async function mod(name, deps, index) {
  const dir = `${root}/${name}.SC2Mod`
  const info = `<?xml version="1.0" encoding="utf-8"?>\n<DocInfo>\n<ModType><Value>Interface</Value></ModType>\n${deps.length ? `<Dependencies>\n${deps.map(d => `<Value>${d}</Value>`).join('\n')}\n</Dependencies>\n` : ''}</DocInfo>\n`
  await stableWrite(`${dir}/DocumentInfo`, enc.encode(info))
  const binary = replaceDocumentHeaderDependencies(header, deps)
  if (JSON.stringify(parseDocumentHeader(binary).dependencies) !== JSON.stringify(deps)) throw Error('dependency header readback mismatch')
  await stableWrite(`${dir}/DocumentHeader`, binary)
  await stableWrite(`${dir}/ComponentList.SC2Components`, enc.encode(`<?xml version="1.0" encoding="utf-8"?>\n<Components>\n${index ? '<DataComponent Type="gada">GameData</DataComponent>\n<DataComponent Type="text" Locale="enUS">GameText</DataComponent>\n<DataComponent Type="text" Locale="ruRU">GameText</DataComponent>\n' : ''}<DataComponent Type="info">DocumentInfo</DataComponent>\n</Components>\n`))
  if (!index) return
  const id = unitId(index)
  await stableWrite(`${dir}/Base.SC2Data/GameData/UnitData.xml`, enc.encode(`<?xml version="1.0" encoding="utf-8"?>\n<Catalog>\n<CUnit id="${id}" parent="Marine"><Name value="Unit/Name/${id}"/><LifeMax value="${100 + index}"/><LifeStart value="${100 + index}"/></CUnit>\n</Catalog>\n`))
  await stableWrite(`${dir}/Base.SC2Data/GameData/ActorData.xml`, enc.encode(`<?xml version="1.0" encoding="utf-8"?>\n<Catalog>\n<CActorUnit id="${id}" parent="Marine"><Token id="unitName" value="${id}"/><UnitName value="${id}"/><On Terms="UnitBirth.${id}" Send="Create"/></CActorUnit>\n</Catalog>\n`))
  for (const locale of ['enUS', 'ruRU']) await stableWrite(`${dir}/${locale}.SC2Data/LocalizedData/GameStrings.txt`, enc.encode(`Unit/Name/${id}=${id}\n`))
}
for (const [i, name] of names.entries()) await mod(name, [], i + 1)
if (count) await mod(`parent-${count}`, names.map(n => `file:Mods/_deplimit-units/${n}.SC2Mod`))
const addedDependencies = count ? [`file:Mods/_deplimit-units/parent-${count}.SC2Mod`] : []
const base = `${installation}/Maps/Newkirk.SC2Map`
const reader = await openMpqReader(new Uint8Array(await readFile(base)), { maxArchiveBytes: 256 << 20, maxEntries: 10000, maxEntryBytes: 128 << 20 })
const files = []
let baseDependencies
try {
  for (const entry of reader.entries) {
    if (entry.hidden) continue
    const name = entry.path.replaceAll('\\', '/')
    let bytes = await reader.read(entry.id)
    if (name.toLowerCase() === 'documentheader') {
      baseDependencies = parseDocumentHeader(bytes).dependencies
      bytes = replaceDocumentHeaderDependencies(bytes, [...baseDependencies, ...addedDependencies])
    }
    if (name.toLowerCase() === 'documentinfo') {
      const s = new TextDecoder().decode(bytes)
      if (!s.includes('</Dependencies>')) throw Error('base map has no Dependencies')
      bytes = enc.encode(s.replace('</Dependencies>', `${addedDependencies.map(d => `<Value>${d}</Value>\n`).join('')}</Dependencies>`))
    }
    files.push({ path: name, bytes })
  }
} finally { reader.dispose() }
const map = `${work}/DependencyUnits.SC2Map`
const mapBytes = await encodeFreshMpqCooperative(files, 256 << 20)
await stableWrite(map, mapBytes)
const report = { count, render, installation, map, base, baseDependencies, dependencyRoot: root, mapSha256: createHash('sha256').update(mapBytes).digest('hex'), mode: 'debug-create units; stock Newkirk terrain and scripts; no balance test', started: new Date().toISOString(), status: 'built', units: [] }
const reportFile = `${work}/${process.argv.includes('--build-only') ? 'build-report.json' : 'report.json'}`
const save = async () => writeFile(reportFile, JSON.stringify(report, null, 2) + '\n')
await save()
console.log(JSON.stringify({ stage: 'built', count, map, baseDependencies }))
if (process.argv.includes('--build-only')) process.exit(0)
let api, deadline
const start = Date.now()
try {
  report.status = 'launching'; await save()
  const clientInstallation = await clientRoot('C:/Temp/crossover-allraces/dependency-limit-units/client-root', true)
  report.clientInstallation = clientInstallation; await save()
  api = await Sc2Api.launch({ installation: clientInstallation, port: 5867, tempDir: `${work}/client-vk`, hidden: true, graphicsApi: 'Direct3D11', locale, startupTimeoutMs: 180000, width: 960, height: 640 })
  report.launch = api.log[0]; report.startupSeconds = (Date.now() - start) / 1000; report.status = 'loading'; await save()
  console.log(JSON.stringify({ stage: 'loading', count, launch: report.launch }))
  deadline = setTimeout(() => { report.timedOut = true; report.status = 'timeout'; save().finally(() => api.close()); }, 15 * 60 * 1000)
  const loadStarted = Date.now()
  await api.start(map, { width: 960, height: 640, difficulty: 'VeryEasy', cameraWidth: 48, render })
  clearTimeout(deadline)
  report.loadSeconds = (Date.now() - start) / 1000
  report.mapLoadSeconds = (Date.now() - loadStarted) / 1000
  report.loadedModNames = api.gameInfo.modNames
  console.log(JSON.stringify({ stage: 'loaded', count, seconds: report.loadSeconds }))
  report.status = 'checking'; await save()
  const centre = api.center()
  for (let i = 1; i <= count; i++) {
    const id = unitId(i)
    const runtimeId = api.catalog.units.get(id)
    const result = { dependency: names[i - 1], id, runtimeId: runtimeId ?? null, expectedHealthMax: 100 + i, presentInCatalog: runtimeId !== undefined }
    if (runtimeId !== undefined) {
      const created = await api.spawn(id, api.playerId, { x: centre.x - 18 + ((i - 1) % 10) * 4, y: centre.y - 12 + Math.floor((i - 1) / 10) * 4 })
      await api.step(2)
      const current = await api.units()
      result.created = created.map(u => current.find(v => v.tag === u.tag)).filter(Boolean)
      result.ok = result.created.length === 1 && result.created[0].owner === api.playerId && result.created[0].unitType === runtimeId && result.created[0].healthMax === 100 + i && result.created[0].health > 0
    } else result.ok = false
    report.units.push(result)
    await save()
    console.log(JSON.stringify({ stage: 'unit', id, ok: result.ok, runtimeId }))
  }
  await api.step(22)
  const final = await api.units()
  report.finalUnits = final.filter(u => report.units.some(r => r.runtimeId === u.unitType))
  report.survivingTypes = new Set(report.finalUnits.map(u => u.unitType)).size
  report.frame = await api.frame(`${work}/lineup.png`, { x: centre.x, y: centre.y - 6 })
  report.ok = report.units.every(u => u.ok) && report.survivingTypes === count && !report.timedOut
  report.status = report.ok ? 'passed' : 'failed'
} catch (e) { report.status = report.timedOut ? 'timeout' : 'error'; report.error = e.stack; report.ok = false; console.error(e) }
finally {
  clearTimeout(deadline)
  if (api) { await api.close(); await new Promise(r => setTimeout(r, 6000)) }
  if (report.launch?.pid) {
    try {
      const limit = Date.now() + 30000
      do {
        report.clientExited = !execFileSync('tasklist.exe', ['/FI', `PID eq ${report.launch.pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).includes(`"${report.launch.pid}"`)
        if (report.clientExited || Date.now() >= limit) break
        await new Promise(r => setTimeout(r, 2000))
      } while (true)
    } catch (e) { report.cleanupError = e.message }
  }
  report.finished = new Date().toISOString(); report.totalSeconds = (Date.now() - start) / 1000
  await save()
  console.log(JSON.stringify({ stage: 'done', count, status: report.status, ok: report.ok, survived: report.survivingTypes, clientExited: report.clientExited, totalSeconds: report.totalSeconds }))
}
process.exitCode = report.ok && report.clientExited ? 0 : 1
