# CNC и All Races PvP · 30.11.2026

3 декабря 2026 г. Диагностика из закрытой папки
`MKTEMP/MCP/allraces-pvp` находится в
[`allraces-pvp`](../../../../../Projects/ModKit/.temp/Owners/crossover-allraces/retained/allraces-pvp/),
а файлы заголовков из `MCP/cnc-docinfo` — в
[`cnc-docinfo`](../../../../../Projects/ModKit/.temp/Owners/crossover-allraces/retained/cnc-docinfo/).
Для точного восстановления файлов, удалённых из сборочных деревьев,
используйте [карту MPQ](../../../../../Projects/ModKit/.temp/finalization-broadcast-20261130/allraces-mpq-cleanup-evidence-20261203.zip).
Она связывает путь с именем члена и SHA-256 пакета в `dist`.
Рабочие команды и результаты публикации ниже относятся к исходному прогону.

Для CNC используйте `node --max-old-space-size=12288 tools/build-cnc-assets.mjs`, затем `node --max-old-space-size=12288 tools/build-dist.mjs --cnc`. Для PvP используйте `node --max-old-space-size=12288 tools/build-dist.mjs --pvp`. Последняя команда объединяет девять модов AllRaces с Luxoria, два подготовленных модуля SCEvo и AllRaces2-AI из `../all-races-pvp-2`. Galaxy-файлы AllRaces2-AI имеют приоритет при совпадении путей. Для PvP переиспользуются четыре пакета ассетов AllRaces, ThaBombs и Brood War. Общая цепочка маскировок подключена через собранный RTSShared.

Точный снимок изменения сборщика и README находится в `.temp/cnc-pvp-delivery-2026-11-30/working-copy/`. Эти файлы содержат также ранее существовавшие правки из общей рабочей копии. Для воспроизводимости из `main` владелец сборщика должен интегрировать его цепочку, включая `pack-mpq.mjs`, `limit-unit-textures.mjs`, `build-assets.mjs` и остальные входы, которые ещё находятся в общем индексе. Текущему checkout доступны команды выше. Modkit для шаблонных звуков закреплён коммитами Blizzard `6e876fc5` и `7fc16c19`.

## Проверенные сборки

- `dist/AllRaces-PvP-Merged.SC2Mod` — 348 файлов, 9 892 542 байта, SHA-256 `88cb791e1ccc700ce7ad7ca5c6388b1f230a4bd1edb2be0eb04a0d9bfb213aa7`. Readback подтвердил 153 Galaxy-файла, 7 AI-записей и 16 веток маскировки, включая Luxoria и Synoid. Матч в SC2 не проверен.
- `dist/AllRaces-CNC-Merged.SC2Mod` на 30.11 содержит 370 файлов, SHA-256 `652d54759640855de2874bbf4a7150370682020792a2008bde234ff42220a207`. Это заменившая мой бинарник редакция с ченджолингами. Мой прогон 29.11 подтвердил 12 архивов до 300 000 000 байт, 653 шаблонных файла звука, 1 792 файла озвучки ruRU и заголовок `gbrechub_NRM.dds`. Состав ассетов и размеры доступны в `dist/CNC-Assets.build.json`.
- Для музыки обновите свежий `CNC-Music` 18 сохранёнными файлами `music/` через `mpqcli add` с `--game starcraft2 --compression 2 --compression-next 2`, перечитайте байты через Modkit, пересчитайте размер и число файлов в манифесте. Итоговый пакет назывался `CNC-Music-Westwood.SC2Mod`. Пути внутри `music/` уже соответствуют путям MPQ. Лимит проверяется после добавления.

## Battle.net EU

Пользователь одобрил `ALL RACES PVP 3` версии 1.0 через `star.mods.a`. Modkit подтвердил действующее соединение EU для `StarModsA#2580`. Подготовка вернула `x3.mcp/host-operation-failed` до `publish`. Загрузки и серверной квитанции нет. Поиск под исходными именами нашёл Void Multi, но не нашёл RTSShared, RTSPower и четыре пакета ассетов. У RTSShared есть транзитивная зависимость RTSNaval. Для трёх пакетов ассетов также нужно явно определить штатную зависимость, поскольку их локальные заголовки имеют пустой список.

Следующий шаг после разрешения на дополнительные публикации — сверить существующие EU-идентификаторы, проверить квоту и порядок `RTSNaval → RTSShared → RTSPower`, затем четыре пакета ассетов. Перепривязать зависимости в обоих заголовках копии PvP к проверенным EU-публикациям. Повторно подготовить загрузку существующим `modkit.content_source_publication` и сохранить `serverRevisionVerified`, ID, версию и SHA. Сохранённый клиент диагностики ссылается на исторический runtime в `C:/MKTEMP` и не является готовым окружением для возобновления. Профиль и учётные данные в репозиторий не переносились.

## Перенос перед очисткой

`.temp/cnc-pvp-delivery-2026-11-30/relocation-manifest.json` содержит размер и SHA-256 каждого из 31 сохранённого файла (53 980 191 байт без манифеста). Исторические JSON не изменены. Там находятся PvP-readback, контрольные списки Tiberium, 18 музыкальных входов и точный снимок смешанных правок сборщика. Старый каталог `C:/MKTEMP/MCP/cnc-full-rebuild-20261129` уже отсутствовал на момент копирования. Первичные доказательства этого прогона не были найдены в нём. Манифест фиксирует оставшиеся подтверждения и хеши текущего dist. Готовые архивы расположены в `dist/` проекта.

Рабочие каталоги `E:/MKTEMP/MCP/allraces-pvp`, `E:/MKTEMP/MCP/cnc-full-rebuild-20261129` и `F:/MKTEMP/MCP/all-races-pvp-3-publication` больше не требуются этой задаче. В последнем сохранены сценарий диагностики и результат подготовки, а конфигурацию будущего MCP следует восстанавливать у владельца Modkit. Каталоги `F:/MKTEMP/MCP/cnc-assets` и `F:/MKTEMP/MCP/changeling-merged-native-20261129` разделяются с другими работами, решение об их очистке остаётся у владельцев.

On 03 December, two duplicate build pairs were consolidated in the
[AllRaces retained directory](<C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/common-build-duplicates-20261203>).
`mpq-files-Ak30Y1` preserves the 7,007-file staging tree formerly also present
as `mpq-files-isDFF9`. `rts-final-placement-rebuild` preserves the historical
RTSShared archive and build manifest formerly duplicated in `rts-placement-refresh`.
The adjacent manifests map the original paths to retained files and SHA-256 values.
These are historical copies. No new build, Editor or game run was performed.

## Retained Changeling replay matrix

The [shared Changeling directory](<C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/changeling-20261130>)
holds the original disguise matrix and native receipts. The replay script
reads them from this directory. Set `CHANGELING_RETENTION_ROOT` to use an
alternate retained copy. `MODKITX_SC2_ROOT` selects the local game and
`CHANGELING_RUN_DIR` selects a disposable output directory.

Run `node tools/changeling-acceptance/native.mjs AllRaces-CNC-Merged all 5899 --upgrades --plan-only`
to verify all 54 entries without opening SC2. With `missing` in place of
`all`, the script reads passing receipts from the run directory and uses the
retained receipts when the corresponding current results are absent.
