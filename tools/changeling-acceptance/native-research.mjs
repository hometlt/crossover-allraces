import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
const install=process.env.MODKITX_SC2_ROOT ?? 'C:/Apps/StarCraft II'
const dir=process.env.CHANGELING_RUN_DIR ?? 'C:/Temp/crossover-allraces/changeling-research'
const [map=join(dir,'AllRaces-CNC-Merged-5899.SC2Map'),stem='AllRaces-CNC-Merged',portArg='5903']=process.argv.slice(2)
const port=Number(portArg)
assert(Number.isInteger(port) && port>0 && port<=65535,'Invalid SC2 API port')
assert(/^[A-Za-z][A-Za-z0-9-]*$/.test(stem),'Invalid package stem')
const relative='Mods/crossover-allraces/dist/'+stem+'.SC2Mod'
const archive=join(install,relative)
const load=member=>import(pathToFileURL(join(install,member)).href)
const {Sc2Api}=await load('Mods/crossover-tiberium/tools/sc2api/sc2api.mjs')
const {readArchiveDependencies}=await load('Mods/crossover-library/tools/ai/game/package-fingerprints.mjs')
const dependencies=await readArchiveDependencies(map)
assert(dependencies.some(reference=>reference.replaceAll('\\','/').endsWith('file:'+relative)), 'Probe map does not depend on the selected archive')
await fs.mkdir(dir,{recursive:true})
const result={archive,sha256:createHash('sha256').update(await fs.readFile(archive)).digest('hex'),map,method:'P1 researches upgrades; SC2 API orders P2 Overseers to Spawn Changeling using control_enemy. No disguise call.',cases:[]}
const save=()=>fs.writeFile(join(dir,'upgraded-disguises-'+port+'.json'),JSON.stringify(result,null,2))
let api
const matrix=[
 ['ShieldWall','BarracksTechLab','BarracksTechLabResearch','ResearchCombatShield',1,'Marine','ChangelingMarineShield'],
 ['zerglingmovementspeed','SpawningPool','SpawningPoolResearch','EvolveMetabolicBoost',1,'Zergling','ChangelingZerglingWings'],
 ['UmojanCombatShield','UmojanScienceFacilityRed','UmojanResearchScienceRed','UmojanResearchCombatShield',2,'UmojanMarine','UmojanChangelingMarineShield'],
]
try{
 result.phase='launch'; await save()
 api=await Sc2Api.launch({installation:install,port,width:640,height:360,tempDir:join(dir,'client-'+port),startupTimeoutMs:360000})
 result.phase='start'; await save()
 await api.start(map,{render:false,disableFog:true})
 console.log('Loaded merged map for native research')
 await api.cheat('control_enemy','all_resources','fast_build','free','show_map')
 await api.step(8)
 const upgrades=(await api.request({data:{upgradeId:true}})).data.upgrades
 const owned=async()=>new Set((await api.observe()).observation.rawData.player.upgradeIds??[])
 const ctr=api.center()
 let slot=0
 for(const [upgrade,structure,link,button,index,target,variant] of matrix){
  const row={upgrade,target,variant,passed:false}
  result.cases.push(row)
  const upgradeId=upgrades.find(u=>u.name.toLowerCase()===upgrade.toLowerCase())?.upgradeId
  try{
   assert(upgradeId,'Upgrade is missing from SC2 API catalog')
   let producer
   const northWest=[[0,7],[4,7],[-4,7],[0,2],[0,12],[4,2],[-4,2],[4,12],[-4,12],[0,-6],[-4,-6],[4,-6]]
   const requested=structure==='BarracksTechLab'?'Barracks':structure
   for(const [x,y] of northWest){
    ;[producer]=await api.spawn(requested,1,{x:ctr.x-30+x,y:ctr.y+y})
    if(producer)break
   }
   assert(producer,'Research producer is missing')
   await api.step(64)
   if(structure==='BarracksTechLab'){
    const options=(await api.availableAbilities(producer.tag))[0]?.abilities??[]
    row.addonOptions=options.filter(a=>/TechLab/i.test(a.linkName??'')||/TechLab/i.test(a.buttonName??''))
    const addon=row.addonOptions.find(a=>/TechLab/i.test(a.buttonName??''))
    assert(addon,'Barracks lacks Tech Lab ability')
    row.addonCommand=await api.command(producer.tag,addon.abilityId)
    for(let i=0;i<12;i++){
     await api.step(120)
     const addonUnit=(await api.units()).find(u=>u.name==='BarracksTechLab'&&u.owner===1&&u.buildProgress>=1)
     if(addonUnit){producer=addonUnit;break}
    }
    assert.equal(producer.name,'BarracksTechLab')
   }
   const candidates=api.catalog.abilities.get(link)??[]
   const choices=(await api.availableAbilities(producer.tag))[0]?.abilities??[]
   row.candidates=candidates.map(({linkIndex,buttonName,abilityId})=>({linkIndex,buttonName,abilityId}))
   row.available=choices.map(({linkName,linkIndex,buttonName})=>({linkName,linkIndex,buttonName}))
   const command=candidates.find(a=>a.buttonName===button)??candidates.find(a=>(a.linkIndex??0)===index)
   assert(command,'Missing research command')
   row.research=await api.command(producer.tag,command.abilityId)
   for(let i=0;i<16&&!(await owned()).has(upgradeId);i++)await api.step(192)
   assert((await owned()).has(upgradeId),'SC2 did not grant the research')
   row.upgradeId=upgradeId
   const p={x:ctr.x,y:ctr.y+7}
   const prior=new Set((await api.units()).map(u=>u.tag))
   const get=async()=>(await api.units()).filter(u=>!prior.has(u.tag)&&u.health>0)
   const [enemy]=await api.spawn(target,1,{x:p.x+8,y:p.y})
   assert.equal(enemy?.owner,1)
   const [caster]=await api.spawn('Overseer',2,p)
   assert.equal(caster?.owner,2)
   await api.setValue(caster.tag,'Energy',200)
   row.cast=await api.cast(caster.tag,'SpawnChangeling')
   assert(row.cast.includes('Success'),'Spawn Changeling order was rejected')
   for(let i=0;i<17;i++){
    await api.step(2)
    const units=(await get()).filter(u=>u.owner===2)
    const ordinary=units.find(u=>u.name==='Changeling'); if(ordinary&&!row.ordinary)row.ordinary={tag:ordinary.tag,owner:ordinary.owner}
    const transformed=units.find(u=>u.name===variant)
    row.observed=units.map(({name,owner,tag})=>({name,owner,tag}))
    if(transformed){ row.passed=true;break }
   }
  }catch(error){row.error=String(error)}
  const participants=(await api.units()).filter(u=>u.owner===2||(u.owner===1&&Math.hypot(u.pos.x-ctr.x,u.pos.y-(ctr.y+7))<20)).filter(u=>u.health>0)
  if(participants.length){ await api.debug([{killUnit:{tag:participants.map(u=>u.tag)}}]); await api.step(256) }
  await save()
  console.log(JSON.stringify(row))
  slot++
 }
 result.phase='complete'
 if(result.cases.some(c=>!c.passed))process.exitCode=1
}catch(error){result.error=String(error);process.exitCode=1;console.error(error)}
finally{await save();await api?.close()}

