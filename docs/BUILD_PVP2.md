# Build and publish All Races PvP 2

## Local build

Use PowerShell 7 and Node 24 or newer on Windows. The build uses a local StarCraft II installation with CASC data and sibling checkouts under its `Mods` directory. Install the authored asset directories separately on the build machine. The repository does not contain a complete redistributable copy of the game or the asset source tree.

Use a dedicated build installation with these sibling projects.

| Project | Build input |
| --- | --- |
| crossover-allraces | Faction data, author assets, build scripts |
| crossover-library | Shared data and assets, extension template and generator |
| crossover-broodwar | SC Evo data and assets, preparation script |
| all-races-pvp-2 | AllRaces2-AI.SC2Mod |

Prepare ModKit Core and Blizzard Extension build outputs and dependencies in `ModKitRoot`. The build also uses the existing ModKit reference `mpqcli.exe`. Use the same pinned sibling and ModKit revisions for repeat builds. The release manifest records the four mod repository commits used by the build.

```powershell
pwsh -File tools/build-pvp2.ps1 -GameRoot 'C:/Apps/StarCraft II' -ModKitRoot 'C:/Projects/ModKit' -WorkRoot 'C:/Temp/crossover-allraces/pvp2-ci/run-1'
```

The script prepares an SC Evo copy in the game Mods directory. To reuse a verified input, pass its absolute path as `-PreparedScevo`. Use a fresh work folder per run. The game installation's build output names are shared between stages, so run one build at a time.

The release folder contains the extension and its five asset packages with their `Mods` paths, plus `pvp2-release.json` with hashes, sizes, dependencies, and source revisions. If the asset packer splits a group at the 300 MB limit, the manifest includes each part. Extract the release into the StarCraft II installation directory. The intermediate Data archive is a build input.

## GitHub Actions

Register a dedicated Windows x64 runner with label `pvp2-release`. Use a dedicated machine or VM and account for this repository. The workflow handles pushes to `main` and manual runs. It does not execute fork pull requests. Keep the required sibling checkouts, game data, asset inputs, and ModKit on that runner. Use a clean `main` checkout of crossover-allraces in the game installation. The workflow fast-forwards it to the triggering commit and stops if it cannot match that commit.

Set repository variables `PVP2_SC2_ROOT`, `PVP2_MODKIT_ROOT`, and `PVP2_WORK_ROOT` to absolute runner paths. The work root stores the build output and the persistent publication journal. Optionally set `PVP2_PREPARED_SCEVO` to a pinned prepared SC Evo input. GitHub Actions uploads the verified release as an artifact.

## Battle.net

Run ModKit Publisher under the same Windows user as the runner and sign in as `star.mods.a` (`StarModsA#2580`) using its official sign-in window. The workflow uses ModKit's Publisher stdio relay and existing publication API. Configure the Publisher's file roots to include the installed extension. The workflow requires a live matching connection and does not initiate sign-in.

Set `BNET_REGION`, `BNET_PVP2_ID`, and `BNET_PVP2_NAME` from the account's live owned catalogue. The historical EU target is `252735`, `ALL RACES PVP 2`. The five custom asset dependencies must already resolve on that Battle.net region before the extension can be revised. Their local filenames and the server catalogue must agree with the ModKit dependency resolution.

Run the workflow manually with **Prepare a ModKit revision review** enabled to check the owner, revision, archive digest, visibility, and dependencies. Record the SHA-256 of each previously published asset archive in the `BNET_ASSET_SHA256_JSON` repository variable. Use the `packages[].file` paths from the release manifest as the keys and the published archive hashes as the values. A changed asset package needs its own Battle.net revision and updated hash before the extension is sent. Once the review succeeds, set `BNET_AUTOPUBLISH=true` to submit a verified extension revision on pushes to `main`. The publisher only updates the configured owned mod and keeps its visibility and lock settings.

The runner writes a journal entry immediately before submitting. A missing verified receipt requires reconciliation with the account's server catalogue before another upload. Keep the journal under the persistent work root when replacing the runner. The build and preparation checks do not exercise gameplay.
