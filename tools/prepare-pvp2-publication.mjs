import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [, , kit, release, journal] = process.argv
assert(kit && release && journal && process.argv.length === 5,
  'Expected ModKit, release and review directories')
const { BNET_REGION: region, BNET_PVP2_ID: target, BNET_PVP2_NAME: name } = process.env
assert(['eu', 'us', 'kr'].includes(region) && /^[1-9]\d{0,9}$/u.test(target ?? '') && name?.trim(),
  'Configure the region and exact owned publication ID and name')
const battleTag = 'StarModsA#2580'
const entry = 'Mods/crossover-library/dist/AllRaces2-Extension-PvP2-Integrated.SC2Mod'
const manifest = JSON.parse(await readFile(path.join(release, 'pvp2-release.json'), 'utf8'))
assert.equal(manifest.entry, entry)
if (process.env.GITHUB_SHA) assert.equal(manifest.revisions['crossover-allraces'], process.env.GITHUB_SHA)
const packageEntry = manifest.packages.find(pkg => pkg.file === entry)
assert(packageEntry)

const key = `BNET_${region.toUpperCase()}_TICKET`
const ticket = process.env[key]
delete process.env[key]
const account = process.env.BNET_ACCOUNT_ID
assert(/^\d+:\d+$/.test(account ?? '') && /^[A-Za-z0-9_-]{8,4096}$/.test(ticket ?? ''),
  'Configure the Battle.net account ID and regional ticket for the headless review')
for (const pkg of manifest.packages) {
  assert(/^Mods\/(?:crossover-allraces|crossover-library)\/dist\/[A-Za-z0-9-]+\.SC2Mod$/.test(pkg.file),
    'Unexpected package path in the release manifest')
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path.join(release, pkg.file))) hash.update(chunk)
  assert.equal(hash.digest('hex'), pkg.sha256, 'Staged package differs from the release manifest: ' + pkg.file)
}
const driver = path.join(kit, 'modkit-extensions-blizzard/starcraft2/modules/game/battlenet/ci/battlenet-publish.mjs')
const { prepareCiRevision } = await import(pathToFileURL(driver).href)
process.env.MODKIT_WORKSPACE = path.resolve(kit)
const review = await prepareCiRevision({ region, account, ticket, expectedLabel: battleTag,
  target: Number(target), targetName: name, archiveRoot: path.resolve(release),
  archivePath: path.resolve(release, entry), stateRoot: path.resolve(journal) })
assert.equal(review.sha256, packageEntry.sha256, 'Review differs from the staged release')
await writeFile(path.join(path.resolve(journal), 'pvp2-publication-review.json'), JSON.stringify(review, null, 2) + '\n', { flag: 'wx' })
