import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
const core=(process.env.MODKIT_BLIZZARD_ROOT??'C:/MODDING/modkit-extensions-blizzard')+'/starcraft2/dist/modules/strings/shared/core/'
const load=name=>import(pathToFileURL(core+name+'.js'))
const [{parseSc2Strings,parseSc2StringsOrdered},{compareLocales},{diffStringTexts,stringsText},{SC2_LOCALES}]=await Promise.all(['text-file','analysis','diff','constants'].map(load))
const out=path.resolve(process.argv[2]??path.join(root,'localization'))
const old=path.join(root,'-')
const read=async file=>{try{const bytes=await fs.readFile(file); const encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8'; return new TextDecoder(encoding,{fatal:true}).decode(bytes)}catch(e){if(e.code!=='ENOENT')throw e;return ''}}
const save=async (file,value)=>{const target=path.join(out,file);await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,value)}
const json=(file,x)=>save(file,JSON.stringify(x,null,2)+'\n')
const tables=['GameStrings','TriggerStrings']
const locales=SC2_LOCALES.filter(x=>x.id!=='enUS')
const legacy=new Map(await Promise.all(locales.map(async l=>[l.id,parseSc2Strings(await read(path.join(old,'output',l.id+'.txt')))])))
const rootMods=path.join(root,'mods')
const mods=(await fs.readdir(rootMods,{withFileTypes:true})).filter(x=>x.isDirectory()&&/\.SC2Mod$/i.test(x.name)).map(x=>x.name).sort()
const sources=new Map(), ownership=new Map()
const loc=(mod,locale,table)=>path.join(rootMods,mod,locale+'.SC2Data','LocalizedData',table+'.txt')
for(const mod of mods)for(const table of tables){
 const text=await read(loc(mod,'enUS',table)), entries=parseSc2Strings(text)
 sources.set(mod+'/'+table,{text,entries})
 for(const key of entries.keys()){
  const owner=ownership.get(key)??new Set()
  owner.add(mod+'/'+table);ownership.set(key,owner)
 }
}
const summary=[]
for(const mod of mods){
 const catalog=path.join(rootMods,mod,'Base.SC2Data','GameData')
 const docs=await fs.readdir(catalog,{recursive:true,withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e})
 const contexts=new Map()
 for(const entry of docs.filter(e=>e.isFile()&&/\.xml$/i.test(e.name))){
  const file=path.join(entry.parentPath,entry.name)
  const xml=await read(file)
  for(const match of xml.matchAll(/<([A-Za-z][\w]*)\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)){
   const [,type,id,body]=match
   const fields=[...body.matchAll(/<(?:Race|Parent|Effect|Behavior|Unit|Weapon|Range|Period|Duration|Amount|Radius|Tooltip|Name|AbilCmd|InfoArray|EffectArray|Catalog)\b[^>]{0,220}/g)].slice(0,14).map(x=>x[0]+'>')
   if(!contexts.has(id))contexts.set(id,[])
   contexts.get(id).push({type,file:path.relative(catalog,file),fields})
  }
 }
 const triggers=await read(path.join(rootMods,mod,'Triggers'))
 for(const table of tables){
  const {text,entries}=sources.get(mod+'/'+table)
  if(!entries.size)continue
  const short=mod.replace(/(?:-Data)?\.SC2Mod$/i,'')
  const oldName=short==='Dragons'?'Dragon':short==='TalDarim'?'Taldarim':short
  const baseline=table==='GameStrings'?await read(path.join(old,oldName+'_GameStrings.txt')):''
  const before=parseSc2Strings(baseline)
  const changes=baseline?diffStringTexts(baseline,text):[]
  const changed=new Set(changes.filter(x=>x.kind==='modified').map(x=>x.key))
  const context=Object.fromEntries([...entries].map(([key,value])=>{
   const parts=key.split('/'),id=parts.at(-1)
   const related=[...entries].filter(([k])=>k!==key&&k.split('/').at(-1)===id).slice(0,8)
   const hits=table==='TriggerStrings'&&id.length>=5?triggers.indexOf('Id="'+id+'"'):-1
   return [key,{source:value,category:parts.slice(0,-1).join('/'),entity:id,
    related:Object.fromEntries(related),catalog:(contexts.get(id)??[]).slice(0,8),
    ...(hits>=0?{triggerXml:triggers.slice(Math.max(0,hits-80),hits+380)}:{})}]
  }))
  await json(mod+'/'+table+'.context.json',context)
  await json(mod+'/'+table+'.source-changes.json',{baseline:baseline?oldName+'_GameStrings.txt':null,changes})
  for(const l of locales){
   const targetText=await read(loc(mod,l.id,table)), target=parseSc2Strings(targetText)
   const comparison=compareLocales(parseSc2StringsOrdered(text),parseSc2StringsOrdered(targetText))
   const review=new Set([...comparison.identical,...changed])
   const missing=new Set([...comparison.missing,...comparison.empty])
   const rows=[...entries].flatMap(([key,value])=>{
    if(!missing.has(key)&&!review.has(key))return []
    const legacyHint=ownership.get(key).size===1?legacy.get(l.id).get(key):undefined
    return [{key,value,status:missing.has(key)?'missing-or-empty':'review',...(changed.has(key)?{historicalEnglish:before.get(key)}:{}),
      ...(target.has(key)?{current:target.get(key)}:{}),...(legacyHint?{legacyHint}:{})}]
   })
   for(const [index,start] of Array.from({length:Math.ceil(rows.length/100)},(_,i)=>[i+1,i*100])){
    const base=mod+'/'+l.id+'/'+table+'/'+String(index).padStart(3,'0')
    const batch=rows.slice(start,start+100)
    await save(base+'.txt',stringsText(batch))
    await json(base+'.context.json',{mod,locale:l,table,rows:batch.map(row=>({...row,...context[row.key]}))})
   }
   await json(mod+'/'+l.id+'/'+table+'/status.json',{...comparison,baseline:baseline?oldName+'_GameStrings.txt':null,rowCount:rows.length})
   summary.push({mod,locale:l.id,table,source:entries.size,missing:missing.size,review:rows.length-missing.size,orphaned:comparison.orphaned.length,baseline:!!baseline})
  }
 }
}
await save('TRANSLATION_PROMPT.md',await read(path.join(root,'tools','localization-prompt.md')))
await json('summary.json',{locales,mods,summary})
console.log({out,mods:mods.length,locales:locales.length,targets:summary.length,rows:summary.reduce((n,x)=>n+x.missing+x.review,0)})
