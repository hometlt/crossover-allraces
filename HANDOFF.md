# AllRaces CNC assembly — Tiberium integration handoff

30 November 2026. This handoff covers the StarCraft II assembly boundary for Tiberium. See `../crossover-tiberium/HANDOFF.md` for source data, current primary dependencies and acceptance. Shared assembly and other game inputs retain their owners.

- Start with `tools/build-dist.mjs`, asset assembly `tools/build-assets.mjs` and the repository README. Inspect package arguments in the actual checkout. Record the selected inputs and exact revisions. Validate in a separate output directory and retain build manifest and archive readback. Compare Merged (authored) with Resolved (materialized plus authored catalogs chosen by the builder).
- P0: reconcile the current build scripts and tracked inputs with the owner. Prior candidate reports show empty structs emitted as scalar values in Resolved, and NodED after C10CanisterRifle2 in both exports. Check latest results before changing owners' code. Keep original catalog precedence and array shape. See `../crossover-tiberium/reports/CNC_EDITOR_WARNINGS_2026-11-23.md`.
- P0: use paired DocumentInfo/DocumentHeader and qualify RTSShared/RTSPower/RTSAircraft/RTSNaval dependency paths. Never infer a native Editor pass from an XML parse or an exported manifest. Keep fresh logs for standalone, Merged and Resolved.
- P1: verify clean-checkout rebuild inputs, including prepared SCEvo if selected, coordinated shared dist and supported asset packages. Reconcile staged builder edits with their owners. This handoff does not supersede other games' work or claim a publishable release.

## Owner status on 30 November

Latest observed CNC Merged has 370 members and 19 inputs. The assembler passes `node --check`. Current dist lacks the old CNC Resolved. The earlier Editor/API evidence covers older packages. Begin from [the owner’s inventory and acceptance report](docs/ASSEMBLER_ACCEPTANCE_2026-11-30.md). Shared exporter changes are in Blizzard `e67516eb` and `1c28b8b9`.
