import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const [source,target]=process.argv.slice(2)
assert(source&&target,'Usage: node tools/check-localization-batch.mjs source.txt translated.txt')
const rows=async file=>(await fs.readFile(file,'utf8')).replace(/^\uFEFF/,'').replace(/\r?\n$/,'').split(/\r?\n/)
const pattern=/<[^>]*>|&(?:#\w+|\w+);|##[^#]+##|%[\w$]+|\{\d+\}|\\[nrt]|\/\/\/.*$/g
const a=await rows(source),b=await rows(target)
assert.equal(a.length,b.length,'Entry count')
for(const [i,line] of a.entries()){
  const end=line.indexOf('=')
  assert(end>0&&b[i].slice(0,end+1)===line.slice(0,end+1),'Key/order mismatch at line '+(i+1))
  assert.equal(Boolean(b[i].slice(end+1).trim()),Boolean(line.slice(end+1).trim()),'Unexpected empty or filled value at line '+(i+1))
  assert.deepEqual(b[i].slice(end+1).match(pattern),line.slice(end+1).match(pattern),'Markup/placeholder mismatch at line '+(i+1))
}
console.log('Verified',a.length,'entries')
