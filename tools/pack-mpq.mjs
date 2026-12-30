import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,mkdtemp,stat,writeFile} from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const maxArchiveBytes = 1024 ** 3

async function packWithMpqCli(work, stage, files, {compression = 2, sectorSize} = {}) {
  const folder=await mkdtemp(path.join(work,'mpq-files-'))
  for(const file of files){
    const dest=path.resolve(folder,file.path)
    assert(dest.startsWith(folder+path.sep),file.path)
    await mkdir(path.dirname(dest),{recursive:true})
    await writeFile(dest,file.bytes,{flag:'wx'})
  }
  const cli=process.env.CROSSOVER_ALLRACES_MPQCLI ?? 'C:/MODDING/references/VovanSC2GameToolkit/tools/mpqcli/mpqcli.exe'
  execFileSync(cli,['create',folder,'--output',stage,'--game','starcraft2','--compression',String(compression),'--compression-next',String(compression),...(sectorSize?['--sector-size',String(sectorSize)]:[])],{stdio:['ignore','pipe','pipe'],maxBuffer:32*1024**2})
}

/** `mpqcli` overrides the zlib default: StormLib compression mask (16 = bzip2) and sector size. */
export async function packCompressedMpq({work,stage,files,openMpqArchiveLayer,mpqcli}) {
  if (process.platform === 'linux' || process.env.CROSSOVER_ALLRACES_MPQ_BACKEND === 'modkit') {
    const root = process.env.MODKIT_BLIZZARD_ROOT
    assert(root && path.isAbsolute(root), 'Set MODKIT_BLIZZARD_ROOT to the installed Blizzard extension checkout')
    const writer = pathToFileURL(path.join(root, 'mpq/src/mpq/fresh-writer.js'))
    const { encodeFreshMpqCooperative } = await import(writer.href)
    const bytes = await encodeFreshMpqCooperative(files, maxArchiveBytes, { compression: 'zlib' })
    await writeFile(stage, bytes, { flag: 'wx' })
  } else {
    await packWithMpqCli(work, stage, files, mpqcli)
  }
  const archive=await openMpqArchiveLayer(stage,{maxArchiveBytes,maxEntryBytes:256*1024**2,maxEntries:131072})
  try {
    assert.equal(archive.entries.filter(file=>!file.hidden).length,files.length)
    for(const file of files) assert(Buffer.from(await archive.read(file.path,256*1024**2)).equals(Buffer.from(file.bytes)),file.path)
  } finally { await archive.close() }
  return (await stat(stage)).size
}
