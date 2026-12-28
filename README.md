# crossover-allraces

Исходники All Races для StarCraft II.

- `mods/` — 9 модов данных, включая scion-data.
- `assets/` — 9 пакетов ресурсов, включая Scion-Assets. Исходные зависимости Battle.net сохранены, локальные пути ведут в этот каталог.
- `maps/` — место для карт проекта. В перенесённых исходниках карт не было.
- `dist/` — собранный мод и отчёт сборки.

## Сборка

Из корня проекта запустите:

```powershell
node --max-old-space-size=12288 tools/build-dist.mjs
node --max-old-space-size=12288 tools/build-dist.mjs --assets
```

Скрипт через Modkit объединяет авторские данные всех `mods/*.SC2Mod` в алфавитном порядке, пакует их в `dist/AllRaces-Merged.SC2Mod` и сверяет байты каждого файла при повторном открытии MPQ. Сборка данных подключает dist/AllRaces-Assets.SC2Mod и сохраняет внешние зависимости от VoidMulti и RTSShared. Сначала соберите архив ресурсов. Список входов и диагностика записываются в `dist/AllRaces.build.json`.

Нужны Node.js, локальный StarCraft II и рабочая копия Modkit Blizzard с установленными зависимостями. По умолчанию используется `C:/MODDING/modkit-extensions-blizzard`; путь можно задать через `MODKIT_BLIZZARD_ROOT`. Временные файлы можно направить на другой диск через `CROSSOVER_ALLRACES_WORK` (существующая папка).



Режим --assets собирает три сжатых MPQ в dist. Scion-Assets.SC2Mod и ThaBombs-Assets.SC2Mod содержат ресурсы своих фракций, AllRaces-Assets.SC2Mod — остальных семи пакетов. Отчёт AllRaces-Assets.build.json перечисляет источники, размеры и перекрытия путей. Сборки данных подключают все три архива. Для упаковки используется mpqcli из VovanSC2GameToolkit с zlib. Путь к mpqcli можно задать через CROSSOVER_ALLRACES_MPQCLI.

Перед сборкой ассетов обновите общий архив командой `node ../crossover-library/tools/build-rts-shared-dist.mjs` из корня AllRaces.
Архив `crossover-library/dist/RTSShared.SC2Mod` содержит ресурсы из исходных RTSShared и common-assets. Три архива AllRaces подключают его как зависимость.
Сборка исключает файлы с совпадающими путями и SHA-256, а также явно зарегистрированные исходники исправленных M3. Одноимённые ресурсы с другими байтами остаются в пакетах фракций и перечисляются в `sharedOverrides`.

Если на диске игры мало места, задайте CROSSOVER_ALLRACES_ASSETS_DIST абсолютным путём к выходной папке на другом диске.

## Сборка с Brood War

```powershell
node --max-old-space-size=12288 tools/build-dist.mjs --broodwar
```

Скрипт создаёт `dist/AllRaces-BroodWar-Merged.SC2Mod` и отдельный отчёт. Он применяет штатный фильтр VoidMulti к рабочим копиям исходных `scevo-core` и `scevo-multi`, объединяет их данные с All Races через Modkit и использует те же объединённые скрипты ИИ, что и Resolved. Ассеты Brood War подключаются отдельным пакетом.

## PvP с All Races AI

```powershell
node --max-old-space-size=12288 tools/build-dist.mjs --pvp
```

`dist/AllRaces-PvP-Merged.SC2Mod` объединяет моды из `mods/` (включая Luxoria), подготовленные `scevo-core` и `scevo-multi`, и `all-races-pvp-2/AllRaces2-AI.SC2Mod`. При совпадении путей Galaxy используются файлы All Races AI, чтобы сохранить его переключатель рас и обработчики.

Сборка использует `CNC-Assets.build.json` и четыре готовых пакета AllRaces, ThaBombs и Brood War. Общие данные ченджолингов подключаются из `crossover-library/dist/RTSShared.SC2Mod`.

Для All Races PvP 2 используйте отдельный профиль:

[Сборка PvP 2 с нуля и настройка GitHub Actions / ModKit Publisher](docs/BUILD_PVP2.md).

```powershell
node --max-old-space-size=12288 tools/build-cnc-assets.mjs --pvp2-integrated
node --max-old-space-size=12288 tools/build-dist.mjs --pvp2-integrated
```

Этот профиль объединяет каталоги, триггеры, строки и ресурсы RTSNaval,
RTSShared и RTSPower в промежуточном Data-моде. Для сборки ресурсов подготавливаются
архивы штатным `crossover-library/tools/build-rts-shared-dist.mjs`. Их
каталог можно задать через `CROSSOVER_ALLRACES_SHARED_DIST`.
Релизный профиль расширения переносит содержимое Data в расширение и
выпускает общие ресурсы отдельно в `RTSShared-PvP2-Assets.SC2Mod`.
Четыре пакета `PvP2-Integrated-*` подключаются к расширению.

Профиль использует девять модов фракций (включая Luxoria), подготовленные
`scevo-core` и `scevo-multi` и ViseAI. ViseAI и схема его профилей ViseAIData
генерируются из `crossover-library/tools/ai` при каждой сборке. Компьютером
нештатных рас управляет ViseAI, Terran, Zerg и Protoss играет штатный ИИ.
Общий слой переправ
`AllRaces-Data.SC2Mod` зависит от Tiberium и относится к сборке кроссоверов.
Все сборки All Races (`tools/build-dist.mjs`, любой профиль данных) не включают
Eschata (`Esch`) и `LuxoriaCoop`: сборщик удаляет из объединённых каталогов каждую
запись из `Synoid-Data.SC2Mod/Base.SC2Data/GameData/Eschata/` и расу `LuxoriaCoop`
и пишет итог в `raceExclusions` отчёта. `LuxoriaCoop` поставляется только в Co-op мод.
Обычная `Luxoria` и `Synd` доступны в меню фракций.

Исходники Synoid лежат по файлам в `mods/Synoid-Data.SC2Mod/Base.SC2Data/GameData/Synoid/`:
`RaceData.xml`, `Templates.xml`, общие записи в `Support/`, по файлу на юнит в `Units/`
и `Buildings/` (раскладка — `tools/organize/split_synoid.py`). Исходники Eschata
остаются в `GameData/Eschata/` и подключены в `GameData.xml` после Synoid; Synoid
не ссылается на их записи. `PowerSupply` перенесён в Synoid (`Buildings/PowerSupply.xml`,
раса `Synd`), `BallistaTurret` остаётся у Eschata.
Пакеты `PvP2-*.SC2Mod` сохраняют доступные исходные локали медиа. Brood War
разделён на Terran/Zerg и Protoss с общими и локализованными ресурсами.
Сборщик дробит пакет, если его размер достигнет 300 000 000 байт.
`AllRaces-PvP2-Integrated-Data.SC2Mod` использует все 13 локалей текста и записывает
в `.build.json` число английских строк, добавленных при отсутствии перевода.
Расширение Custom Games собирается в
[`crossover-library`](../crossover-library/tools/extension/README.md).

Для работы на текущей установке задайте `MODKIT_BLIZZARD_ROOT`,
`CROSSOVER_ALLRACES_MPQCLI` и существующий `CROSSOVER_ALLRACES_WORK`
под `C:/Temp/crossover-allraces/pvp2-release`. Один подготовленный комплект
SCEvo можно передать обоим вызовам через `CROSSOVER_ALLRACES_PREPARED_SCEVO`.

## Resolved с Brood War

```powershell
node --max-old-space-size=12288 tools/build-dist.mjs --broodwar --resolved
```

Сборщик запускает штатную фильтрацию crossover-broodwar на рабочих копиях исходных scevo-core и scevo-multi. Modkit объединяет эти копии с All Races и материализует данные в dist/AllRaces-BroodWar-Resolved.SC2Mod. Сборщик объединяет общие скрипты ИИ Scion и Brood War из закреплённых версий исходников. Каталоги Actor, Effect, Mover, Requirement, RequirementNode, Turret, Validator и Weapon сохраняют исходные объявления, чтобы редактор мог загрузить шаблоны Brood War и массивы. Перекрытия Galaxy, исходные диагностики и оставшиеся диагностики перечисляются в AllRaces-BroodWar-Resolved.build.json. Если основной архив занят редактором, задайте CROSSOVER_ALLRACES_OUTPUT_STEM для сборки под другим именем в dist.

При сборке --assets текстуры DDS, на которые ссылаются M3 в каталогах Units, ограничиваются по короткой стороне до 1024. Из DDS с подходящим уровнем сохраняется исходная цепочка mip начиная с этого уровня. Значки, wireframe и портреты исключены из автоматического отбора по пути. Явный список DDS в tools/limit-unit-textures.mjs применяется независимо от этого фильтра. Отчёт unitTextures перечисляет обработанные файлы, неподдержанные форматы и модели, которые не удалось прочитать.

Чтобы собрать Scion внутри основного архива без перекодирования звука, запустите `node --max-old-space-size=12288 tools/build-dist.mjs --assets --with-scion`. Эта команда создаёт общий `AllRaces-Assets.SC2Mod` и отдельный `ThaBombs-Assets.SC2Mod`. Сборка данных считывает актуальный набор пакетов из отчёта ассетов.

Экспериментальная сборка All Races + Scion создаётся командой:

```powershell
node --max-old-space-size=12288 tools/build-dist.mjs --assets --compact-scion
```

Результат сохраняется в dist/AllRaces-Scion-Assets.SC2Mod. Вариант с тремя основными архивами продолжает собираться через --assets. Для экспериментальной сборки нужен ffmpeg с libvorbis, путь можно задать через CROSSOVER_ALLRACES_FFMPEG. Сборщик использует Vorbis q4 только для файлов, которые уменьшаются минимум на 20%. Подробности записываются в AllRaces-Scion-Assets.build.json.

Asset grouping (2026-11-23). ThaBombs-Assets.SC2Mod combines Luxoria, TalDarim and Umojan. The --with-scion build combines Scion with the remaining factions in AllRaces-Assets.SC2Mod. Source exclusions are configured in .buildignore.

Вариант с исходным модом данных Tiberium из crossover-tiberium/mods/tib-data.SC2Mod:

    node --max-old-space-size=12288 tools/build-dist.mjs --tiberium
    node --max-old-space-size=12288 tools/build-dist.mjs --tiberium --resolved

Выходные файлы: dist/AllRaces-Tiberium-Merged.SC2Mod и dist/AllRaces-Tiberium-Resolved.SC2Mod.
Модели, звуки и музыка Tiberium остаются зависимостями исходных пакетов ассетов.

Для компактной сборки данных:

    node --max-old-space-size=12288 tools/build-dist.mjs --resolved --compact-resolved

AllRaces-Resolved-Compact.SC2Mod сохраняет исходное наследование акторов, а остальные каталоги материализует. Диагностики акторов, сохранённых в исходном виде, перечислены отдельно в replacedMaterializationDiagnostics.

Стандартные AllRaces-Merged и AllRaces-Resolved теперь включают scevo-core и scevo-multi после штатной фильтрации изменений оригинального баланса. Флаг --broodwar сохраняет прежнее имя AllRaces-BroodWar.

Сборка AllRaces-CNC добавляет к стандартной tib-data, greygoo-data, generals-data и Emperor-Data. Пакеты ассетов подключаются как зависимости.

    node --max-old-space-size=12288 tools/build-dist.mjs --cnc
    node --max-old-space-size=12288 tools/build-dist.mjs --cnc --resolved
