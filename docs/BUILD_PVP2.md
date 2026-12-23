# Build and review All Races PvP 2

## Build with the prebuilt Linux runtime

Install Node.js 24 or newer, PowerShell 7 and Git on the build machine. Provide a local StarCraft II CASC snapshot with the original filename casing and these sibling projects under its `Mods` directory.

| Project | Build input |
| --- | --- |
| crossover-allraces | Faction data, author assets, `tools/build-pvp2.ps1` |
| crossover-library | Shared data, assets, the extension generator and the ViseAI sources |
| all-races-pvp-2 | Git checkout; its revision is recorded in the manifest |
| crossover-broodwar | SC Evo data, assets and its preparation script |

Every build generates `ViseAI.SC2Mod` and `ViseAIData.SC2Mod` from `crossover-library/tools/ai` inside its work folder. Computers of the custom races play ViseAI. Terran, Zerg and Protoss computers keep the game's own AI. The extension depends on Void (Multi), and every race starts with 12 workers.

Provision any locally maintained assets or prepared SC Evo inputs that are outside Git. Keep the ModKit archive and its `.sha256` file together. The build script verifies the digest and extracts the archive with its symlinks. The archive supplies built ModKit modules, the resolved Node dependencies and Linux x64 esbuild. The runner needs no `pnpm install` or ModKit build.

Download both files from the [PvP 2 ModKit runtime release](https://github.com/hometlt/modkit-extensions-blizzard/releases/tag/pvp2-modkit-linux-20261214.1). Sign in to GitHub with access to the private ModKit Blizzard repository.

```bash
pwsh -File tools/build-pvp2.ps1 -GameRoot /srv/sc2 -ModKitArchive /srv/pvp2/pvp2-modkit-linux-x64.tar.gz -WorkRoot /srv/pvp2/run-1
```

For a previously extracted Linux runtime, pass `-ModKitRoot` in place of `-ModKitArchive`. On Windows, pass a built ModKit workspace that includes `references/VovanSC2GameToolkit/tools/mpqcli/mpqcli.exe`. Linux uses the compressed MPQ writer shipped in ModKit. Pass `-PreparedScevo` to reuse a prepared SC Evo input under the game installation. Use a fresh work folder on the same filesystem as the game installation and run one build at a time against each installation.

The `release` folder contains the extension and its asset packages at their `Mods` paths. The build checks package contents and a 300 MB limit per archive. `pvp2-release.json` records hashes, sizes, dependencies and the four mod repository revisions. The build stages shared packages in `Mods/crossover-library/dist`, where the source asset dependencies resolve. Intermediate shared and Data archives stay outside the release.

## Recreate the Linux runtime archive

Use Python 3.12 or newer on a packaging machine with a built ModKit workspace and its installed dependencies. Match the Linux esbuild package to the Blizzard repository's pin.

```bash
npm pack @esbuild/linux-x64@0.28.2 --ignore-scripts
python tools/package-pvp2-modkit.py /path/to/ModKit esbuild-linux-x64-0.28.2.tgz pvp2-modkit-linux-x64.tar.gz
```

The ViseAI generator wraps the stock melee scripts, so the workspace needs `references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs`. Archives made before 23.12.2026 lack these files and cannot build PvP 2.

The packer writes a SHA-256 sidecar and records the source revisions and tracked changes in the runtime manifest. Supply CASC and the SC2 inputs separately.

## GitHub Actions

Register a dedicated Linux x64 runner with label `pvp2-linux`. Set `PVP2_SC2_ROOT` and `PVP2_WORK_ROOT` to absolute paths. Set either `PVP2_MODKIT_ARCHIVE` to the verified runtime archive or `PVP2_MODKIT_ROOT` to the extracted runtime. Optionally set `PVP2_PREPARED_SCEVO`. Keep a dedicated, clean `main` checkout of crossover-allraces under `Mods`. The workflow fast-forwards to the triggering commit, checks it and uploads the verified release. Pushes to `main` build the release.

## Prepare a Battle.net review

The optional manual workflow targets the historical EU publication `252735`, `ALL RACES PVP 2`, under `StarModsA#2580`. Set `BNET_ACCOUNT_ID` and the secret `BNET_EU_TICKET`. Set `PVP2_BNET_PYTHON` and `PVP2_BNET_DECODER` to the absolute paths of a prepared Python environment and Linux decoder. These are used only for the optional Battle.net review. See `starcraft2/modules/game/battlenet/PUBLICATION_CI.md` in ModKit Blizzard for their setup.

Select **Prepare a ModKit revision review**. The job verifies the staged hashes, then uses ModKit to check the owner, current revision, visibility, lock and dependencies. The custom asset dependencies must resolve on EU. The job stops after `prepareRevision` and uploads the review JSON. The build and review do not exercise gameplay.
