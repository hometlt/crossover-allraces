# Тактический ИИ All Races: юниты со стоковыми обработчиками (31.12.2026)

Юниты ниже называли в `TacticalAIThink`/`TacticalAI` стоковые обработчики Blizzard (AIThinkGhost,
AIThinkBaneling, AIThinkMedivac, наборы Ghost, Baneling, SiegeTank, HighTemplar и др.), но нужных им
способностей (Snipe, EMP, VolatileBurst, MedivacSpeedBoost, PsiStorm...) у этих юнитов нет, поэтому
обработчики ничего не делали. Обработчики сняты, тактика задана данными (`CTacticalOrder`, стоковые
шаблоны валидаторов), без Galaxy и без новых зависимостей. Решение пользователя: данные по умолчанию,
общие шаблоны XTac вместо копий обработчиков Blizzard.

Обработчики changeling-юнитов (AIThinkChangeling*) и зданий не тронуты:
они работают без способностей юнита (движение, загрузка, данные).

## Тактика данными

| Юнит | Мод | Было | Стало |
| --- | --- | --- | --- |
| Bloodletter | Synoid | AIThinkGhost, TacticalAI SpecterUnit | `XTacBloodletter`: ALLRACE2SynoidUltrasonicPulse и BloodLetterPsionicPulse по лучшей точке (3+ и 2+ цели), невидимость SynoidBloodletterCloaking по шаблону стокового Banshee (вкл. при угрозе, выкл. без угрозы) |
| BomberBot | Synoid | AIThinkBaneling, TacticalAI Baneling | `XTacBomberBot`: SynoidDetonate при 2+ наземных врагах в 1.5 |
| MidasIgniter | Synoid | AIThinkBaneling, TacticalAI Baneling | `XTacMidasIgniter`: SynoidMidasDetonate при 3+ врагах (не здания) в 3 |
| SynoidCapitalShip | Synoid | AIThinkBattleCruiser, TacticalAI TeastCapitalShip | `XTacSynoidCapitalShip`: FirePoolYamato по лучшей точке (2+ наземных) |
| UmpireCraft | Synoid | AIThinkRaven | `XTacUmpireCraft`: ALLRACE2UmpireCraftRush в бою |
| MediTruck | Synoid | AIThinkCyclone, TacticalAI SiegeTank | `XTacMediTruck`: включить MeditruckHeal, если HealSearch выключен |
| Lazarus | UED | AIThinkGhost, TacticalAI Ghost | `XTacLazarus`: UEDTossGrenade (3+), OpticalFlare (3+) по лучшей точке |
| PoliticalAdvisor | UED | AIThinkGhost, TacticalAI Ghost | `XTacPoliticalAdvisor`: OnwardComrades в бою, граната и вспышка как у Lazarus |
| SupportShuttle | UED | AIThinkMedivac | `XTacSupportShuttle`: PsionicSuppressionField по лучшей точке (3+) |
| TalDarimDestroyer, TalDarimWarPrism (и Turret) | Tal'Darim | AIThinkVoidRay, AIThinkWarpPrism | `XTacTalDarimDrainSupplicant`: TalDarimDrainSupplicant ниже 50 % здоровья, как Custodes |
| UmojanSpecOpsDropship | Umojan | AIThinkMedivac | `XTacUmojanSpecOpsDropship`: UmojanDeepDiveSpec по шаблону невидимости стокового Banshee |

## Только снят пустой обработчик

Способности остаются на автокасте или ждут решения: TransportShuttle (UED), TalDarimWarmistress,
UmojanMoira, ZHBRNavigator, ZHBRWarbringer (также TacticalAI HighTemplar → пусто), Buoy,
SynoidBuoyCharging, SynoidBuoyCharged, IronFletcher, SynoidChargingIronFletcher,
SynoidChargedIronFletcher, WalkerBeacon, WalkerBeaconBurrowed, RailCannonWalker.

Без тактики пока: HoloZergling (приманки), SynoidBuoyWrapJump, BuoySiege, SynoidBuoyChargePower,
SynoidIronFletcherChargePower, AnathemaWeaponSwap и AnathemaLightningStorm (оглушает сам корабль
на 10 с), NukePackArmCharge, SynoidCensorBrainWashLink, WalkerBeaconBurrow/Unburrow,
TalDarimWarPrismTurretMode, ProjectedGravityShield, CloakingDrone, ZHBRStationarity. Им нужен порог
на Galaxy (XTacAI) или описание задуманного поведения.

## Не проверено

Игра и Editor не запускались. Все id в новых записях проверены скриптом по данным модов и стоковым
данным Blizzard ([Talv/sc2-data](https://github.com/Talv/sc2-data)). Что игра выполняет `TacticalAI`
юнита без `TacticalAIThink`, следует из стоковых Marine/Stalker/Banshee и из Custodes/Riddler All Races.

Проверка на компьютере с игрой: ModKit validate и скрытый Editor для Synoid-, UED-, TalDarim-,
Umojan-, Hybrids-Data; затем бой компьютера (`--computer`) с этими юнитами против групп врагов:
пульсы/граната/вспышка по 3+ целям и не по одной, подрыв BomberBot/MidasIgniter у группы и не у
одиночного юнита, невидимость Bloodletter и SpecOpsDropship под угрозой и снятие без неё.
