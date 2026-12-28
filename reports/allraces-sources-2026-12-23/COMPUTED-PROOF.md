# Computed Data, Verify Mod и Editor: рецепт локального прогона

Онлайн computed Data не снят: нет ModKit (`modkit-extensions-blizzard`), установки SC2, CASC и Editor.
Пункт открыт. Ниже — входы и команды для одной машины, одной сборки SC2 и одного набора слоёв и локалей.

## Входы

| Метка | Ревизия crossover-allraces | Ожидание |
|---|---|---|
| `base` | `7fe854aa7c3d15d11ae002db0ffc4632da1febff` | исходная поставка |
| `final` | голова ветки `claude/allraces-source-mods-ruaxm1` | совпадает с `base` у всех записей пакета, кроме добавленных шаблонов |

Пакеты с изменениями: Dragons-Data, Hybrids-Data, Luxoria-Data, Synoid-Data, TalDarim-Data, UED-Data.
Цепочки слоёв — в главном README (из `DocumentInfo`, совпадает с `DocumentHeader`). crossover-library —
ровно `5e243c26`; для Dragons и UED нужен `crossover-library/mods/ViseAIData.SC2Mod`, которого в этой ревизии
нет: укажи ревизию, где он есть, и запиши её. Локали: enUS, ruRU. Фактические версию ModKit, коммит
расширения Blizzard и build SC2 пишет `manifest.json`.

## Команды (PowerShell)

```powershell
$work = 'C:/Temp/allraces-proof'
git worktree add "$work/base" 7fe854aa
git worktree add "$work/final" claude/allraces-source-mods-ruaxm1
foreach ($p in 'Dragons-Data','Hybrids-Data','Luxoria-Data','Synoid-Data','TalDarim-Data','UED-Data') {
  node tools/validate/modkit-computed.mjs `
    --modkit C:/Projects/ModKit/modkit-extensions-blizzard --install "C:/Program Files (x86)/StarCraft II" `
    --package base=$work/base/mods/$p.SC2Mod --package final=$work/final/mods/$p.SC2Mod `
    --locales enUS,ruRU --out $work/computed/$p
  python tools/validate/compare_resolved.py $work/computed/$p/base $work/computed/$p/final `
    --out $work/$p.json --markdown $work/$p.md
  python tools/validate/compare_resolved.py $work/computed/$p/base $work/computed/$p/final --entities `
    --out $work/$p-entities.json
}
```

Ожидание: 0 различий в записях, кроме `default`-шаблонов (`ARLuxoriaDataLuxoriaUnit`,
`ARSynoidDataSyndUnit`, `ARTalDarimDataPrTDUnit`, `ARUEDDataUEDUnit`, и добавленные поля у шаблонов Dragons и
Hybrids, если экспорт их показывает). Любое другое различие — не принимать, приложить таблицу.

Проверка чувствительности: на копии `final` поменяй `Mob` в `ARUEDDataUEDUnit` и убедись, что сравнение
показывает 37 изменённых юнитов UED.

## Отдельно

- **Verify Mod** штатным ModKit на `base` и `final` для шести пакетов; список диагностик до и после.
- **Editor**: открыть шаблоны выше без предупреждений; у `SerpentCore`, `MycoChoir`, `TalDarimCynosure`,
  `OperationHeadquarters` в поле Race — прежнее значение; `Selectable` у `PrTD`, `TerU` (наследуется из
  Liberty) и `Esch` (не задан).
- **Звуки**: в правке не участвуют, `AssetArrayTemplate` не вводился.
- **Сборка**: `node --max-old-space-size=12288 tools/build-dist.mjs` и профиль `--pvp2-integrated`; в отчёте
  `raceExclusions.removed` = `Esch`, `LuxoriaCoop`, `raceExclusions.changelingCases` = 2, в выходных
  каталогах нет ни одной записи из `Synoid-Data/GameData/Eschata/`. Для Synoid computed Data до и после разноса
  по файлам (`a5813ec`) должен совпасть, кроме `PowerSupply.Race` (`8e5b695`) и шаблона зданий (`047a1fb`).
- **Игра** (после разрешения): Melee за каждую из 11 рас, выпуск рабочего командой `Train1` стартового здания.
