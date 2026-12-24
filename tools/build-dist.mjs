import { composeBroodWarScionAI } from './compose-broodwar-scion-ai.mjs'
import { packCompressedMpq } from './pack-mpq.mjs'
import { assetPackages, buildAssets, mechanicsDependency, sharedAssetDependency } from './build-assets.mjs'
import { cncAssetGroups, cncExtraInputs } from './cnc-inputs.mjs'
import { generateViseMods } from './vise-inputs.mjs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const install = path.resolve(root, '../..')
const repo = path.resolve(process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/MODDING/modkit-extensions-blizzard')
const require = createRequire(path.join(repo, 'package.json'))
const work = await mkdtemp(path.join(process.env.CROSSOVER_ALLRACES_WORK ?? root, '.allraces-build-'))
const bundle = path.join(work, 'modkit.mjs')
const imports = [
  ['Sc2DesktopContentSources', 'starcraft2/modules/game/battlenet/content-sources/local-content-sources.ts'],
  ['PACKAGE_COMPONENT_PATH', 'starcraft2/modules/mod/shared/export/package-components.ts'],
  ['exportRetainedChain', 'starcraft2/modules/mod/codecs/mod/src/retained-chain-export.ts'],
  ['parseSc2Strings', 'starcraft2/modules/strings/shared/core/text-file.ts'],
  ['SC2_LOCALES', 'starcraft2/modules/strings/shared/core/constants.ts'],
  ['serializeStrings', 'starcraft2/modules/mod/codecs/mod/src/sc2-components-export.ts'],
  ['addTextLocaleToComponentList,componentListHasLocale', 'starcraft2/modules/mod/codecs/document-metadata/core/component-list.ts'],
  ['parseCatalogXmlElements', 'starcraft2/modules/data/shared/catalog-engine/xml/parser.ts'],
  ['insertCatalogEntityXml,patchCatalogField,readCatalogEntityDeclaration,removeCatalogEntityXml', 'starcraft2/modules/data/services/editing/catalog-field-patch.js'],
  ['parseDocumentInfo, writeDocumentInfo, documentInfoDependencies', 'starcraft2/modules/mod/codecs/document-metadata/core/document-info.ts'],
  ['parseDocumentHeader, replaceDocumentHeaderDependencies', 'starcraft2/modules/mod/codecs/document-metadata/core/document-header.ts'],
  ['openMpqArchiveLayer', 'mpq/src/mpq/layer-node.ts'],
]
await require('esbuild').build({
  stdin: { contents: imports.map(([names, file]) => 'export {' + names + '} from ' + JSON.stringify('./' + file)).join('\n'), resolveDir: repo },
  alias: {'@modkit/blizzard-mpq/layer-node': path.join(repo,'mpq/src/mpq/layer-node.ts')},
  external: ['@modkit/blizzard-starcraft2/mod/localization-documents'],
  outfile: bundle, bundle: true, platform: 'node', format: 'esm',
  banner: { js: "import {createRequire as __createRequire} from 'node:module';const require=__createRequire(import.meta.url);" },
})
const { Sc2DesktopContentSources, PACKAGE_COMPONENT_PATH, exportRetainedChain, parseSc2Strings, SC2_LOCALES,
  serializeStrings, addTextLocaleToComponentList, componentListHasLocale,
  parseCatalogXmlElements, insertCatalogEntityXml, patchCatalogField, readCatalogEntityDeclaration, removeCatalogEntityXml,
  openMpqArchiveLayer, parseDocumentHeader, replaceDocumentHeaderDependencies, parseDocumentInfo, writeDocumentInfo, documentInfoDependencies } = await import(pathToFileURL(bundle).href)
const mods = path.join(root, 'mods')
const assetsOnly = process.argv.includes('--assets')
assert(assetsOnly || !['--compact-scion','--with-scion'].some(option=>process.argv.includes(option)), 'Asset options require --assets')
const explicitBroodWar = process.argv.includes('--broodwar')
const cnc = process.argv.includes('--cnc')
const integratedPvp2 = process.argv.includes('--pvp2-integrated')
const pvp2 = integratedPvp2 || process.argv.includes('--pvp2')
const pvp = pvp2 || process.argv.includes('--pvp')
const resolved = process.argv.includes('--resolved')
const compactResolved = process.argv.includes('--compact-resolved')
assert(!compactResolved || resolved, '--compact-resolved requires --resolved')
const legacyTiberium = process.argv.includes('--tiberium')
assert(!(pvp && (assetsOnly || cnc || resolved || legacyTiberium)), '--pvp builds only the merged All Races and Brood War data')
const withTiberium = cnc || legacyTiberium
const withBroodWar = !assetsOnly && (explicitBroodWar || !legacyTiberium || cnc)
const tibExportPageBytes = 32 * 1024 * 1024
const tibName = 'tib-data.SC2Mod'
// PvP 2 computers are played by ViseAI, generated from its sources for every build.
const pvpAIName = pvp2 ? 'ViseAI.SC2Mod' : 'AllRaces2-AI.SC2Mod'
const sharedMods = integratedPvp2 ? ['RTSNaval.SC2Mod','RTSShared.SC2Mod','RTSPower.SC2Mod'] : []
const libraryMods = path.join(install,'Mods','crossover-library','mods')
const extraInputs = new Map([
  ...(!assetsOnly && !pvp ? [['Hyperwar-Versus-Vise-Data.SC2Mod', 'crossover-warcraft']] : []),
  ...(withTiberium ? [[tibName, 'crossover-tiberium']] : []),
  ...(cnc ? cncExtraInputs : []),
].map(([name, project]) => [name, path.join(install, 'Mods', project, 'mods')]))
if (pvp2) for (const name of generateViseMods(install, path.dirname(repo), work)) extraInputs.set(name, work)
else if (pvp) extraInputs.set(pvpAIName, path.join(install, 'Mods', 'all-races-pvp-2'))
for (const name of sharedMods) extraInputs.set(name,libraryMods)
// CROSSOVER_HYPERWAR_FOLDER=dist takes the renamed Hyperwar (crossover-warcraft/dist) instead of mods/.
if (extraInputs.has('Hyperwar-Versus-Vise-Data.SC2Mod') && process.env.CROSSOVER_HYPERWAR_FOLDER)
  extraInputs.set('Hyperwar-Versus-Vise-Data.SC2Mod', path.join(install, 'Mods', 'crossover-warcraft', process.env.CROSSOVER_HYPERWAR_FOLDER))
assert(!(assetsOnly && (explicitBroodWar || withTiberium || resolved)), 'Choose --assets or a data build')
const broodWar = path.join(install,'Mods','crossover-broodwar')
const assetMods = path.join(root,'assets')
const inputFolder = assetsOnly ? assetMods : mods
const names = (await readdir(inputFolder,{withFileTypes:true}))
  .filter(entry=>entry.isDirectory() && /\.SC2Mod$/i.test(entry.name) && (!pvp2 || entry.name !== 'AllRaces-Data.SC2Mod'))
  .map(entry=>entry.name).sort()
assert(names.length > 0, 'No input mods found')
const prepared = withBroodWar && (process.env.CROSSOVER_ALLRACES_PREPARED_SCEVO ?? path.join(install,'Mods','SCEvo-allraces-'+path.basename(work)))
if (prepared && !process.env.CROSSOVER_ALLRACES_PREPARED_SCEVO) {
  execFileSync(process.execPath,[path.join(broodWar,'tools','prepare-scevo-vanilla-overrides.mjs'),prepared],{stdio:'inherit'})
}
const broodWarFilter = prepared && JSON.parse(await readFile(path.join(prepared,'scevo-overrides.json'),'utf8'))
if (broodWarFilter) {
  assert.equal(path.resolve(broodWarFilter.mergeTarget),path.resolve(prepared,'scevo-multi.SC2Mod'))
  assert(broodWarFilter.changes.length > 0)
}
const sourceFolders = [...new Set([...(prepared ? [prepared] : []),...extraInputs.values(),mods,assetMods])]
const sources = new Sc2DesktopContentSources({
  installationDirectory: install, sources: sourceFolders.map(path=>({type:'mods',path})),
  ...(!assetsOnly ? {catalogMaxEntities: 250_000, catalogExportMaxPageBytes: tibExportPageBytes} : {}),
  cascOnline: false, cachedMods: [], indexCaches: {s2:{data:false}},
  cacheDirectory: path.join(work,'cache'), indexCacheDirectory: path.join(work,'index'),
})
let context
try {
  const evoNames = prepared ? ['scevo-core.SC2Mod','scevo-multi.SC2Mod'] : []
  const buildInputs = [...sharedMods,...evoNames,...names,...[...extraInputs.keys()].filter(name=>!sharedMods.includes(name))]
  const inputDirectory = name => path.join(evoNames.includes(name) ? prepared : (extraInputs.get(name) ?? mods), name)
  context = await sources.openModContext({schemaVersion:1,target:root,baseMods:buildInputs,locales:pvp2 ? SC2_LOCALES.map(({id})=>id) : ['enUS']})
  assert.deepEqual(context.unresolved, [])
  const selected = context.layers.filter(layer => layer.role === 'base' && buildInputs.includes(path.basename(layer.sourcePath)))
  assert.deepEqual(selected.map(layer=>path.basename(layer.sourcePath)).sort(),[...buildInputs].sort())
  for (const name of evoNames) {
    const layer = selected.find(layer=>path.basename(layer.sourcePath)===name)
    const stagedHeader = await readFile(path.join(prepared,name,'DocumentHeader'))
    assert(Buffer.from(await context.read(layer.id,'DocumentHeader',1024**2)).equals(stagedHeader))
  }
  console.log(resolved ? 'Resolving' : 'Merging', buildInputs.join(', '))
  const query = (request,signal) => context.query({kind:'catalog.page',...request,
    ...(!assetsOnly && request.question.kind==='sc2.mod.export' && request.question.action===undefined
      ? {maxOutputBytes: tibExportPageBytes} : {})},signal)
  const componentOverrides = [], replacedAI = []
  // The AI layer ships its own switcher and callbacks. Keep these files together.
  const combinedAI = prepared && !pvp && await composeBroodWarScionAI({work,prepared,mods})
  const {files: exportedFiles, ...report} = await exportRetainedChain(
    {query: async (request,signal) => {
      if ((!prepared && !withTiberium) || request.question.action!=='components') return query(request,signal)
      // Match the Evo builder's Galaxy load-order precedence for shared paths.
      const items = [], galaxy = new Map()
      const aiLayer = pvp && selected.find(layer => path.basename(layer.sourcePath) === pvpAIName)
      const componentLayers = aiLayer ? [...selected.filter(layer => layer !== aiLayer),aiLayer] : selected
      for (const layer of componentLayers) {
        const name = path.basename(layer.sourcePath)
        const folder = inputDirectory(name)
        for (const entry of await readdir(folder,{recursive:true,withFileTypes:true})) {
          if (!entry.isFile()) continue
          const file = path.join(entry.parentPath,entry.name)
          const relative = path.relative(folder,file).replaceAll('\\','/')
          if (!PACKAGE_COMPONENT_PATH.test(relative) || /^PreloadAssetDB\.txt$/i.test(relative)) continue
          // A race with its own melee entry points never reaches ViseAI. VoidMultiLib is a data library, not an AI.
          if (pvp2 && layer !== aiLayer && /^Base\.SC2Data\/TriggerLibs\/(?!VoidMultiLib(?:_h)?\.galaxy$).+\.galaxy$/i.test(relative)) {
            replacedAI.push(name + '/' + relative)
            continue
          }
          const bytes = await readFile(file)
          const item = {layerId:layer.id,path:relative,
            ...(/\.(version|dds|tga|png|m3|ogg|wav)$/i.test(relative) ? {bytes:[...bytes]} : {text:bytes.toString('utf8')})}
          if (!relative.toLowerCase().endsWith('.galaxy')) { items.push(item); continue }
          const key = relative.toLowerCase(), previous = galaxy.get(key)
          if (previous && previous.text!==item.text) componentOverrides.push({
            path:relative,replaced:previous.layerId,kept:item.layerId,
          })
          galaxy.set(key,item)
        }
      }
      for (const [key,text] of combinedAI || []) {
        assert(galaxy.has(key),key)
        galaxy.get(key).text = text
      }
      return {revision:request.question.expectedRevision,complete:true,reasons:[],items:[...items,...galaxy.values()]}
    }},
    selected.map(layer => layer.id), resolved ? 'full' : 'raw', undefined, resolved ? 'preserve' : 'error',
    undefined, cnc ? 512 * 1024 * 1024 : undefined,
    // Actor sound slots naming a missing sound (`##unitName##_Turning`) fill the Sound symbol table,
    // capped at 65535 names; past it declared sounds fail with "Unable to find symbol" (probe 24.11).
    resolved ? 'keep' : 'clear',
  )
  let merged = exportedFiles
  if (pvp2) {
    assert(exportedFiles.some(file=>/^Base\.SC2Data\/TriggerLibs\/Vise\/Vise\.galaxy$/i.test(file.path)),'ViseAI is missing from the merge')
    report.replacedAI = replacedAI
  }
  if (resolved) {
    // Preserve native actor inheritance in compact builds. Evo needs more authored catalogs.
    const authored = prepared ? ['Actor','Effect','Mover','Requirement','RequirementNode','Turret','Validator','Weapon'] : compactResolved ? ['Actor'] : []
    authored.push('Abil') // Hyperwar declares native SCharge defaults.
    const keep = new Set(authored.map(namespace=>'Base.SC2Data/GameData/'+namespace+'Data.xml'))
    const raw = await exportRetainedChain({query:(request,signal) =>
      request.question.action==='components'
        ? {revision:request.question.expectedRevision,complete:true,reasons:[],items:[]}
        : query(request,signal)
    },selected.map(layer=>layer.id),'raw')
    const replacements = raw.files.filter(file=>keep.has(file.path))
    assert.deepEqual(replacements.map(file=>file.path).sort(),[...keep].sort())
    merged = [...exportedFiles.filter(file=>!keep.has(file.path)),...replacements]
    report.authoredCatalogs = authored
    report.replacedMaterializationDiagnostics = report.diagnostics.filter(row=>authored.includes(row.namespace))
    report.diagnostics = report.diagnostics.filter(row=>!authored.includes(row.namespace))
    report.tokenFree = false
  }
  if (assetsOnly) {
    const exportGroup = async (layers, dependencies) => {
      const group = await exportRetainedChain({query},layers.map(layer=>layer.id),'raw')
      const info = merged.find(file=>file.path==='DocumentInfo')
      const header = merged.find(file=>file.path==='DocumentHeader')
      assert(info && header)
      assert.deepEqual(documentInfoDependencies(parseDocumentInfo(String(info.content))),dependencies)
      const finalDependencies = [...new Set([...dependencies.filter(value=>!/^file:Mods\/crossover-library\/(?:mods\/)?RTSShared\.SC2Mod$/i.test(value)).map(mechanicsDependency),sharedAssetDependency])]
      const document = parseDocumentInfo(String(info.content))
      const dependenciesNode = {name:'Dependencies',values:[],children:finalDependencies.map(value=>({name:'Value',values:[value],children:[]}))}
      const children = document.root.children.filter(node=>node.name!=='Dependencies')
      const packedInfo = writeDocumentInfo({...document,root:{...document.root,children:[...children,dependenciesNode]}})
      const packedHeader = replaceDocumentHeaderDependencies(Buffer.from(header.content),finalDependencies)
      assert.deepEqual(documentInfoDependencies(parseDocumentInfo(packedInfo)),finalDependencies)
      assert.deepEqual(parseDocumentHeader(packedHeader).dependencies,finalDependencies)
      return group.files.map(file=>file.path==='DocumentInfo' ? {...info,content:packedInfo} : file.path==='DocumentHeader' ? {...header,content:packedHeader} : file)
    }
    await buildAssets({root, repo, work, context, selected, merged, report, exportGroup, openMpqArchiveLayer})
  }
  else {
    const files = merged.map(file => ({path:file.path, bytes:Buffer.from(file.content)}))
    // SC2 silently rejects the whole map script, and melee starts empty, when a file that is followed
    // by another include ends with an include directive without a line break.
    const unterminated = files.filter(file=>/\.galaxy$/i.test(file.path) &&
      /(?:^|\n)[ \t]*include[ \t]+"[^"\r\n]*"[^\r\n]*$/.test(file.bytes.toString('utf8'))).map(file=>file.path)
    assert.deepEqual(unterminated,[],'Galaxy files end with an include without a line break')
    if (pvp2) {
      const expected = ['Esch','LuxoriaCoop']
      const removed = []
      const reassigned = []
      const catalogs = files.filter(file=>/^Base\.SC2Data\/GameData\/.+\.xml$/i.test(file.path))
      for (const file of catalogs) {
        let xml = file.bytes.toString('utf8')
        if (!/\b(?:Esch|LuxoriaCoop)\b/.test(xml)) continue
        const catalog = parseCatalogXmlElements(xml).find(element=>element.name==='Catalog')
        for (const entry of catalog?.children ?? []) {
          const id = entry.attributes.id
          if (entry.name === 'CRace' && expected.includes(id)) {
            const result = removeCatalogEntityXml(xml,'CRace',id)
            assert(result.changed, `${file.path}: ${id}: ${result.reason}`)
            xml = result.text
            removed.push(id)
          }
          // Keep the units and build recipes used by Synoid with a valid race reference.
          if (entry.name === 'CUnit' && entry.children.some(field=>field.name==='Race'&&field.attributes.value==='Esch')) {
            const result = patchCatalogField(xml,'CUnit',id,'Race','Synd')
            assert(result.changed, `${file.path}: ${id}: ${result.reason}`)
            xml = result.text
            reassigned.push(id)
          }
        }
        file.bytes = Buffer.from(xml)
      }
      assert.deepEqual(removed.sort(),expected,'Unexpected PvP2 race declarations')
      // Preserve the two disguise routes after the formerly Esch units share Synd's Race field.
      if (reassigned.length) {
        const esch = 'RTSChangelingTargetEsch'
        const servitor = 'DisguiseAsServitor'
        const comparison = 'CValidatorUnitCompareField'
        const combine = 'CValidatorCombine'
        const updated = []
        const entry = (type,id,body)=>`<${type} id="${id}">${body}</${type}>`
        const link = id=>`<CombineArray value="${id}"/>`
        for (const file of catalogs) {
          let xml = file.bytes.toString('utf8')
          if (!xml.includes(esch) && !xml.includes(servitor)) continue
          const insert = (type,id,body) => {
            const result = insertCatalogEntityXml(xml,type,id,entry(type,id,body))
            assert(result.changed, `${file.path}: ${id}: ${result.reason}`)
            xml = result.text
          }
          for (const id of [esch,servitor]) {
            if (!readCatalogEntityDeclaration(xml,comparison,id)) continue
            const result = removeCatalogEntityXml(xml,comparison,id)
            assert(result.changed, `${file.path}: ${id}: ${result.reason}`)
            xml = result.text
            if (id === esch) {
              const leaves = reassigned.map(unit=>{
                assert(/^[A-Za-z0-9_@]+$/.test(unit), `Unexpected unit ID ${unit}`)
                const leaf = esch + '_' + unit
                insert('CValidatorUnitType',leaf,`<Value value="${unit}"/>`)
                return link(leaf)
              })
              insert(combine,esch,'<Type value="Or"/>'+leaves.join(''))
            } else {
              insert(comparison,servitor+'Race','<Field value="Race"/><Value value="Synd"/>')
              insert(combine,servitor+'ExcludeEsch',link(esch)+'<Negate value="1"/>')
              insert(combine,servitor,'<Type value="And"/>'+link(servitor+'Race')+link(servitor+'ExcludeEsch'))
            }
            updated.push(id)
          }
          file.bytes = Buffer.from(xml)
        }
        assert.deepEqual(updated.sort(),[servitor,esch].sort(),'Unexpected Synoid disguise declarations')
      }
      report.raceExclusions = {removed,reassignedToSynoid:reassigned.sort()}
    }
    const categoryStrings = new Map()
    for (const layer of selected) {
      const name = path.basename(layer.sourcePath)
      const folder = inputDirectory(name)
      for (const locale of await readdir(folder, {withFileTypes:true})) {
        if (!locale.isDirectory() || !/^[a-z]{2}[A-Z]{2}\.SC2Data$/.test(locale.name)) continue
        const member = locale.name + '/LocalizedData/Editor/EditorCategoryStrings.txt'
        let input
        try { input = await readFile(path.join(folder, member), 'utf8') }
        catch (error) { if (error.code !== 'ENOENT') throw error; continue }
        const strings = categoryStrings.get(member) ?? new Map()
        for (const [key, value] of parseSc2Strings(input.replace(/^\uFEFF/, ''))) {
          strings.set(key, value)
        }
        categoryStrings.set(member, strings)
      }
    }
    for (const [member, strings] of categoryStrings) {
      const bytes = Buffer.from([...strings].map(([key, value]) => key + '=' + value + '\n').join(''))
      const existing = files.find(file => file.path.toLowerCase() === member.toLowerCase())
      if (existing) existing.bytes = bytes
      else files.push({path:member, bytes})
    }
    if (pvp2) {
      const byPath = new Map(files.map(file=>[file.path.toLowerCase(),file]))
      const english = files.filter(file=>/^enUS\.SC2Data\/LocalizedData\/.+\.txt$/i.test(file.path))
      assert(english.length, 'Missing English PvP2 string tables')
      const componentList = byPath.get('componentlist.sc2components')
      assert(componentList)
      let manifest = componentList.bytes.toString('utf8')
      report.textFallbacks = {}
      for (const {id: locale} of SC2_LOCALES) {
        if (locale === 'enUS') continue
        if (!componentListHasLocale(manifest,locale)) manifest = addTextLocaleToComponentList(manifest,locale)
        let fallbackCount = 0
        for (const file of english) {
          const member = locale + file.path.slice(4)
          const source = parseSc2Strings(file.bytes.toString('utf8'))
          const target = byPath.get(member.toLowerCase())
          const translated = target ? parseSc2Strings(target.bytes.toString('utf8')) : new Map()
          const missing = [...source].filter(([key])=>!translated.has(key))
          if (!missing.length) continue
          fallbackCount += missing.length
          const bytes = Buffer.from(serializeStrings(new Map([...translated,...missing])))
          if (target) target.bytes = bytes
          else files.push({path:member,bytes})
        }
        report.textFallbacks[locale] = fallbackCount
      }
      componentList.bytes = Buffer.from(manifest)
    }
    const dist = path.join(root, 'dist')
    const sourcesReport = pvp2 ? undefined : JSON.parse(await readFile(path.join(dist,'AllRaces-Assets.build.json'),'utf8'))
    const activeAssetPackages = pvp2 ? [] : sourcesReport.withScion ? assetPackages.filter(name=>name!==assetPackages[1]) : assetPackages
    if (sourcesReport) assert.deepEqual(sourcesReport.packages.map(entry=>entry.name),activeAssetPackages)
    const verifyAssetHeaders = async name => {
      const aggregate = await openMpqArchiveLayer(path.join(dist,name),{
        maxArchiveBytes:1024**3,maxEntryBytes:256*1024**2,maxEntries:32768,
      })
      try {
        const info = parseDocumentInfo(Buffer.from(await aggregate.read('DocumentInfo',1024**2)).toString('utf8'))
        const header = parseDocumentHeader(await aggregate.read('DocumentHeader',1024**2))
        assert.deepEqual(header.dependencies,documentInfoDependencies(info))
        if (integratedPvp2) assert(!header.dependencies.some(isLibraryDependency),name)
      } finally { await aggregate.close() }
    }

    for (const name of activeAssetPackages) await verifyAssetHeaders(name)
    const bundled = new Set(sourcesReport?.packages.flatMap(entry=>entry.sources.map(name=>name.toLowerCase())))
    // CNC: the chain's asset mods are packaged by build-cnc-assets.mjs; depend on those archives instead.
    const pvp2AssetPrefix = integratedPvp2 ? 'PvP2-Integrated-' : 'PvP2-'
    const manifest = pvp2 ? pvp2AssetPrefix+'Assets.build.json' : 'CNC-Assets.build.json'
    const cncAssets = cnc || pvp ? JSON.parse(await readFile(path.join(dist,manifest),'utf8')) : undefined
    const pvpAssetGroups = cncAssetGroups.filter(group=>group.pvp).map(({name})=>pvp2 ? name.replace(/^CNC-/,pvp2AssetPrefix) : name)
    const packedAssets = cncAssets?.packages.filter(({name}) => !pvp || pvpAssetGroups.some(group =>
      new RegExp(`^${group}(?:-\\d+)*\\.SC2Mod$`, 'i').test(name)))
    if (pvp) for (const group of pvpAssetGroups) {
      assert(packedAssets.some(({name}) => name.startsWith(group)), `Missing PvP asset package ${group}`)
    }
    if (pvp2) for (const {name,bytes} of packedAssets) {
      assert(bytes < 300_000_000 && (await stat(path.join(dist,name))).size === bytes, `Invalid size for ${name}`)
      await verifyAssetHeaders(name)
    }
    const cncReplaced = local => cncAssets !== undefined && (
      cncAssets.bundledSources.some(source => source.toLowerCase() === local.toLowerCase()) ||
      cncAssets.droppedSources.some(name => path.basename(local).toLowerCase() === name.toLowerCase() + '.sc2mod') ||
      /^mods\/crossover-allraces\/(assets\/[^/]+|dist\/(AllRaces|ThaBombs|Scion)-Assets\.SC2Mod)$/i.test(local) ||
      /^mods\/crossover-broodwar\/dist\/scevo-assets\.SC2Mod$/i.test(local))
    const dataLayers = new Map(selected.map(layer=>[path.basename(layer.sourcePath).toLowerCase(),layer.id]))
    const dependencies = new Set()
    function isLibraryDependency(dependency) {
      return /(?:^|,)file:Mods\/crossover-library\/(?:mods\/|dist\/)?(?:RTSNaval|RTSShared|RTSPower|ViseAIData)(?:-PvP2)?\.SC2Mod$/i.test(dependency.replaceAll('\\','/'))
    }
    // The export names a package of a mods folder source `Mods/<name>`: the game needs its real path.
    const realPaths = new Map()
    for (const folder of sourceFolders) for (const entry of await readdir(folder)) {
      if (/\.SC2Mod$/i.test(entry) && !realPaths.has(entry.toLowerCase()))
        realPaths.set(entry.toLowerCase(), path.relative(install,path.join(folder,entry)).replaceAll(path.sep,'/'))
    }
    async function retain(reference, chain = new Set()) {
      const named = reference.match(/(?:^|,)file:(.+)$/i)?.[1]?.replaceAll('\\','/')
      const local = realPaths.get(named?.match(/^Mods\/([^/]+)$/i)?.[1].toLowerCase()) ?? named
      if (integratedPvp2 && isLibraryDependency(reference)) return
      if (prepared && local && /(?:^|\/)scevo-(?:core|multi)\.sc2mod$/i.test(local)) return
      if (local && cncReplaced(local)) return
      const name = local?.toLowerCase().match(/^mods\/crossover-allraces\/mods\/([^/]+)$/)?.[1]
      const asset = local?.toLowerCase().match(/^mods\/crossover-allraces\/assets\/([^/]+)$/)?.[1]
      if (asset) {
        assert(bundled.has(asset),'Missing from shared asset build: '+asset)
        return
      }
      if (!name) { dependencies.add(local ? mechanicsDependency('file:'+local) : reference); return }
      assert(dataLayers.has(name) && !chain.has(name),'Invalid selected dependency '+name)
      const xml = await context.read(dataLayers.get(name),'DocumentInfo',1024**2)
      for (const child of documentInfoDependencies(parseDocumentInfo(Buffer.from(xml).toString('utf8')))) {
        await retain(child,new Set([...chain,name]))
      }
    }
    if (prepared && !cncAssets) dependencies.add('file:Mods/crossover-broodwar/dist/scevo-assets.SC2Mod')
    for (const dependency of report.dependencies) await retain(dependency)
    if (dependencies.has('file:Mods/VoidMulti.SC2Mod')) dependencies.delete('file:Mods/Void.SC2Mod')
    if ((pvp && !integratedPvp2) || sourcesReport?.sharedAssetDependency === sharedAssetDependency) {
      dependencies.delete('file:Mods/crossover-library/RTSShared.SC2Mod')
      dependencies.delete('file:Mods/crossover-library/mods/RTSShared.SC2Mod')
      dependencies.add(sharedAssetDependency)
    }
    for (const name of packedAssets?.map(entry=>entry.name) ?? activeAssetPackages) dependencies.add('file:Mods/crossover-allraces/dist/'+name)

    // The export names dependencies by file path only; the Editor shows such a stock mod (VoidMulti, War3…) as an
    // unnamed entry. Restore the full "bnet:Name/0.0/999,file:…" spelling the merged sources declare.
    const fullForm = new Map()
    for (const layer of selected) {
      let info
      try { info = parseDocumentInfo(Buffer.from(await context.read(layer.id,'DocumentInfo',1024**2)).toString('utf8')) } catch { continue }
      for (const value of documentInfoDependencies(info)) {
        const file = value.match(/^bnet:[^,]+,file:(.+)$/i)?.[1]
        if (file) fullForm.set(file.replaceAll('\\','/').toLowerCase(), value.replaceAll('\\','/'))
      }
    }
    report.dependencies = [...new Set([...dependencies].map(value => fullForm.get(value.match(/^file:(.+)$/i)?.[1]?.replaceAll('\\','/').toLowerCase()) ?? value))]
    const info = files.find(file => file.path === 'DocumentInfo')
    const header = files.find(file => file.path === 'DocumentHeader')
    assert(info && header)
    const document = parseDocumentInfo(info.bytes.toString('utf8'))
    const section = document.root.children.find(node=>node.name==='Dependencies')
    assert(section)
    info.bytes = Buffer.from(writeDocumentInfo({
      ...document,root:{...document.root,children:document.root.children.map(node=>node===section
        ? {...node,children:report.dependencies.map(value=>({name:'Value',values:[value],children:[]}))}
        : node)},
    }))
    header.bytes = Buffer.from(replaceDocumentHeaderDependencies(header.bytes,report.dependencies))
    assert.deepEqual(documentInfoDependencies(parseDocumentInfo(info.bytes.toString('utf8'))),report.dependencies)
    assert.deepEqual(parseDocumentHeader(header.bytes).dependencies,report.dependencies)
    const assetsPath = 'Base.SC2Data/GameData/Assets.txt'
    const assets = new Map()
    for (const layer of selected) {
      let input
      try { input = await readFile(path.join(inputDirectory(path.basename(layer.sourcePath)),assetsPath),'utf8') }
      catch(error) { if(error.code !== 'ENOENT') throw error; continue }
      for (const [key,value] of parseSc2Strings(input)) assets.set(key,value)
    }
    if (assets.size && !files.some(file => file.path.toLowerCase() === assetsPath.toLowerCase())) {
      files.push({path:assetsPath,bytes:Buffer.from([...assets].map(([key,value]) => key+'='+value+'\n').join(''))})
    }
    if (integratedPvp2) {
      // The shared packer supplies common-assets and its compatibility aliases.
      // Catalogs, scripts and strings are merged from their corresponding loose sources above.
      const libraryDist = process.env.CROSSOVER_ALLRACES_SHARED_DIST ?? path.join(libraryMods,'..','dist')
      const sharedAssets = new Map()
      for (const name of sharedMods) {
        const archive = await openMpqArchiveLayer(path.join(libraryDist,name),{
          maxArchiveBytes:512*1024**2,maxEntryBytes:128*1024**2,maxEntries:32768,
        })
        try {
          for (const {path:member,hidden} of archive.entries) {
            if (hidden || !/^(?:[^/]+\.SC2Assets|Assets)\//i.test(member)) continue
            sharedAssets.set(member.toLowerCase(),{path:member,bytes:await archive.read(member,128*1024**2)})
          }
        } finally { await archive.close() }
      }
      const alreadyPacked = new Set(files.map(file=>file.path.toLowerCase()))
      for (const [key,asset] of sharedAssets) if (!alreadyPacked.has(key)) files.push(asset)
      report.integratedShared = {mods:sharedMods,assets:sharedAssets.size}
    }
    assert(files.some(file => file.path === 'DocumentHeader'), 'Missing native DocumentHeader')
    const prefix = pvp ? 'AllRaces-PvP' : cnc ? 'AllRaces-CNC' : 'AllRaces' + (explicitBroodWar ? '-BroodWar' : '') + (legacyTiberium ? '-Tiberium' : '')
    const defaultStem = integratedPvp2 ? 'AllRaces-PvP2-Integrated-Data' : pvp2 ? 'AllRaces-PvP2-Data' : prefix + (compactResolved ? '-Resolved-Compact' : resolved ? '-Resolved' : '-Merged')
    const stem = process.env.CROSSOVER_ALLRACES_OUTPUT_STEM ?? defaultStem
    assert(/^[A-Za-z][A-Za-z0-9-]*$/.test(stem),'Invalid output stem')
    const name = stem + '.SC2Mod'
    const staged = path.join(root,'dist',name+'.'+path.basename(work)+'.tmp')
    await mkdir(path.dirname(staged), {recursive:true})
    const bytes = await packCompressedMpq({work,stage:staged,files,openMpqArchiveLayer})
    if (integratedPvp2) assert(bytes < 300_000_000,`Integrated PvP 2 Data exceeds 300 MB: ${bytes}`)
    await rename(staged,path.join(root,'dist',name))
    await writeFile(path.join(root,'dist',stem + '.build.json'),JSON.stringify({mods:buildInputs,files:files.length,bytes,compression:'zlib',...report,componentOverrides,combinedGalaxy:combinedAI ? [...combinedAI.keys()] : [],...(broodWarFilter ? {broodWarFilter:broodWarFilter.changes} : {})},null,2)+'\n')
    console.log('Verified '+files.length+' files in dist/'+name)
  }
} finally {
  try { await context?.dispose() } finally { await sources.dispose() }
}
