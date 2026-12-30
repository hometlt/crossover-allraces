# All Races: пригодность исходников 13 фракций, шаблоны юнитов, техдеревья (23.12.2026)

База — опубликованный `7fe854aa7c3d15d11ae002db0ffc4632da1febff` (main). Источник — исходные пакеты
`mods/*.SC2Mod`, для Eschata — `mods/Synoid-Data.SC2Mod/Base.SC2Data/GameData/Eschata/`. Интеграция в
All Races PvP 2 сюда не входит. SC2, Editor, CASC и ModKit в этой среде недоступны: все проверки ниже
офлайн по авторскому XML, computed Data и игра — по рецепту в [COMPUTED-PROOF.md](COMPUTED-PROOF.md).

## Входы

| Что | Значение |
|---|---|
| crossover-allraces | `7fe854aa` → ветка `claude/allraces-source-mods-ruaxm1` |
| crossover-library | `5e243c262a2fda74c15a295a438f25aacb81831c` (RTSShared, RTSPower) |
| modkit-workspace (навыки) | `f6c3234536e634e154d5e7c93fa03542b9ef10b6` |
| ModKit, build SC2, CASC | недоступны онлайн (блокер computed Data и рендера) |
| Локали | 13 у каждого пакета; описания и проверки — enUS и ruRU |

`DocumentInfo` и `DocumentHeader` называют одни и те же зависимости у всех 10 пакетов (сверено по строкам
заголовка). Порядок слоёв ModContext каждого пакета:

| Пакет | Слои до пакета |
|---|---|
| Dragons-Data | Void → Dragons-Assets → RTSShared → **ViseAIData** |
| Hybrids-Data | Hybrids-Assets → Void → RTSShared |
| Luxoria-Data | Void → Luxoria-Assets → RTSShared |
| Synoid-Data | Synoid-Assets → Void → RTSShared |
| TalDarim-Data | Void → TalDarim-Assets → RTSShared |
| UED-Data | Void → UED-Assets → RTSShared → **ViseAIData** |
| UPL-Data | UPL-Assets → Void → RTSShared |
| Umojan-Data | Void → Umojan-Assets → RTSShared |
| scion-data | Scion-Assets → Void → RTSShared → RTSPower |

`ViseAIData.SC2Mod` нет в crossover-library `5e243c26`: для Dragons и UED ModContext не откроется без него
(тот же блокер, что у Tiberium). `AllRaces-Data.SC2Mod` зовёт `scion-Data.SC2Mod`, а папка называется
`scion-data.SC2Mod` — на Windows это работает, на регистрозависимой ФС нет.

## Пригодность исходников: 13 фракций

Скрипт: `python tools/validate/source_audit.py --out reports/allraces-sources-2026-12-23/suitability.json`.
Для каждой фракции он сверяет объявление расы, `StartingUnitArray`, команду выпуска рабочего у стартового
здания (команда в `AbilArray` и кнопка на `CardLayouts`), кнопку, требования, актёр, оружие и эффект рабочего,
строки enUS/ruRU и файлы вне каталогов, где встречается Race ID.

| Фракция · Race ID | Пакет | Выбор в лобби | Старт | Выпуск рабочего | Вывод |
|---|---|---|---|---|---|
| Dragons · `Dragon` | Dragons-Data | `Selectable=1` | Обитатель глубин + 12 тяжелоступов + 1 остроспин | `DenizenoftheDeepTrain,Train1`, 17 с, без требований | пригоден |
| Hybrids · `ZHBR` | Hybrids-Data | `Selectable=1` | Храм + 12 миньонов | `ZHBRTempleTrain,Train1` (кнопка `ZHBRTempleTrain@SummonMinion`) | пригоден |
| Luxoria · `Luxoria` | Luxoria-Data | `Selectable=1` | Змеиное ядро + 6 обезьян + 1 послушник | `TrainSerpentCore,Train1` | пригоден |
| Luxoria Co-op · `LuxoriaCoop` | Luxoria-Data | `Selectable=0` | как Luxoria, но 12 обезьян | та же команда | служебная раса, только аудит |
| Synoid · `Synd` | Synoid-Data | `Selectable=1` | Микосинаптический хор + 12 старателей | `CommDomTrain,Train1` | пригоден |
| Eschata · `Esch` | Synoid-Data (Eschata) | флаг не задан | Центр активации + 12 катализаторов | `ActuationTrain,Train1`, кнопка `Prospector` | неподтверждённая раса, только аудит |
| Tal'Darim · `PrTD` | TalDarim-Data | наследует `Prot` | Путеводная звезда + 12 саранчи | `TalDarimCynosureTrain,Train1` | пригоден |
| UED · `UED` | UED-Data | `Selectable=1` | Штаб операции + 12 сборщиков | `OperationHeadquartersTrain,Train1` | пригоден, блокер computed — ViseAIData |
| Umojan · `TerU` | Umojan-Data | наследует `Terr` | Командный узел + 12 MCS | `UmojanCommandCenterTrain,Train1` | пригоден, шаблона нет |
| UPL · `UPLL` | UPL-Data | `Selectable=1` | Штаб + 12 добывающих дронов | `UPLHeadquartersTrain,Train1`, 13 с | пригоден |
| Gen · `Gen` | scion-data | `Selectable=1` | Процессорное ядро + 12 ACR | `ProcessingCoreTrain,Train1` | пригоден, шаблона нет |
| Xayi · `Xayi` | scion-data | `Selectable=1` | Гнездо падальщиков + 12 падальщиков | `BirthScavenger,Train1` | пригоден, шаблона нет |
| Keir · `Keir` | scion-data | `Selectable=1` | Цитадель + 12 преобразователей | `KeironCitadelTrain,Train1` | пригоден, шаблона нет |

У всех 13 стартовое здание и рабочий объявлены в своём пакете, команда `Train1` есть в `AbilArray` здания и на
его карточке, требований у неё нет. Рабочий бьёт оружием с эффектом того же ID (`PlasmaCutter`, `PhaserArray`,
`ConverterDissolutionRay`, `ScavengerClaws`) или стоковым (`ParticleBeam` у миньона, `FusionCutter` у MCS и ACR;
их в пакете нет, проверка — в computed Data). Звуки рабочих — стоковые ссылки, `AssetArrayTemplate` в этих
цепочках нет.

### Что карточка просила проверить

- **Dragons.** Стартовое здание выпускает тяжелоступа командой `DenizenoftheDeepTrain,Train1` (эффект
  `DragonTrainApplyBehavior1` по окончании). Отдельная `DragonTrain` у здания — `CAbilEffectTarget` с кнопкой
  Attack, к выпуску не относится. Остроспин стоит третьим в `StartingUnitArray`.
- **Hybrids.** Старт — храм и 12 миньонов. Храм призывает только миньонов (`Train1`); вся армия — 17 юнитов —
  призывается из Разлома Пустоты. Миньон превращается в Духа (морф).
- **Luxoria.** Общий старт Melee — 6 обезьян и послушник (строитель, `BuildAcolyteLU`). Ядро выпускает обоих
  (`Train1`, `Train2`).
- **Luxoria Co-op.** Наследует `Luxoria` и меняет только `Selectable=0` и `StartingUnitArray index=1 Count=12`.
  В лобби её не выбрать. Код пакета слушает `GAME START LuxoriaCoop` (`Lib1.galaxy`), а раса игроку назначается
  вне этого репозитория: условие выбора режима здесь не найдено. В PvP 2 сборщик её удаляет.
- **Synoid.** Шаблон `ARSynoidDataSyndUnit` применён к 51 юниту с `Race=Synd`; юниты Eschata (`Race=Esch`)
  намеренно не тронуты, см. сборку ниже.
- **Eschata.** Отдельный каталог `GameData/Eschata/*` подключён в `GameData.xml`. `Selectable` не задан, Galaxy
  на `Esch` не подписан, в лобби раса не значится. Катализатор строит Центр активации (`EschataBuild,Build3`), а
  центр выпускает катализатор — но кнопкой `Prospector` (иконка синоидов). Для Wiki и рефакторинга не подходит
  до решения владельца.
- **Tal'Darim.** `PrTD` наследует `Prot`; `Selectable`, музыка и звуки берутся из Liberty (в computed Data).
  41 запись `CUnit` (37 прямых и 4 внука) теперь получают общие поля из `ARTalDarimDataPrTDUnit`.
- **UED.** Фактически доступные команды штаба на карточке: `Train1` (сборщик), `WarpUEDBeacon` (маяк, через
  эффект создания), `CalldownEnrichmentTower`, сбор, отмена. Команда `Train2` (маяк) объявлена, но на
  карточке её нет. Сборщик ничего не строит: здания ставит маяк (`BeaconBuild`).
- **Umojan.** `TerU` — тот же Race ID, что у пакета `Umoya.SC2Mod` в crossover-htxl (там старт
  `CommandCenterU` + 10 `SCVU`). Страницы различаются пакетом: здесь ключ `arc`, у HTXL — `htxl`.
- **UPL.** Штаб выпускает дрона за 13 с, кнопкой с требованием нет; очередь — штатная. Модель дрона
  `Assets\Units\UPL\miningdrone.m3` (наличие в UPL-Assets не проверялось без CASC/MPQ-чтения).
- **Gen / Xayi / Keir.** Команды выпуска прямые. У Xayi второй слот `BirthScavenger,Train2` — заряды
  `ScavengerSpawn` (5 зарядов), его на карточке нет; стартовое появление — 12 падальщиков из `RaceData`.
  Кнопки Scion пишут `HotkeySet="##HotkeySet##"` без значения токена (до правки так же).

## Рефакторинг Data

Скрипт `python tools/organize/unit_templates.py [--write]`; итог — `unit-templates.json`.

Правило: переносятся только поля, которые **каждый** член группы пишет одинаково, одной строкой, скаляр или
элемент массива с явным `index`. Новый шаблон ставится перед первым потребителем в том же файле, поэтому
объявлен раньше всех детей при любом порядке загрузки. В новые группы не входят стоковые переопределения
(без своего `Unit/Name`, например `Thor`, `Archon`), ID, объявленные дважды (`Salvager`, `UmojanMCS`), и юниты
Eschata. В существующие шаблоны поля добавляются, только если шаблон их ещё не задаёт.

| Пакет · коммит | Шаблон | Потребители | Перенесённые поля |
|---|---|---|---|
| Luxoria · `f396ec1` | новый `ARLuxoriaDataLuxoriaUnit` | 40 (включая `SerpentCore`, `DesertMonkey`) | `Race`, `Mob`, `FlagArray[UseLineOfSight]` |
| Synoid · `53a6ece` | новый `ARSynoidDataSyndUnit` | 51 (+1 внук; `MycoChoir`, `Prospector`) | `Race`, `FlagArray[UseLineOfSight]` |
| TalDarim · `495ad0b` | новый `ARTalDarimDataPrTDUnit` | 37 (+4 внука; `TalDarimCynosure`, `TalDarimLocust`) | `Race`, `ShieldRegenDelay`, `ShieldArmorName` |
| UED · `ad422db` | новый `ARUEDDataUEDUnit` | 37 (`OperationHeadquarters`; `Salvager` объявлен дважды и не входит) | `Race`, `Mob`, `FlagArray[PreventDestroy]`, `FlagArray[UseLineOfSight]`, `HotkeyCategory` |
| Dragons · `319c537` | существующие `DragonArmyAirArmored`, `DragonArmyGroundArmored`, `DragonArmyGroundLight` | 3, 4, 4 | `KillXP`, `Sight`, `ScoreMake`, `ScoreKill`, `EditorCategories` |
| Hybrids · `b0ad8fa` | существующие `DefaultSettingsZHBRGroundUnitExtendedCC`, `…AirUnitExtendedCC` | 14, 9 | `CostCategory`, `VisionHeight` |

Не тронуты: **Umojan** (у 50 юнитов общий только `Race`), **UPL** (общий у 14 зданий `EditorCategories`
шаблон `UPLBuildingBase` уже задаёт другим значением), **scion-data** (юниты уже на шаблонах
`CUnitGenetron` и др., общих полей у всех детей нет), Eschata, кнопки всех пакетов (их переписывает внешний
генератор `normalize-crossover-buttons` из modkit-extensions-blizzard через `tools/normalize-buttons.mjs`),
`AllRaces-Data` (общий слой переправ). Генераторов, пишущих `UnitData.xml`, в репозитории нет.

### Доказательство эквивалентности (офлайн)

`tools/validate/effective.py` — модель из crossover-generals PR #1 (слияние по родителям, `index`, токены,
`AssetArrayTemplate`). Одна правка модели (`094b192`): теги, повторённые без `index` (`BuiltOn` и подобные), —
массивы. Без неё модель схлопывала пять `BuiltOn` у газовых зданий в одно и показывала ложное изменение
у `PyramidLU`, `TalDarimFracturer`, `VespenePurificationPlant`.

| Пакет | Записей до → после | Конкретных изменений | Изменённые шаблоны | Добавлено |
|---|---|---|---|---|
| Dragons-Data | 1860 → 1860 | 0 | 3 (только новые поля шаблонов) | 0 |
| Hybrids-Data | 3089 → 3089 | 0 | 2 | 0 |
| Luxoria-Data | 1760 → 1761 | 0 | 0 | `ARLuxoriaDataLuxoriaUnit` |
| Synoid-Data | 1963 → 1964 | 0 | 0 | `ARSynoidDataSyndUnit` |
| TalDarim-Data | 1575 → 1576 | 0 | 0 | `ARTalDarimDataPrTDUnit` |
| UED-Data | 2416 → 2417 | 0 | 0 | `ARUEDDataUEDUnit` |
| UPL, Umojan, scion, AllRaces-Data | без изменений | 0 | 0 | 0 |

- Порядок родителей: новых проблем нет (Dragons 2 и Synoid 2 `Changeling*` до правки; UPL 647 — в основном
  стоковые `DU_*`, объявленные в `EffectData.xml` после `GameLotcData`; списки в `offline/order-*.txt`).
- Чувствительность (`offline/selftest.txt`): правка каждого затронутого шаблона доходит до всех потребителей —
  40/40, 52/52, 41/41, 37/37, 3+4+4 Dragons (и их предки), 14/14 и 9/9 Hybrids.
- Новые токены: нет. Звуки и `AssetArrayTemplate`: не менялись.
- Таблица `каталог/ID → поле → до → после`: конкретных изменений нет; изменения шаблонов — в
  `offline/fields-Dragons-Data.md` и `offline/fields-Hybrids-Data.md` (только добавленные строки).

Модель не грузит Core/Liberty, поэтому computed Data ModKit остаётся обязательным: рецепт в
[COMPUTED-PROOF.md](COMPUTED-PROOF.md).

## Совместимость со сборкой (`tools/build-dist.mjs`)

Сборка не запускалась (нужны ModKit и установка SC2 по `C:/MODDING`); сборочных отчётов `dist/*.build.json`
в репозитории нет. По коду сборщика:

- Все профили берут `mods/*.SC2Mod` в алфавитном порядке; PvP 2 исключает `AllRaces-Data.SC2Mod`.
- С 28.12 все профили данных убирают Eschata целиком: каждую запись из `Synoid-Data/GameData/Eschata/`
  (кроме общих переключателей `RTSChangelingCustomDisguise`/`RTSChangelingHasCustomDisguise`), `CRace LuxoriaCoop`
  и два варианта `RTSChangelingTargetEsch`. Отчёт сборки пишет `raceExclusions: {removed, eschataRecords,
  changelingCases}`. LuxoriaCoop остаётся в исходниках для мода Co-op.
- Новые ID шаблонов уникальны во всех crossover-репозиториях, коллизий при слиянии нет.
- `AllRaces-Data.SC2Mod` переопределяет `DesertMonkey` (член нового шаблона Luxoria) без `parent` — это
  слияние поверх записи, разрешённые значения не меняются.

## Техдеревья

23.12 — только инструменты. 28.12 достроены деревья Dragons, UED, Umojan и Luxoria, по коммиту на пакет.
Подробности — [techtree/README.md](techtree/README.md).

## Правки 28.12

| Коммит | Что |
|---|---|
| `1f09ace` | `effective.py`: `EFFECTIVE_ROOT_FIRST=1` (корневые каталоги до файлов `GameData.xml`), `tools/organize/split_synoid.py` |
| `a5813ec` | Synoid: 1774 записи из корневых каталогов перенесены байт в байт в `GameData/Synoid/` — `RaceData.xml`, `Templates.xml`, `Support/<каталог>.xml`, `Buildings/<здание>.xml`, `Units/<юнит>.xml` (75 файлов). В Synoid перенесены и общие с Eschata записи: `PowerSupply`, `FireTankDamage`, `FireTankSet`, `VarangianB*`, `VarangianU` |
| `7dabe45` | Переключатель Changeling: варианты Eschata перенесены в `GameData/Eschata/Support/RTSChangeling.xml` |
| `8e5b695` | `PowerSupply`: `Race` Esch → Synd (единственное намеренное изменение поля) |
| `46cbe05` | `build-dist.mjs`: Eschata и LuxoriaCoop исключены из всех сборок данных |
| `047a1fb` | Synoid: шаблон `ARSynoidDataSyndBuilding` для 21 здания |
| `3b0c708`, `b22e3ed`, `0a3ee7c`, `a8bb0a9` | техдеревья Dragons, UED, Umojan, Luxoria |

Проверки разноса Synoid: `effective.py diff` — 0 изменений при обоих порядках загрузки, проблем порядка родителей
2 → 0, мультимножество байтов 1774 тел записей совпадает, 14 комментариев на месте. Ссылок из Synoid и других
пакетов на ID Eschata после разноса нет.

Где объявлено то, о чём спрашивали:

- **`Train2` маяка UED**: `UED-Data/GameData/AbilData.xml`, `CAbilTrain OperationHeadquartersTrain`,
  `InfoArray index="Train2"` (строки 915–918: Time 7, кнопка `BuildBeacon`, юнит `BeaconUED`). На карточке штаба
  (`UnitData.xml`, `OperationHeadquarters`) этой команды нет; маяк ставит кнопка `WarpUEDBeacon,Execute` с той же
  иконкой `BuildBeacon` — `CAbilEffectTarget WarpUEDBeacon` (`AbilData.xml:1284`, эффект `CreatUnitBeacon`, радиус 10
  от штаба, 50 минералов, 3 заряда). `Train2` — неиспользуемый дубль.
- **`Salvager`**: полная запись `UED-Data/GameData/UnitData.xml:2548`; пустое `<CUnit id="Salvager"/>` —
  `GameData/FactionData/UED.xml:3`, подключено строкой 7 `GameData.xml`, коммит `027c2a0`. Ничего не меняет.
- **`UmojanMCS`**: полная запись `Umojan-Data/GameData/UnitData.xml:2838` (уже с `Attributes Hover=1`);
  `GameData/FactionData/Umojan.xml:2` повторяет только `Attributes index="Hover" value="1"`, подключено строкой 7
  `GameData.xml`, коммит `027c2a0`. Ничего не меняет.

## Блокеры

- **computed Data**: ModKit/SC2/CASC недоступны; для Dragons и UED дополнительно нет ViseAIData в library
  `5e243c26`. Рецепт и ожидания — COMPUTED-PROOF.md.
- **Editor**: `Selectable` у `PrTD`/`TerU` (из Liberty) и у `Esch` (не задан); стоковые `ParticleBeam`,
  `FusionCutter`; открытие новых шаблонов без предупреждений.
- **Игровой прогон**: старт каждой из 11 рас в Melee, выпуск рабочего первой командой; по обзору 22.12 выпуск PvP 2
  блокировал пустой старт в Melee из-за AI-скриптов, прогоны CI отменялись; здесь это не перепроверялось.
- **Wiki**: превью техдеревьев и портреты не отрендерены; страницы показывают «превью готовится».
- **Решения владельца**: убрать ли `Train2` маяка UED и два пустых переопределения `Salvager`/`UmojanMCS`
  (`FactionData/*.xml`); оба сейчас ничего не меняют.
