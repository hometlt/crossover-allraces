import fs from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const planOnly = process.argv.includes('--plan-only')
const withUpgrades = process.argv.includes('--upgrades')
const args = process.argv.slice(2).filter(arg => arg !== '--plan-only' && arg !== '--upgrades')
const install = process.env.MODKITX_SC2_ROOT ?? 'C:/Apps/StarCraft II'
const dir = process.env.CHANGELING_RUN_DIR ?? 'C:/Projects/ModKit/.temp/ModKit/changeling-replay'
const retained = process.env.CHANGELING_RETENTION_ROOT ?? 'C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/changeling-20261130'
const [stem = 'AllRaces-CNC-Merged', selection, portArg = '5891'] = args
const subset = selection === 'all' || selection === 'missing' ? null : selection?.split(',')
const port = Number(portArg)
const rel='Mods/crossover-allraces/dist/'+stem+'.SC2Mod'
const map=dir+'/'+stem+'-'+port+'.SC2Map'
const galaxy=dir+'/setup-'+port+'.galaxy'
const planPath = join(retained, 'crossover-disguises.json')
const plan = JSON.parse(await fs.readFile(planPath, 'utf8')).mods
const groups=['Luxoria-Data','Synoid-Data','BattleAcesProduction','Emperor-Data','generals-data','greygoo-data','Hyperwar-Versus-Vise-Data','WarZone']
const added=Object.entries(plan).filter(([name])=>groups.some(g=>name.endsWith('/'+g+'.SC2Mod'))).flatMap(([,rows])=>rows.map(({target,variant})=>[target,variant]))
const tiberium=['NodMilitant','GDIRifleman','ScrinDisintegrator','CABALDevout','ZOCOMZoneTrooper','SovietConscript','AlliedPeacekeeper','EmpireWarrior','BlueMarine','RedConscript','YuriInitiate']
const all=[
 ['Marine','ChangelingMarine'],['Zealot','ChangelingZealot'],['Zergling','ChangelingZergling'],
 ['StrikeTrooper','ChangelingStrikeTrooper'],['Spitfire','ChangelingSpitfire'],['Xayidling','ChangelingXayidling'],['Volt','ChangelingVolt'],
 ['MarineSCBW','ChangelingMarineSCBW'],['ZealotSCBW','ChangelingZealotSCBW'],['ZerglingSCBW','ChangelingZerglingSCBW'],
 ['InfantryRifle','ChangelingInfantryRifle'],['ZHBRWarrior','ZHBRWarrior@Changeling'],
 ['UmojanMarine','UmojanChangelingMarine'],['Flamespitter','ChangelingFlamespitter'],['TalDarimSupplicant','ZerDarimChangelingSupplicant'],['Servitor','ChangelingServitor'],
 ...tiberium.map(id=>[id,'Changeling'+id]),...added,
 ['Marine','ChangelingMarineShield','ShieldWall'],['Zergling','ChangelingZerglingWings','zerglingmovementspeed'],['UmojanMarine','UmojanChangelingMarineShield','UmojanCombatShield'],
]
const seenPass=new Set()
if (selection === 'missing') {
 for (const n of [5894, 5895, 5897]) {
  const name = stem + '-' + n + '.json'
  const receipt = await fs.readFile(join(dir, name), 'utf8').catch(error => {
   if (error.code !== 'ENOENT') throw error
   return fs.readFile(join(retained, name), 'utf8')
  })
  const r = JSON.parse(receipt)
  for(const c of r.cases.filter(c=>c.passed))seenPass.add(c.variant)
 }
}
const rows=all.filter(([target,variant,upgrade])=>(!upgrade||withUpgrades)&&(!subset||subset.includes(target))&&!seenPass.has(variant))
assert.equal(all.length,54)
assert(rows.length,'Empty matrix')
if (planOnly) {
 console.log(JSON.stringify({ planPath, totalCases: all.length, selectedCases: rows.length, previousPasses: seenPass.size }))
 process.exit(0)
}

process.env.MODKITX_SC2_ROOT ??= install
const { Sc2Api } = await import(pathToFileURL(join(install, 'Mods/crossover-tiberium/tools/sc2api/sc2api.mjs')).href)
await fs.mkdir(dir, { recursive: true })
const result={archive:install+'/'+rel,sha256:createHash('sha256').update(await fs.readFile(install+'/'+rel)).digest('hex'),map,method:'SC2 API casts SpawnChangeling on Overseer; target introduced only after ordinary Changeling is visible; no disguise effect invoked by harness',cases:[]}
const save=()=>fs.writeFile(dir+'/'+stem+'-'+port+'.json',JSON.stringify(result,null,2))
await fs.writeFile(galaxy,'void InitMap() {}'+String.fromCharCode(10))
execFileSync(process.execPath,[install+'/Mods/crossover-library/tools/ai/game/build-port-check-map.mjs',install+'/Maps/Newkirk.SC2Map',map,'--script='+galaxy,'--dep=file:'+rel],{stdio:'inherit'})
let api
const brief=({name,tag,owner,alliance,pos,health})=>({name,tag,owner,alliance,pos,health})
try{
 result.phase='launch'; await save()
 api=await Sc2Api.launch({port,width:640,height:360,tempDir:dir+'/client-'+port,...(process.env.CHANGELING_D3D?{graphicsApi:process.env.CHANGELING_D3D}:{}),startupTimeoutMs:420000})
 result.phase='start'; await save(); console.log('API ready, opening map')
 await api.start(map,{render:false,disableFog:true})
 result.phase='cases'; result.catalog=all.map(([t,v])=>({t,v,present:api.catalog.units.has(t)&&api.catalog.units.has(v)}))
 await save();console.log('Map loaded',JSON.stringify(result.catalog.filter(x=>!x.present)))
 const center=api.center()
 const arenas=[[0,7],[-30,7],[-30,-21],[14,7],[-10,-10],[-20,18],[15,-10],[-40,0],[4,-12],[-15,5],[10,15],[-25,-10],[25,0]]
   .map(([x,y])=>({x:center.x+x,y:center.y+y}))
 let nextArena=0
 await api.cheat('show_map')
 let upgraded=false;
 for (const [target,variant,upgrade] of rows){
  if(upgrade&&!upgraded){ await api.cheat('upgrade'); await api.step(8); upgraded=true }
  const row={target,variant,upgrade,passed:false}
  result.cases.push(row)
  let initial=await api.units()
  const previous=initial.filter(u=>(u.owner===1||u.owner===2)&&u.health>0)
  if(previous.length) {
   await api.debug([{killUnit:{tag:previous.map(u=>u.tag)}}])
   await api.step(192)
   initial=await api.units()
  }
  const clear=p=>initial.every(u=>u.owner!==2 || Math.hypot(u.pos.x-p.x,u.pos.y-p.y)>23)
  const index=Array.from(arenas.keys(),i=>(i+nextArena)%arenas.length).find(i=>clear(arenas[i]))
  if(index===undefined) throw Error('No clean arena for '+target)
  nextArena=(index+1)%arenas.length
  const before=new Set(initial.map(u=>u.tag))
  const fresh=async()=>(await api.units()).filter(u=>!before.has(u.tag))
  try{
   let spawned
   for(let attempt=0;attempt<arenas.length&&!spawned;attempt++){
    const pos=arenas[(index+attempt)%arenas.length]
    if(!clear(pos))continue
    const [caster]=await api.spawn('Overseer',1,pos)
    assert(caster?.owner===1,'No Overseer')
    await api.setValue(caster.tag,'Energy',200)
    row.cast=await api.cast([caster.tag],'SpawnChangeling')
    if(!row.cast.includes('Success')){
     await api.debug([{killUnit:{tag:[caster.tag]}}])
     await api.step(12)
     continue
    }
    await api.step(18)
    const local=(await fresh()).filter(u=>Math.hypot(u.pos.x-pos.x,u.pos.y-pos.y)<4&&u.owner===1&&u.health>0)
    spawned=local.find(u=>u.name==='Changeling')
    if(spawned)row.arena=pos
    else if(local.length){ await api.debug([{killUnit:{tag:local.map(u=>u.tag)}}]); await api.step(192) }
   }
   assert(spawned,'No ordinary Changeling survived the empty-arena search')
   row.spawned=brief(spawned)
   const [enemy]=await api.spawn(target,2,{x:spawned.pos.x+Number(process.env.CHANGELING_RANGE??9),y:spawned.pos.y})
   assert(enemy,'Target was not visible')
   row.enemy=brief(enemy)
   assert.equal(enemy.alliance,'Enemy','Target must be hostile in the native observation')
   for(let j=0;j<14;j++){
    await api.step(2)
    const observed=await fresh()
    const transformed=observed.find(u=>u.name===variant&&u.owner===1&&u.health>0)
    row.final=observed.map(brief)
    if(observed.some(u=>u.owner===2&&u.tag!==enemy.tag&&u.health>0&&Math.hypot(u.pos.x-spawned.pos.x,u.pos.y-spawned.pos.y)<=13)){ row.error='Extra enemy entered arena'; break }
    if(!observed.some(u=>u.tag===spawned.tag&&u.health>0)&&!transformed){ row.disappearedAt=(j+1)*2+2; break }
    if(transformed){
      row.afterTargetLoops=(j+1)*2+2
      row.transformed=brief(transformed)
      row.passed=true
      break
    }
   }
  }catch(error){row.error=String(error)}
  await save()
  console.log(JSON.stringify({target,variant,passed:row.passed,error:row.error,result:row.cast,actual:row.final?.map(u=>u.name)}))
 }
 result.phase='complete'
 if(result.cases.some(c=>!c.passed))process.exitCode=1
}catch(error){result.error=String(error);result.log=api?.log?.slice(-20);process.exitCode=1;console.error(error)}
finally{ await save(); await api?.close() }
