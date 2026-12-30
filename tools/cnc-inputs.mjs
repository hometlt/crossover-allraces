// Data mods the AllRaces-CNC build adds to the standard inputs, with their projects under Mods/.
// Shared by build-dist.mjs (data merge) and build-cnc-assets.mjs (asset archives of the same chain).
export const cncExtraInputs = [
  ['greygoo-data.SC2Mod', 'crossover-greygoo'],
  ['generals-data.SC2Mod', 'crossover-generals'],
  ['Emperor-Data.SC2Mod', 'crossover-emperor'],
  ['WarZone.SC2Mod', 'crossover-warzone'],
  ['WarZoneEnvironment.SC2Mod', 'crossover-warzone'],
  ['BattleAcesProduction.SC2Mod', 'crossover-battleaces'],
  ['halo-crossover-data.SC2Mod', 'crossover-halo'],
  ['stormgate-data.SC2Mod', 'crossover-stormgate'],
  ['wh-dow-data.SC2Mod', 'crossover-warhammer'],
  ['wh-data.SC2Mod', 'crossover-warhammer'],
  ['eaw-data.SC2Mod', 'crossover-starwars'],
  // HTXL factions, prefixed by crossover-htxl/tools/prefix-factions.mjs.
  ...['Common', 'CovertOps', 'Golden', 'HTXL', 'Ihanrii', 'Moebius', 'Purifier', 'Taldarim', 'Umoya', 'Webby']
    .map(name => ['HTXL-' + name + '.SC2Mod', 'crossover-htxl/generated']),
]

// Asset archives of the CNC build. Each lists the source asset mods (folder names, case-insensitive);
// `member` splits one source between archives. Files without a reference in the chain are left out.
export const cncAssetGroups = [
  { name: 'CNC-AllRaces-Assets', pvp: true, layers: ['Dragons-Assets', 'Hybrids-Assets', 'Scion-Assets', 'Synoid-Assets', 'UED-Assets', 'UPL-Assets'] },
  { name: 'CNC-ThaBombs-Assets', pvp: true, layers: ['Luxoria-Assets', 'TalDarim-Assets', 'Umojan-Assets'] },
  { name: 'CNC-BroodWar-TerranZerg-Assets', pvp: true, layers: ['scevo-assets-terran', 'scevo-assets-zerg'] },
  { name: 'CNC-BroodWar-Protoss-Assets', pvp: true, layers: ['scevo-assets-protoss', 'scevo-assets', 'scevo-assets-localized'] },
  { name: 'CNC-Tiberium-Assets', layers: ['tib-assets', 'tib-sounds'] },
  { name: 'CNC-RedAlert-Assets', layers: ['red-assets'] },
  { name: 'CNC-Music', layers: ['cnc-music'] },
  { name: 'CNC-GreyGoo-BetaGoo-Assets', layers: ['GreyGooAssets'], member: path => !/\/(humans|shroud)\//i.test(path) },
  { name: 'CNC-GreyGoo-HumansShroud-Assets', layers: ['GreyGooAssets'], member: path => /\/(humans|shroud)\//i.test(path) },
  { name: 'CNC-BattleAces-Assets', layers: ['battleaces-assets'] },
  { name: 'CNC-GeneralsEmperor-Assets', layers: ['generals-assets', 'Emperor-Assets'] },
  { name: 'CNC-WarZoneHyperwar-Assets', layers: ['WarZone-Assets', 'Hyperwar-Versus-Vise-Assets'] },
]

// common-assets ships whole inside crossover-library/dist/RTSShared.SC2Mod; the CNC build depends on it unchanged.
export const cncDroppedAssetLayers = []
export const cncSharedAssetLayers = ['common-assets']
