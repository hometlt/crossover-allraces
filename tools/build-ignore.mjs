import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile} from 'node:fs/promises'
import path from 'node:path'

/** Evaluate the config with Git's native ignore parser. */
export async function ignoredBuildPaths({root,work,paths}) {
  const config=path.join(root,'.buildignore')
  await readFile(config)
  const repository=await mkdtemp(path.join(work,'build-ignore-'))
  execFileSync('git',['init','--quiet',repository])
  let output
  try {
    output=execFileSync('git',['-c','safe.directory='+repository.split(path.sep).join('/'),'-c','core.ignoreCase=true','-c','core.excludesFile='+config,
      'check-ignore','--no-index','-z','--stdin'],{
      cwd:repository,input:Buffer.from(paths.join('\0')+'\0'),maxBuffer:32*1024**2,
    })
  } catch(error) {
    if(error.status!==1) throw error
    output=error.stdout
  }
  return new Set(output.toString('utf8').split('\0').filter(Boolean))
}
