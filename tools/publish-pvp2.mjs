import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [, , kit, game, release, journal, command] = process.argv
assert(kit && game && release && journal && ['prepare', 'publish'].includes(command), 'Expected ModKit, SC2, release and journal directories, then prepare or publish')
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
if (command === 'publish') {
  const approved = JSON.parse(process.env.BNET_ASSET_SHA256_JSON ?? '{}')
  for (const pkg of manifest.packages.filter(item => item.file !== entry)) {
    assert.equal(approved[pkg.file], pkg.sha256, 'Built asset differs from the approved Battle.net asset revision: ' + pkg.file)
  }
}
const archivePath = path.join(game, entry)
const sha256 = createHash('sha256').update(await readFile(archivePath)).digest('hex')
assert.equal(sha256, packageEntry.sha256, 'Installed archive differs from the staged release')

const mcp = path.join(kit, 'modkit-core/apps/mcp')
const sdk = path.join(mcp, 'node_modules/@modelcontextprotocol/client/dist')
const load = file => import(pathToFileURL(file).href)
const { Client } = await load(path.join(sdk, 'index.mjs'))
const { StdioClientTransport } = await load(path.join(sdk, 'stdio.mjs'))
const client = new Client({ name: 'pvp2-release', version: '1' })
const transport = new StdioClientTransport({ command: process.execPath, args: [path.join(mcp, 'publisher/stdio.mjs')] })
const tool = 'modkit.content_source_publication'
async function call(method, ...args) {
  const response = await client.callTool({ name: tool, arguments: { method, args } }, { timeout: 40 * 60_000 })
  const result = response.structuredContent
  if (response.isError || result?.completeness !== 'complete') {
    throw new Error(`ModKit ${method} failed (${result?.diagnostics?.map(row => row.code).join(', ') ?? 'no receipt'})`)
  }
  return result.data?.value ?? result.data
}

try {
  await client.connect(transport)
  assert((await client.listTools()).tools.some(entry => entry.name === tool), 'Publisher relay has no publication tool')
  const snapshot = await call('snapshot')
  const matches = snapshot.connections.filter(item => item.region === region && item.label === battleTag)
  assert.equal(matches.length, 1, `Sign in to ModKit Publisher as ${battleTag} in ${region}`)
  const root = snapshot.roots.find(item => item.id === 'mine:' + matches[0].id)
  assert(root, 'No live owned publication catalogue')
  async function owned() {
    await call('refresh', root.id)
    const found = []
    for (let offset = 0; offset !== null;) {
      const result = await call('list', root.id, '', offset)
      found.push(...result.items.filter(row => String(row.publication?.id) === target))
      assert(result.nextOffset === null || result.nextOffset > offset, 'Owned catalogue did not advance')
      offset = result.nextOffset
    }
    assert.equal(found.length, 1, 'Expected publication ID is not uniquely owned by the configured account')
    assert(found[0].publication.isMod && found[0].publication.name === name, 'Publication name/type differs from the approved target')
    return found[0]
  }
  const previous = await owned()
  const review = await call('prepareRevision', root.id, previous.path, { archivePath })
  assert(review.target?.mode === 'update' && String(review.target.id) === target && review.name === name &&
    review.region === region && review.sha256 === sha256 && review.target.expectedVersion === previous.publication.version &&
    review.visibility === (previous.publication.private ? 'private' : 'public') && review.locked === previous.publication.locked,
  'Prepared review differs from the approved revision')
  const intent = { operationId: review.id, region, target, name, sha256, version: previous.publication.version }
  console.log(JSON.stringify({ status: 'prepared', ...intent }))
  if (command === 'publish') {
    const folder = path.join(journal, `${region}-${target}`)
    await mkdir(folder, { recursive: true })
    let alreadyPublished = false
    for (const filename of await readdir(folder)) {
      if (!filename.endsWith('.intent.json')) continue
      const completed = filename.replace('.intent.json', '.receipt.json')
      const receipt = await readFile(path.join(folder, completed), 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error
      })
      assert(receipt, 'Reconcile an earlier publication before another upload: ' + filename)
      if (JSON.parse(receipt).archiveSha256 === sha256) alreadyPublished = true
    }
    if (alreadyPublished) {
      console.log('This archive already has a verified publication receipt.')
    } else {
      const key = createHash('sha256').update(review.id).digest('hex')
      await writeFile(path.join(folder, key + '.intent.json'), JSON.stringify(intent), { flag: 'wx' })
      const receipt = await call('publish', review.id)
      assert(receipt.status === 'published' && receipt.serverRevisionVerified === true &&
        receipt.operationId === review.id && receipt.region === region && receipt.archiveSha256 === sha256 &&
        String(receipt.publication?.id) === target && receipt.publication.version > previous.publication.version,
      'Reconcile server outcome for operation ' + review.id)
      assert.equal((await owned()).publication.version, receipt.publication.version, 'Published revision differs from refreshed catalogue')
      await writeFile(path.join(folder, key + '.receipt.json'), JSON.stringify(receipt), { flag: 'wx' })
      console.log(JSON.stringify({ status: 'verified', ...intent, serverVersion: receipt.publication.version }))
    }
  }
} finally {
  await client.close()
}
