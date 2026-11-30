# All Races asset and localization handoff

30 November 2026. Baseline at inspection was `113071cf8621f162d7d3f3427900252600e9b0d9` on the local primary branch `master`. The repository also has staged and unstaged assembly work and untracked source packages. The earlier checks below are historical evidence for the packages tested on 22 November. Qualify current source and dist separately before release.

## Source work and verification

- **Model layout.** Moved 400 M3/M3A files in UED, Umojan, UPL and Hybrids. The relocation manifest records original and final virtual paths and original hashes. Updated catalog and preload references, including paths derived from IDs. SC2 API loaded the four loose source packages together and created all nine representative units or buildings on the final probe. The explicit RaptorJet model path fixed an observed placeholder.
- **Localization.** Installed 234 GameStrings and TriggerStrings tables across nine data mods and 13 locales. Reopened and verified 360 files including component manifests and hotkeys. The import plan and preimages record the changed paths and hashes. The original translator delivery was named `allraces-sc2-localizations-20261122`.
- **Textures.** Retained checks covered 743 models in nine dependency contexts, including stock SC2 dependencies. The last same-scope run reported 37 missing references, two models with no texture bindings and 44 partial material projections. There were no M3 decoding errors or unresolved contexts. Previous restoration used original DDS and role-matched substitutes where documented. Neither this count nor the historical runtime samples qualify current dist.
- **Infantry Officer.** The two legacy models have identical UV triangle multisets. Their UVs differ from the currently used body and death models, so no current DDS was substituted. The exact 512 DDS were absent in the searched legacy sources. A 520-XML dependency scan found no active model record pointing at either legacy file. The eviscerate ID is inherited from the actor template, but its local model declaration is commented out. The assets were retained. The last audit found eight missing DDS references across the two models.
- **Armory.** The temporary SC2 probe confirmed an opacity-based ghost on Armory.m3. Animated glaze did not appear under the tested actor configuration even with GLstand. The placement queue probe returned NotSupported. Treat the real placement cursor and animated glaze as open. The probe did not modify source UED.
- **Dist.** The earlier Luxoria artifact was renamed to ThaBombs-Assets.SC2Mod with corresponding assembler and manifest updates. Check the current builder and assembly handoff before rebuilding. This finalization did not build or publish dist.

## Repeat the checks

From the repository root, run `node tools/validate-model-textures.mjs 'Assets.SC2Mod/' '-Data.SC2Mod/'` for the historical All Races source scope. The filters keep the shared dependency in the lookup chain and restrict model scanning to the All Races data/asset package labels. Run `node tools/check-localization-batch.mjs <source> <translation>` to check paired tables. The localization context exporter is `node tools/build-localization-kit.mjs <output>`. For native follow-up, use the existing `crossover-tiberium/tools/sc2api` harness with a probe built against current local packages. Historical screenshots do not replace a new game or Editor acceptance run.

## Preservation

The ignored folder `.temp/allraces-thread-handoff-20261130/` contains verified historical reports, captures, and source preimages. `manifest.json` maps absolute historical paths to local copies with SHA-256 and byte counts. Its missing list records older Armory and UPL texture evidence absent at the expected paths during finalization. Historical paths inside reports were preserved verbatim. Temporary clients and regenerable probe archives were excluded.

The working tree includes shared staged and unstaged changes. This handoff commits only this document. Asset payloads and preimages are local and excluded from the commit. The current validator and assembler need owner attribution before any additional staging. See `HANDOFF.md` and `ASSEMBLER_ACCEPTANCE_2026-11-30.md` for the other owner's assembly work.
