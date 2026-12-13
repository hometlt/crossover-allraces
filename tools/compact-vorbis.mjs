import {execFileSync,spawnSync} from 'node:child_process'

export function compactVorbis(files) {
  const matches=files.filter(file=>/\.ogg$/i.test(file.path))
  const ffmpeg=process.env.CROSSOVER_ALLRACES_FFMPEG ?? 'ffmpeg'
  const report={quality:4,minimumSaving:0.2,total:matches.length,before:0,after:0,changed:[],skipped:[]}
  execFileSync(ffmpeg,['-version'],{stdio:'ignore'})
  for (const [index,file] of matches.entries()) {
    const before=file.bytes.length
    report.before+=before
    try {
      const bytes=Buffer.from(file.bytes)
      if (bytes.subarray(0,4).toString('ascii')!=='OggS' ||
          bytes.subarray(0,512).indexOf(Buffer.from('\x01vorbis'))<0) {
        report.skipped.push({path:file.path,reason:'Input is not Ogg Vorbis'})
      } else if (/\b(?:loop[_ -]?(?:start|end|length|count)|cue[_ -]?\w+)\s*=/i.test(bytes.subarray(0,64*1024).toString('latin1'))) {
        report.skipped.push({path:file.path,reason:'Audio has authored loop or cue metadata'})
      } else {
        const run=spawnSync(ffmpeg,['-hide_banner','-v','error','-xerror','-i','pipe:0',
          '-map','0:a:0','-af','asetpts=N/SR/TB','-c:a','libvorbis','-q:a','4','-f','ogg','pipe:1'],
        {input:bytes,maxBuffer:64*1024**2,windowsHide:true})
        if (run.error) throw run.error
        if (run.status!==0) throw Error(run.stderr.toString('utf8').trim())
        const encoded=run.stdout
        if (encoded.length && encoded.length*5<=before*4) {
          file.bytes=encoded
          report.changed.push({path:file.path,before,after:encoded.length})
        }
      }
    } catch(error) {
      report.skipped.push({path:file.path,reason:String(error.stderr??error.message).trim()})
    }
    report.after+=file.bytes.length
    if ((index+1)%500===0) console.log("Checked OGG",index+1,"of",matches.length)
  }
  return report
}
