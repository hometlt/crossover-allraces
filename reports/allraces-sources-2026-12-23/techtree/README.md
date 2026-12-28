# Техдеревья All Races: граф данных и сверка с действующими Layout (23.12.2026)

Отдельный коммит инструментов. Пакеты и их Layout не менялись: у 8 из 9 пакетов дерево в справочном меню
уже есть, и без рендера (ModKit Layout Preview, SC2, CASC) правка шаблонов карточек была бы вслепую.
Здесь — граф по фактическим командам и сверка с этими Layout, чтобы владелец правил по списку.

## Как получено

```bash
python tools/techtree/extract.py --out reports/allraces-sources-2026-12-23/techtree
python tools/techtree/layout_audit.py --graphs reports/allraces-sources-2026-12-23/techtree \
  --out reports/allraces-sources-2026-12-23/techtree/layout-audit.json
```

`extract.py` — порт crossover-generals PR #1 на 9 пакетов и 12 рас (Eschata отдельно). Рёбра: Train
(`produces`), Build (`builds`), Morph (`morphs`), Research (`researches`), открытие по ветви `Use` требования
(`unlocks`, с группой AND/OR) и новое `spawns` — команда эффект-способности, ведущая к `CEffectCreateUnit`
(так UED ставит маяк, а маяк строит здания), и поведение `CBehaviorSpawn` (личинки Xayid). `CAbilWarpTrain`
считается выпуском (материализация армии Keiron в Цитадели). Достижимость — от стартовых юнитов расы по командам, кнопка
которых есть на `CardLayouts`.

## Сверка

| Раса | Layout | Категория | Карточек | Достижимых зданий | Нет карточки | Карточка недостижима | `NoProduction` у здания с Train | Шаблон с производством без Train | Расхождение `TechTreeProducedUnitArray` |
|---|---|---|---|---|---|---|---|---|---|
| Dragon | TechTreePanel_ARC_Dragon | CategoryFrame_Dragon | 16 | 16 | — | — | — | 2 | 7 |
| ZHBR | TechTreePanel_ZCR | CategoryFrame_ZHBR | 17 | 18 | ZHBRIonicCrystal@Moveable | — | — | 2 | 1 |
| Luxoria | TechTreePanel_ARC_Luxoria | CategoryFrame_Luxoria | 9 | 9 | — | — | — | 0 | 1 |
| Synd | Synoid_Techtree | CategoryFrame_Synd | 16 | 16 | GreaterProcessor | — | — | 9 | 6 |
| Esch | нет | нет | 0 | 1 | ActuationCenter | — | — | 0 | 1 |
| PrTD | TechTreePanel_ARC_PrTD | CategoryFrame_PrTD | 15 | 16 | TalDarimRiddlerPlasmaBomb | — | TalDarimAutomationFacility, TalDarimStararch | 7 | 4 |
| UED | TechTreePanel_ARC_UED | CategoryFrame_UED | 15 | 15 | — | — | — | 7 | 2 |
| UPLL | LotC_Techtree | CategoryFrame_UPLL | 12 | 12 | — | — | — | 7 | 4 |
| TerU | TechTreePanel_ARC_TerU | CategoryFrame_TerU | 17 | 26 | 9 форм и заготовок варпа | — | — | 4 | 4 |
| Gen | TechTreePanel_Scion | CategoryFrame_Gen_Void | 16 | 18 | InterdictorBurrowed, RepulsorBurrowed | — | — | 1 | 3 |
| Xayi | TechTreePanel_Scion | CategoryFrame_Xayi_Void | 15 | 15 | AcidNest, MassaliskHunkered, VolatileDischarge | — | — | 3 | 3 |
| Keir | TechTreePanel_Scion | CategoryFrame_Keir_Void | 16 | 18 | Aegis, ShellDome | — | — | 3 | 2 |

Подробные списки по каждой расе — в `layout-audit.json`. Как читать:

- «`NoProduction` у здания с Train» — дефект того же рода, что Vespene Refinery у Nod, в обратную сторону:
  здание выпускает юнитов, а карточка без слотов (Genesis Pit у Dragons, Штаб операции UED, Командный узел Umojan).
- «Шаблон с производством без Train» — здание только исследует или ничего не выпускает, а карточка со слотами;
  возможно, пустые ячейки. Требует рендера: часть таких зданий выпускает через эффект или Galaxy.
- «Нет карточки» у форм (`*Burrowed`, `*Lowered`, `ZHBRIonicCrystal@Moveable`, призраки варпа Umojan) —
  обычно так и задумано; решение владельца.
- Xayi: личинки `Grub`, `Wasp`, `Worm` порождают поведения `CBehaviorSpawn` Инкубатора биомассы, Птичьего
  гнезда и Логова ксайидов; армия — их мутации (`MutateXayidUnits` и др.). Keiron: армия из 17 юнитов —
  `KeironCitadelMaterialize` (`CAbilWarpTrain`) Цитадели.
- Таблица — после правок 28.12 (см. ниже). Eschata в сборку All Races не входит, дерева не получает.

## Правки 28.12

- Dragons: Genesis Pit (Lesser, Greater) — `TTSFT_Crimson`, Towering — `TTSFT_Wide_Crimson`; у всех трёх
  `TechTreeProducedUnitArray` по командам `GenesisPit*Train` (4, 4 и 5 юнитов).
- UED: Штаб операции — `TTSFT_Crimson`, массив `SCV, PlanetaryFortress, OrbitalCommand` заменён на
  `Salvager, BeaconUED`. Маяк ставится не через `Train2`, а через `WarpUEDBeacon` (эффект `CreatUnitBeacon`),
  поэтому аудит по-прежнему видит расхождение «Train только Salvager» — так и задумано.
- Umojan: Командный узел — `TTSFT_Crimson` (массив уже был: MCS, Frenrir, Battleship). Недостижимая карточка
  `UmojanScienceFacilityBase` заменена на `UmojanScienceFacilityRed` (её строит MCS, `UmojanBuild,Build9`;
  Green и Blue — её формы). Добавлены карточки `UmojanEnergyGenerator` (морф склада, нужна Академия),
  `UmojanEnergyBarricade` и `UmojanSentryGun` (строит инженерная башня). Без карточек остаются 9 форм:
  `UmojanScienceFacilityGreen/Blue`, `UmojanSupplyCacheLowered`, `UmojanSentryGunUnderground` и 5
  `UmojanWarpingSignature*` — заготовки варпа, которые порождают Казармы и другие здания.
- Luxoria: новый `UI/Layout/TechTreePanel_ARC_Luxoria.SC2Layout` (9 зданий, `CategoryFrame_Luxoria`),
  `DescIndex.SC2Layout`, компонент `uiui` и строка вкладки `UI/HelpMenuDialogTechTree_Control_Luxoria` на 13
  языках. Массивы `TechTreeProducedUnitArray` исправлены по командам Train: SerpentCore (добавлен:
  DesertMonkey, AcolyteLU), CatacombsLU (был список Храма → SandShark, Tombshell, DuneMaw, DuneSovereign),
  KeepLU (был Marine/Marauder/Reaper/Ghost → ShieldBearer, Skirmisher, Saber, Sorcerer). Осталось
  расхождение у `SobekRiverSanctumLU`: здание никто не строит, карточки нет, массив не трогал.
- Проверка `tools/validate/effective.py diff` до и после по четырём пакетам: меняется только
  `TechTreeProducedUnitArray` у названных зданий, у Umojan данные не меняются. Рендер не делал —
  нужен Layout Preview у вас.

## Рендер у себя

Штатный сценарий Layout Preview из навыка `create-sc2-faction-techtree`:

```powershell
$env:MODKIT_TEST_TIER = 'real'
$env:MODKIT_LAYOUT_CUSTOM = '1'
$env:MODKIT_LAYOUT_TARGET_SOURCE = 'local:installation'
$env:MODKIT_LAYOUT_TARGET = 'Mods/crossover-allraces/mods/<Пакет>.SC2Mod'
$env:MODKIT_LAYOUT_RACES = '<Race ID>'   # Dragon, ZHBR, Synd, PrTD, UED, UPLL, TerU, Gen, Xayi, Keir
$env:MODKIT_LAYOUT_CAPTURE_DIR = 'C:/Temp/crossover-allraces/techtree-render'
# для каждой локали: enUS, затем ruRU
```

Входы: голова ветки `claude/allraces-source-mods-ruaxm1`, цепочка слоёв пакета из главного README,
crossover-library `5e243c26` (для Dragons и UED ещё ViseAIData). На каждую расу и локаль сохрани PNG и
квитанцию (ревизия, цепочка, race ID, локаль, ID категории, viewport, команда, диагностика) в
`reports/allraces-sources-2026-12-23/techtree/render/` и проверь пункты таблицы выше.
