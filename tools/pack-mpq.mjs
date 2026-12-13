import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,mkdtemp,stat,writeFile} from 'node:fs/promises'
import path from 'node:path'

export async function packCompressedMpq({work,stage,files,openMpqArchiveLayer}) {
  const folder=await mkdtemp(path.join(work,'mpq-files-'))
  for(const file of files){
    const dest=path.resolve(folder,file.path)
    assert(dest.startsWith(folder+path.sep),file.path)
    await mkdir(path.dirname(dest),{recursive:true})
    await writeFile(dest,file.bytes,{flag:'wx'})
  }
  const cli=process.env.CROSSOVER_ALLRACES_MPQCLI ?? 'C:/MODDING/references/VovanSC2GameToolkit/tools/mpqcli/mpqcli.exe'
  execFileSync(cli,['create',folder,'--output',stage,'--game','starcraft2','--compression','2','--compression-next','2'],{stdio:['ignore','pipe','pipe'],maxBuffer:32*1024**2})
  const archive=await openMpqArchiveLayer(stage,{maxArchiveBytes:1024**3,maxEntryBytes:256*1024**2,maxEntries:32768})
  try {
    assert.equal(archive.entries.filter(file=>!file.hidden).length,files.length)
    for(const file of files) assert(Buffer.from(await archive.read(file.path,256*1024**2)).equals(Buffer.from(file.bytes)),file.path)
  } finally { await archive.close() }
  return (await stat(stage)).size
}
