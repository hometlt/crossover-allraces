import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { constants, createReadStream } from 'node:fs'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [game, extension, output] = process.argv.slice(2).map(p => path.resolve(p))
const blizzard = process.env.MODKIT_BLIZZARD_ROOT
assert(game && extension && output && blizzard, 'Expected game root, extension, output and MODKIT_BLIZZARD_ROOT')
const load = member => import(pathToFileURL(path.join(blizzard, member)).href)
const { openMpqArchiveLayer } = await load('mpq/dist/mpq/layer-node.js')
const metadata = 'starcraft2/dist/modules/mod/codecs/document-metadata/core'
const { parseDocumentInfo, documentInfoDependencies } = await load(metadata + '/document-info.js')
const { parseDocumentHeader } = await load(metadata + '/document-header.js')
const slash = value => value.replaceAll('\\', '/')
const entry = 'Mods/crossover-library/dist/AllRaces2-Extension-PvP2-Integrated.SC2Mod'
assert.equal(slash(path.relative(game, extension)).toLowerCase(), entry.toLowerCase())
const shared = 'Mods/crossover-library/dist/RTSShared-PvP2-Assets.SC2Mod'
const groups = ['AllRaces', 'ThaBombs', 'BroodWar-TerranZerg', 'BroodWar-Protoss']
const groupPath = group => new RegExp(`^Mods/crossover-allraces/dist/PvP2-Integrated-${group}-Assets(?:-\\d+)*\\.SC2Mod$`, 'i')
const releasePath = file => file === shared || groups.some(group => groupPath(group).test(file))
const hashFile = async file => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}
const packages = []
const seen = new Set()
const todo = [entry]
for (const file of todo) {
  if (seen.has(file)) continue
  seen.add(file)
  const source = path.join(game, file)
  const { size } = await stat(source)
  assert(size < 300_000_000, file + ' exceeds 300 MB')
  const archive = await openMpqArchiveLayer(source, {
    maxArchiveBytes: 300_000_000, maxEntries: 32768, maxEntryBytes: 128 * 1024 ** 2,
  })
  try {
    const read = async member => Buffer.from(await archive.read(member, 16 * 1024 ** 2))
    const dependencies = documentInfoDependencies(parseDocumentInfo((await read('DocumentInfo')).toString('utf8')))
    assert.deepEqual(parseDocumentHeader(await read('DocumentHeader')).dependencies, dependencies, file)
    for (const dependency of dependencies) {
      const member = slash(dependency).match(/(?:^|,)file:(Mods\/.+\.SC2Mod)$/iu)?.[1]
      assert(member, 'Unknown dependency ' + dependency)
      if (/^Mods\/[^/]+\.SC2Mod$/iu.test(member)) continue
      assert(releasePath(member), 'Unexpected dependency ' + member)
      todo.push(member)
    }
    if (file === entry) {
      const triggers = (await read('Triggers')).toString('utf8')
      for (const id of ['RNAV', 'RCON', 'RPWR', 'ARMP']) {
        assert(triggers.includes(`<Library Id="${id}"`), 'Missing library ' + id)
      }
    } else {
      assert(!await archive.lookup('Triggers'), 'Asset package contains Triggers: ' + file)
    }
    const destination = path.join(output, file)
    await mkdir(path.dirname(destination), { recursive: true })
    const sha256 = await hashFile(source)
    await copyFile(source, destination, constants.COPYFILE_EXCL)
    assert.equal(await hashFile(destination), sha256, 'Copy mismatch: ' + file)
    packages.push({ file, bytes: size, sha256, dependencies })
  } finally {
    await archive.close()
  }
}
assert(seen.has(shared), 'Missing shared assets')
for (const group of groups) assert([...seen].some(file => groupPath(group).test(file)), 'Missing asset group ' + group)
const revisions = Object.fromEntries(['crossover-allraces', 'crossover-library', 'crossover-broodwar', 'all-races-pvp-2']
  .map(repo => [repo, execFileSync('git', ['-C', path.join(game, 'Mods', repo), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()]))
const runtimeManifest = path.join(blizzard, '..', 'pvp2-modkit-runtime.json')
const runtimeText = await readFile(runtimeManifest, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error
})
const release = { entry, packages, revisions }
if (runtimeText) release.modkitRuntime = JSON.parse(runtimeText)
await writeFile(path.join(output, 'pvp2-release.json'), JSON.stringify(release, null, 2) + '\n', { flag: 'wx' })
console.log(`Verified ${packages.length} release packages`)
