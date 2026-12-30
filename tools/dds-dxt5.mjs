// Recompresses an uncompressed 32-bit DDS (all its mip levels) to DXT5, for packed copies only.
import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const kit=process.env.MODKIT_CODEC_KIT ?? 'C:/Projects/ModKit/modkit-core/packages/codec-kit'
const {encodeDxt}=await import(pathToFileURL(path.resolve(kit,'dist/texture/bc.js')).href)

function channel(mask){
  if(!mask) return null
  let shift=0
  while(!((mask>>>shift)&1)) shift++
  assert.equal(mask>>>shift,255,'DDS channel is not 8 bit')
  return shift/8
}

/** The DXT5 copy, or undefined when the file is not an uncompressed DDS. */
export function ddsToDxt5(bytes,name){
  if(bytes.length<128 || bytes.toString('latin1',0,4)!=='DDS ' || (bytes.readUInt32LE(80)&4)) return undefined
  const height=bytes.readUInt32LE(12), width=bytes.readUInt32LE(16), mips=Math.max(1,bytes.readUInt32LE(28))
  // 24-bit textures and cube maps stay as they are.
  if(bytes.readUInt32LE(88)!==32 || bytes.readUInt32LE(112)) return undefined
  const order=[92,96,100,104].map(at=>channel(bytes.readUInt32LE(at)))
  const levels=[]
  let offset=128
  for(let level=0;level<mips;level++){
    const w=Math.max(1,width>>level), h=Math.max(1,height>>level)
    const pixels=new Uint8Array(w*h*4)
    for(let i=0;i<w*h;i++) for(let c=0;c<4;c++) pixels[i*4+c]=order[c]===null?255:bytes[offset+i*4+order[c]]
    offset+=w*h*4
    levels.push(encodeDxt({width:w,height:h,pixels},'dxt5'))
  }
  assert.equal(offset,bytes.length,'DDS size mismatch: '+name)
  const header=Buffer.from(bytes.subarray(0,128))
  header.writeUInt32LE(((header.readUInt32LE(8)&~0x8)|0x80000)>>>0,8) // pitch -> linear size
  header.writeUInt32LE(levels[0].length,20)
  header.writeUInt32LE(4,80)
  header.write('DXT5',84,'latin1')
  header.fill(0,88,108)
  return Buffer.concat([header,...levels])
}
