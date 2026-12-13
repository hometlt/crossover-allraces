import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export async function composeBroodWarScionAI({work,prepared,mods}) {
  const tool = name => fileURLToPath(new URL(name,import.meta.url))
  const pins = JSON.parse(await readFile(tool('broodwar-scion-ai-inputs.json'),'utf8'))
  const staging = await mkdtemp(path.join(work,'galaxy-'))
  const prefix = 'Base.SC2Data/TriggerLibs/'
  const base = path.join(mods,'scion-data.SC2Mod',prefix)
  const normalized = async file => (await readFile(file,'utf8')).replaceAll('\r\n','\n')
  const check = (text,expected,name) =>
    assert.equal(createHash('sha256').update(text).digest('hex'),expected,'AI patch input changed: '+name)
  for (const [file,sha] of Object.entries(pins)) {
    const scion = await normalized(path.join(base,file))
    check(scion,sha.scion,'Scion '+file)
    let evo
    try { evo=await normalized(path.join(prepared,'scevo-multi.SC2Mod',prefix,file)) }
    catch(error) {
      if (error.code!=='ENOENT') throw error
      evo=await normalized(path.join(prepared,'scevo-core.SC2Mod',prefix,file))
    }
    check(evo,sha.evo,'Evo '+file)
    const destination = path.join(staging,file)
    await mkdir(path.dirname(destination),{recursive:true})
    await writeFile(destination,scion.endsWith('\n') ? scion : scion+'\n',{flag:'wx'})
  }
  execFileSync('git',['apply','--whitespace=nowarn',tool('broodwar-scion-ai.patch')],{cwd:staging,stdio:'inherit'})
  const result = new Map()
  for (const file of Object.keys(pins)) result.set((prefix+file).toLowerCase(),await readFile(path.join(staging,file),'utf8'))
  return result
}
