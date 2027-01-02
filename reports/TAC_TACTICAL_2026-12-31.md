# Тактический ИИ All Races: юниты со стоковыми обработчиками (31.12.2026)

Юниты ниже называли в `TacticalAIThink`/`TacticalAI` стоковые обработчики Blizzard (AIThinkGhost,
AIThinkBaneling, AIThinkMedivac, наборы Ghost, Baneling, SiegeTank, HighTemplar и др.), но нужных им
способностей (Snipe, EMP, VolatileBurst, MedivacSpeedBoost, PsiStorm...) у этих юнитов нет, поэтому
обработчики ничего не делали. Обработчики сняты, тактика задана данными (`CTacticalOrder`, стоковые
шаблоны валидаторов), без Galaxy. Решение пользователя: данные по умолчанию,
общие шаблоны Tac вместо копий обработчиков Blizzard.

Обработчики changeling-юнитов (AIThinkChangeling*) и зданий не тронуты:
они работают без способностей юнита (движение, загрузка, данные).

## Тактика данными

| Юнит | Мод | Было | Стало |
| --- | --- | --- | --- |
| Bloodletter | Synoid | AIThinkGhost, TacticalAI SpecterUnit | `TacBloodletter`: ALLRACE2SynoidUltrasonicPulse и BloodLetterPsionicPulse по лучшей точке (3+ и 2+ цели), невидимость SynoidBloodletterCloaking по шаблону стокового Banshee (вкл. при угрозе, выкл. без угрозы) |
| BomberBot | Synoid | AIThinkBaneling, TacticalAI Baneling | `TacBomberBot`: SynoidDetonate при 2+ наземных врагах в 1.5 |
| MidasIgniter | Synoid | AIThinkBaneling, TacticalAI Baneling | `TacMidasIgniter`: SynoidMidasDetonate при 3+ врагах (не здания) в 3 |
| SynoidCapitalShip | Synoid | AIThinkBattleCruiser, TacticalAI TeastCapitalShip | `TacSynoidCapitalShip`: FirePoolYamato по лучшей точке (2+ наземных) |
| UmpireCraft | Synoid | AIThinkRaven | `TacUmpireCraft`: ALLRACE2UmpireCraftRush в бою |
| MediTruck | Synoid | AIThinkCyclone, TacticalAI SiegeTank | `TacMediTruck`: включить MeditruckHeal, если HealSearch выключен |
| Lazarus | UED | AIThinkGhost, TacticalAI Ghost | `TacLazarus`: UEDTossGrenade (3+), OpticalFlare (3+) по лучшей точке |
| PoliticalAdvisor | UED | AIThinkGhost, TacticalAI Ghost | `TacPoliticalAdvisor`: OnwardComrades в бою, граната и вспышка как у Lazarus |
| SupportShuttle | UED | AIThinkMedivac | `TacSupportShuttle`: PsionicSuppressionField по лучшей точке (3+) |
| TalDarimDestroyer, TalDarimWarPrism (и Turret) | Tal'Darim | AIThinkVoidRay, AIThinkWarpPrism | `TacTalDarimDrainSupplicant`: TalDarimDrainSupplicant ниже 50 % здоровья, как Custodes |
| UmojanSpecOpsDropship | Umojan | AIThinkMedivac | `TacUmojanSpecOpsDropship`: UmojanDeepDiveSpec по шаблону невидимости стокового Banshee |

## Только снят пустой обработчик

Способности остаются на автокасте или ждут решения: TransportShuttle (UED), TalDarimWarmistress,
UmojanMoira, ZHBRNavigator, ZHBRWarbringer (также TacticalAI HighTemplar → пусто), Buoy,
SynoidBuoyCharging, SynoidBuoyCharged, IronFletcher, SynoidChargingIronFletcher,
SynoidChargedIronFletcher, WalkerBeacon, WalkerBeaconBurrowed, RailCannonWalker.

Что из этого списка получило тактику во втором проходе, а что осталось и почему, сказано ниже.

## Не проверено

Игра и Editor не запускались. Все id в новых записях проверены скриптом по данным модов и стоковым
данным Blizzard ([Talv/sc2-data](https://github.com/Talv/sc2-data)). Что игра выполняет `TacticalAI`
юнита без `TacticalAIThink`, следует из стоковых Marine/Stalker/Banshee и из Custodes/Riddler All Races.

Проверка на компьютере с игрой: ModKit validate и скрытый Editor для Synoid-, UED-, TalDarim-,
Umojan-, Hybrids-Data; затем бой компьютера (`--computer`) с этими юнитами против групп врагов:
пульсы/граната/вспышка по 3+ целям и не по одной, подрыв BomberBot/MidasIgniter у группы и не у
одиночного юнита, невидимость Bloodletter и SpecOpsDropship под угрозой и снятие без неё.

## Второй проход: все юниты All Races без тактики

Сделано: тактика данными (CTacticalOrder, CTacticalSet, CTargetFind) для **108** способностей на **100** юнитах. Файл `TacTacticalData.xml` в каждом затронутом мод-данных создан генератором `crossover-library/tools/tac/tacgen.py`; общие валидаторы `Tac*` лежат в `crossover-library/mods/TacAI.SC2Mod`. Игра, Editor и ModKit не запускались.

### Правила

| Правило | Способностей | Способности |
|---|---|---|
| Цель-враг: враг в радиусе способности с наибольшим запасом жизни, по фильтру способности, только когда юнит в бою | 29 | `AdaptiveInjection`, `ArkwyrmTerritorialDive`, `CourierOpticalDisruption`, `CruxLightningBolt`, `EmissaryOrb`, `HoloZergling`, `HornedMagusFireShield`, `InciterELORProtocol`, `JupiterAirstrike`, `MoleTurnTurret`, `Projection`, `Sharpshooter`, `SynoidCensorBrainWashLink`, `SynoidCossackMagMine`, `SynoidSawbladeThrow`, `TalDarimAscendantMindBlast`, `TalDarimAscendantPsiOrb`, `TorrentLunaMineMissile`, `TorrentLunaMines`, `UmojanMissileBarrage`, `UmojanMissileStrike`, `UmojanSendTimeBomber`, `UmojanTacNukeStrike`, `UmpireLockdown`, `XayithoanWatcher`, `ZHBRDestructionOrb`, `ZHBRDominatorDomination@ZHBRDomination`, `ZHBRRevealingSacrifice`, `ZHBRVoidPhantom` |
| Площадь: точка, где поиск курсора способности накрывает не меньше 2 врагов (радиус до 2.5) или 3 (больше); для союзной площади ещё и юнит в бою | 21 | `BlimpSearchlights`, `BurrowChargeRevD2`, `CruxConvergence`, `DuneSovereignCrownfireLU`, `GyreShackle`, `HandofPowerCrushingGravity`, `HandofPowerShroud`, `HornedMagusFrenzy`, `LaunchCloakCharge`, `LuxoriaDuneTempest`, `LuxoriaOasisManifestation`, `LuxoriaSolarDecree`, `ProtectiveCloud`, `TalDarimDeathStarVaporize`, `UmojanCommandoFlashGrenade`, `UmojanSendSpotter`, `UmojanTimeBomb`, `WardShellDome`, `ZHBRConfusion`, `ZHBRPsionicTornado`, `ZHBRVoidChasm` |
| Лечение и ремонт: самый повреждённый союзник ниже 75% жизни в радиусе способности | 1 | `SobekHealingWatersLU` |
| Усиление союзника: ближайший союзник, который в бою | 8 | `ApertureKeyhole`, `CloakingDrone`, `CoveringSpray`, `ProjectedGravityShield`, `SolarBenedictionLU`, `UmpireShield`, `WardRestitution`, `ZHBRVoidBarrier` |
| Мгновенная (баф, призыв, обзор): когда юнит в бою | 23 | `AbilitiDetection`, `AscendedHunterFission`, `BlindingBurst`, `BlitzerOverdrive`, `BlitzerSuperCharger`, `GyreAnnex`, `GyreInflux`, `HunterFission`, `IgnitionBlast`, `LuxoriaGrandConfluence`, `ReverbRB`, `SonicImage`, `SpitfireDeadeyeModule`, `TalDarimDrainSupplicant`, `TalDarimDrainSupplicantMonitor`, `UEDCitadelAbility`, `UEDStrikeFighterSpeed`, `UmbraStealthCompulsion`, `UmojanChargeEnemies`, `ZHBRAcceleration`, `ZHBRChimeraPounce`, `ZHBRConsumeDNA`, `ZHBRDisappearance` |
| Самолечение: жизнь ниже 50% | 1 | `HunterActivateRegenesis` |
| Переключатель: включить в бою, выключить, когда в 12 нет врагов | 14 | `BadgerPowershell`, `BraceLU`, `BuoySiege`, `HornedMagusInvigorate`, `JupiterAccelerator`, `MoleSubterraneanSensors`, `RadarCrimsonEyeUED`, `UmojanDeepDive`, `UnseenBeastExploration`, `ZHBRChimeraFade`, `ZHBRNemesisDisintegrator`, `ZHBRPlasmaticBlast`, `ZHBRPollinatorShadowMantle@ShadowMantle`, `ZHBRStriderActivateEvaporator` |
| Невидимость: включить, когда враг ближе 10, выключить, когда в 12 никого | 1 | `UmojanCloakingField` |
| Развёртывание: нет приказа двигаться и враг в радиусе оружия развёрнутой формы | 9 | `EchoDiscordMode`, `MendlingSacrificialMutation`, `MoleActivate`, `MoleBury`, `MoleBuryFull`, `MoleUnbury`, `ProcessorStaticMode`, `TalDarimWarPrismTurretMode`, `UmojanDeployFlak` |
| Свёртывание: в радиусе оружия плюс 4 нет врагов | 1 | `EchoFighterMode` |

### Изменения юнитов

- Остальным юнитам набор задан по их ID: поле TacticalAI по умолчанию `##id##`, сами юниты не правились.
- Явный набор `Tac<юнит>` (у юнита был свой TacticalAI): `ShieldBearerLU`, `Chopper`, `MediTruck`, `TalDarimLitany`, `TalDarimWarPrism`, `TalDarimWarPrismTurret`, `TalDarimVanguard`, `CitadelAAT`, `GarmrDownUED`, `Garmr`, `SupportShuttle`, `Strikefighter`, `UmojanCommando`, `UmojanBattleTankAA`, `UmojanMist`, `Blitzer`, `Mole`, `MoleRooted`, `MoleBurrowed`, `Jupiter`.
- Дополнены существующие наборы: `Tesla` + `TacLaunchCloakCharge`; `Courier` + `TacCourierOpticalDisruption`; `Processor` + `TacProcessorStaticMode`; `TacBloodletter` + `TacHoloZergling`; `UmojanAIBattlecat` + `TacUmojanChargeEnemies`; `UmojanAIShadowguard` + `TacUmojanTacNukeStrike`; `UmojanAIWhirlwind` + `TacUmojanMissileStrike`, `TacUmojanMissileBarrage`, `TacUmojanSendSpotter`.
- TacticalAIThink: `Xayithoan` → убран, `Arachnatidlu` → убран, `DrakkarAPC` → убран, `HonorguardCruiser` → убран.
- Убраны мёртвые ссылки на чужие тактики (их способностей у юнита нет): `ShieldBearerLU` (Zergling), `Chopper` (Banshee), `TalDarimLitany` (TalDarimLitany), `TalDarimVanguard` (Immortal), `CitadelAAT` (SiegeTank), `GarmrDownUED` (Roach), `Garmr` (Roach), `Strikefighter` (Banshee), `UmojanCommando` (Reaper), `UmojanMist` (UmojanAIMist), `Blitzer` (Blitzer), `Jupiter` (Jupiter).

### Осталось без тактики

- Выключатель, отмена или настройка (приоритет, посадка, слияние): нужно правило под юнит (26): `AbilityStrikeFighterAirMod`, `AbilityStrikeFighterGroundMod`, `BlitzerSuperChargerRemove`, `CatapultAttuneFireLU`, `CatapultAttuneWaterLU`, `DragonFissionDisabled`, `FuseFusion`, `FuseUnfuse`, `HandofPowerPortalExit`, `HarbingerExitJudgementMode`, `HunterDeactivateRegenesis`, `ProcessorStaticModeOff`, `SandstoneGiantToggleBombardmentLU`, `SandstoneGiantToggleMeleeLU`, `SynoidCenserWithdrawBrainwashLink`, `TalDarimSoulLeechPriorityHigh`, `TalDarimSoulLeechPriorityLow`, `TalDarimSoulLeechPriorityMedium`, `UmbraStealthCompulsionRemove`, `UmojanAskForMountPlasmabat`, `UmojanAskForMountPretorian`, `UmojanDismountPlasmabat`, `UmojanDismountPretorian`, `UmojanRecallSpotter`, `UmojanStayatRange`, `UmojanTrackingTarget`.
- Перемещение в точку (прыжок, телепорт, туннель): нужна своя логика выбора точки (15): `GrimGliderMortalitysEclipse`, `HandofPowerPortalEntrance`, `SandSharkDeepTunnelLU`, `ScrinProdigyBlink`, `ScrinProdigyTeleportUnits`, `SynoidBuoyWrapJump`, `UmojanCrowRecall`, `UmojanHyperjump`, `UmojanTyphonWarpAssault`, `UmojanWarpBattletank`, `ZHBRDeepTunnel`, `ZHBRPhaseShift`, `ZHBRSentinelLeap`, `ZHBRTimeWarp`, `ZHBRWormhole`.
- Стойка, огонь по команде или выбор оружия: решение игрока (13): `AnathemaWeaponSwap`, `Beholder`, `FixerHoldFire`, `GhostHoldFire`, `GhostWeaponsFree`, `NodHoldFire`, `NodWeaponsFree`, `PulsarHoldFire`, `SunforgedStoneGuardLU`, `TalDarimHavocVoidShardVanguard`, `UmojanAskForMountShadowguard`, `UmojanDismountShadowguard`, `UmojanSearchShadowguard`.
- Смена подвижных режимов: нужно правило под юнит (6): `AcolyteArmyExcludeLU`, `AscendedHunter`, `SynoidBuoyChargePower`, `SynoidIronFletcherChargePower`, `UmojanFrenrirNormalMode`, `UmojanFrenrirSiegeMode`.
- Режим с отдельной отменой: без правила юнит остался бы неподвижным (4): `HarbingerJudgementModeStart`, `ZHBREnergatorVoidTrance`, `ZHBRSpiritSiegeMode`, `ZHBRStationarity`.
- Превращение между землёй, воздухом и водой: нужно правило под юнит (2): `MeditateOffLU`, `MeditateOnLU`.
- Нет эффекта и фильтров цели: нечего оценивать (2): `Emanator`, `VolatileDischarge`.
- Оглушает сам корабль на 10 с: нужно правило под юнит (1): `AnathemaLightningStorm`.
- Слияние двух юнитов: нужно правило под юнит (1): `TalDarimCustodesMerge`.
- Служебные способности (строительство, транспорт, отмена, посадка и т. п.) не трогались: 58.
- С автокастом не трогались: 56.

### Где поведение было неясно: что выбрано

- Цель-враг берёт врага с наибольшим запасом жизни, как общие правила `Tac_Single`; для способностей, которые что-то ставят на землю (мины, ловушки, разведдроны), берётся ближайший враг.
- Площадь использует поиск курсора самой способности (`CursorEffect`), как стоковые Psi Storm и EMP. Без курсора способность считается целевой.
- Переключатели включаются, пока юнит в бою, и выключаются, когда в 12 нет врагов. Это касается щитов, броневых режимов, лучей и дополнительного оружия.
- Развёртывание и свёртывание идут парами по форме юнита: развернуться, когда враг в радиусе оружия развёрнутой формы и нет приказа двигаться; свернуться, когда в этом радиусе плюс 4 никого.
- Девять мод-данных All Races теперь зависят от `TacAI` (DocumentInfo и DocumentHeader) ради общих валидаторов. `tools/build-dist.mjs` оставит `TacAI` внешней зависимостью, как `tib-data`.
- Юниты-рабочие, служебные «заклинатели» сил командира в кооперативе (`*COOPCaster`) и способности, которые уже есть в правилах Galaxy (`TactCncAI`, `TactNodAI`), не трогались.

### Как проверить у себя

1. ModKit validate и Editor для `TacAI`, затем для мода с изменениями (зависимость от `crossover-library/mods/TacAI.SC2Mod` уже добавлена).
2. Повторный прогон генератора на ветке: `SC2DATA=<клон Talv/sc2-data> TACGEN_ROOT=<папка с crossover-*> python3 crossover-library/tools/tac/tacgen.py <repo> /tmp/tac` должен дать 0 новых способностей.
3. В игре: компьютер против компьютера или Battle Studio (`check-tactics`) на main и на ветке с одним сидом; смотреть, что способности из таблицы применяются, а переключатели не «мигают».

В старых `TacticalData.xml` Umojan и Scion есть ссылки на способности, которых нет в данных: `UmojanMistDecoy`, `UmojanPowertotheWeapon`, `RevenantBomb`. Это было и до этой ветки.

## Исправления после проверки в игре, 02.01.2027

- Удары по площади (23): `CTargetFindBestPoint` без предварительного поиска целей не срабатывает никогда. Теперь это набор `Sequential` из поиска (`…Search`) и точки (`…Best`, `DamageBase` 20), как `EMP` и `PsiStorm` у Blizzard.
- Способности на всю карту (`BurrowChargeRevD2`, `LuxoriaDuneTempest`, `LuxoriaOasisManifestation`, `LuxoriaSolarDecree`): точка не находится при дальности способности больше примерно 250. ИИ выбирает врага, вокруг которого есть нужное число целей (`…Cluster`); сама способность не менялась.
- Юниты без оружия (20 правил): `AICasterInCombat` для них всегда ложно, условие заменено на «враг рядом».
