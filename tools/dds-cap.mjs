// Limits a texture to `limit` pixels by dropping its top mip levels: the remaining levels are
// copied as they are. Textures without mips, cube and volume maps and UI or terrain art stay whole.
const excluded=/(?:^|[\\/_.-])(?:icons?|btn|wireframe|ui|loading|loadscreen|terrain|cliffs?)(?:[\\/_.-]|$)/i
const blockBytes={DXT1:8,DXT3:16,DXT5:16,ATI1:8,ATI2:16,BC4U:8,BC5U:16}

/** The smaller copy, or undefined when the file stays as it is. */
export function capDds(bytes,name,limit){
  if(excluded.test(name) || bytes.length<128 || bytes.toString('latin1',0,4)!=='DDS ' || bytes.readUInt32LE(112)) return undefined
  let height=bytes.readUInt32LE(12), width=bytes.readUInt32LE(16), mips=bytes.readUInt32LE(28)
  const compressed=bytes.readUInt32LE(80)&4
  const block=compressed ? blockBytes[bytes.toString('latin1',84,88)] : undefined
  const pixel=compressed ? 0 : bytes.readUInt32LE(88)/8
  if(compressed ? !block : ![1,2,3,4].includes(pixel)) return undefined
  const size=(w,h)=>compressed ? Math.ceil(w/4)*Math.ceil(h/4)*block : w*h*pixel
  let offset=128, dropped=0
  while(Math.max(width,height)>limit && mips>1){
    offset+=size(width,height)
    width=Math.max(1,width>>1); height=Math.max(1,height>>1); mips--; dropped++
  }
  if(!dropped) return undefined
  let end=offset
  for(let level=0;level<mips;level++) end+=size(Math.max(1,width>>level),Math.max(1,height>>level))
  // A file whose length does not match its header is left alone.
  if(end!==bytes.length) return undefined
  const header=Buffer.from(bytes.subarray(0,128))
  header.writeUInt32LE(height,12)
  header.writeUInt32LE(width,16)
  if(header.readUInt32LE(20)) header.writeUInt32LE(compressed ? size(width,height) : width*pixel,20)
  header.writeUInt32LE(mips,28)
  return Buffer.concat([header,bytes.subarray(offset)])
}
