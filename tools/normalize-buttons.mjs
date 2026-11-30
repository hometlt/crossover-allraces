import { readFile, mkdir, mkdtemp } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
const project = resolve(fileURLToPath(new URL('..', import.meta.url)))
const owner = process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/MODDING/modkit-extensions-blizzard'
const { migrateCrossoverIconPaths } = await import(pathToFileURL(join(owner, 'scripts/migrate-crossover-icon-paths.mjs')).href)
const { normalizeCrossoverButtons } = await import(pathToFileURL(join(owner, 'scripts/normalize-crossover-buttons.mjs')).href)
const temp = 'F:/MKTEMP/crossover-naming'
await mkdir(temp, { recursive: true })
const backup = await mkdtemp(join(temp, 'normalize-'))
const mappings = JSON.parse(await readFile(new URL('./button-icon-paths.json', import.meta.url), 'utf8'))
for (const row of mappings)
  for (const key of ['source', 'destination', 'package']) row[key] = join(project, row[key])
const icons = await migrateCrossoverIconPaths(project, mappings, join(backup, 'icons'))
const buttons = await normalizeCrossoverButtons(project, { backup: join(backup, 'buttons') })
console.log(JSON.stringify({ icons: icons.files, rewritten: icons.changedFiles, buttons: buttons.buttons, backup }))
