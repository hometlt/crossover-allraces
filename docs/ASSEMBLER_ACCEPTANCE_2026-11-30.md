# AllRaces assembler and native acceptance — 2026-11-30

## Current source and artifacts

- Repository: F:/GAMES/Blizzard/StarCraft II/Mods/crossover-allraces. HEAD observed: 74c8111 (scion-data: Genetron (Scion) data mod). tools/build-dist.mjs is staged plus modified (AM), with other active staged and untracked files. HEAD is not a reproducible assembler revision. The current builder passes node --check.
- Modkit Blizzard commit 1c28b8b90b044c838e7de0c3bd404f4c3168d5a7 is present (Preserve editor metadata and skip regenerated cache reads during merge). This identifies the owner change, not the complete builder revision used by every artifact.
- Current dist contains AllRaces-PvP-Merged (348 members; 9,892,542 bytes), AllRaces-CNC-Merged (370; 19,656,710; raw; zero materialization diagnostics), AllRaces-CNC-ChangelingNative (370; 19,656,710; raw), and CNC-Assets.build.json (12 packages). Counts are from the existing reports. Matching byte counts for the two CNC variants alone do not prove identical archives. Standard Merged/Resolved and CNC Resolved reports from the 23 November delivery are absent from current dist.
- Current CNC Merged report lists 19 inputs: filtered scevo-core and scevo-multi, nine AllRaces faction data mods, Hyperwar-Versus-Vise, tib-data, Grey Goo, Generals, Emperor, two WarZone mods, and Battle Aces. Follow the current README and tools/cnc-inputs.mjs for selections.

## Retained native evidence and open work

- F:/MKTEMP/MCP/allraces-resolved-native-20261123/editor-final/reads.json and progress.log record the older ordinary Resolved opening in SC2 Editor 5.0.17, with three Umojan records read and no new XMLAlerts captured in that run. The two earlier Scion empty-requirement warnings disappeared. editor-baseline/audit.json records a failed resource-confirmation phase after catalog traversal, not a full native pass.
- F:/MKTEMP/MCP/allraces-resolved-native-20261123/game-funded/game.json and game-funded-compact-no-end/game.json record historical SC2 API runs. Both Umojan validator bindings passed in game. The academy accepted the ammo order with a factory and resources, and Compact completed the queue with requeue unavailable. UPLGuardian was not present as a unit type. These probes predate the current CNC composition.
- F:/MKTEMP/MCP/allraces-bw-resolved-repair-20261122 retains earlier Brood War native reads, editor alerts, API results and archive hashes. E:/MKTEMP/allraces-standard-cnc-20261123 retains the four earlier packing logs.
- The supplied 23 November CNC Resolved editor log recorded 231 index warnings attributed to the Liberty layer, 28 XML warnings attributed to the bundle, a font-style load warning and four actor events. FontStyles exists in that archived revision and is registered as Type=font. C10CanisterRifle2 appeared before the NodED template in the exported EffectData. Findings were routed to Generals, Grey Goo, Tiberium and SC2 owners. Do not assume those warnings remain in current CNC Merged or have been fixed.
- Next acceptance: pin exact current archive hashes and dependency order, compare standalone source vs CNC Merged vs any new Resolved using a separate probe per Editor worker, and retain native alerts and game smoke receipts. Check the resource-audit result separately. Do not substitute build success or an older probe for current native acceptance.

This contribution was assembled read-only from current reports and existing receipts. No repository or dist files were edited.

## Evidence retained before MKTEMP cleanup

The verified local copy is in `.temp/allraces-native-evidence-2026-11-30/`. Its `relocation-manifest.json` maps 60 retained files (124,597,080 bytes excluding the manifest) from their historical paths and records size and SHA-256. It includes native receipts, the available historical probe maps and package snapshots, scripts, and prior packing logs. Receipts still refer to their original paths. Available snapshots are not a complete set of pinned bytes for every historical run. This evidence is excluded by local Git configuration and must travel independently of Git.

For new checks, build from the current README, run `node --check tools/build-dist.mjs`, then use the verify-sc2-mod probe and Editor audit workflow against exact current archives. Do not use retained results as current CNC acceptance. Old generated build work under the three receipt roots and the historical editor worker scratch are not required for the handoff after verifying the manifest. This does not authorize removing files created by other owners.

Finalization observed AllRaces master 113071cf8621f162d7d3f3427900252600e9b0d9, no local main ref, and one worktree with a shared staged/modified index. No branch, worktree, or shared staging was changed. Blizzard main at observation was cd6049369e85f5d9d0657aa5a723b533df38b35c.

### Historical native assembly material after the 3 December relocation

The [native staging archive](<C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/cnc-native-staging-20261123/staging-objects.zip>)
contains the remaining evidence and inputs from `allraces-resolved-native-20261123`,
`cnc-fix-20261123` and `cnc-wc3renamed`. Its `manifest.json` maps each
old path to `objects/<sha256>`. All 540 stored objects passed readback.
For a replay, restore the selected members into an owned directory under
`C:/Projects/ModKit/.temp/ModKit/crossover-allraces/` and verify their hashes.
The F: paths above identify the original runs. This relocation checked
the archived bytes and does not add a new Editor or game result.

### CNC repartition and Changeling probe recovery

The 24 November [Changeling probe manifest](<C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/changeling-20261124-legacy-recovery-20261203/manifest.json>)
and [CNC repartition manifest](<C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/cnc-assets-legacy-recovery-20261203/manifest.json>)
replace the two old MCP working directories. Each manifest names the adjacent
`recovery.tar.zst`, its SHA-256, and the original relative paths. For a selected
`paths` entry, extract its `member` with `tar -xf <archive> -C <owned-scratch> <member>`
and put it at the original relative path within the scratch directory. Multiple
paths may point to one member. For an `existing` entry, copy the retained file
or extract the named member from the existing ZIP. Check the restored size and
SHA-256 before use. Start from the current tools for a new build and adapt any
historical absolute paths before replaying old diagnostics.

The manifests cover 217 Changeling files and 39 CNC files. Every stored member
passed SHA-256 readback. The historical RTSShared preimage, probe maps, and
different CNC package revisions remain available. Comparison with installed
mods was byte-based. This check covered file recovery. Native build, Editor
and game results remain historical.

### SCEvo staging after the 3 December storage pass

The [recovery manifest](<C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/scevo-staging-mpq-recovery-20261203/manifest.json>)
maps all 5,812 paths from `scevo-assets-build-PMZYGC` and
`texture-max1024-ZB1yjE`. 5,806 files matched members extracted from two
retained SCEvo MPQ packages by SHA-256. Their package names, hashes, member
paths and exact old relative paths are in the manifest. The six remaining
headers and localization files are stored alongside the manifest.
Use `mpqcli extract <package> -o <task directory> -k -f <member>` for a
specific member, then restore its original relative path and check its hash.
A single-file restore from each package passed. The old staging and the
extraction work directory were removed.

Another 4,830 exact files in `allraces-common-20261122` matched
previously retained owner files or ZIP members. The [path ledger](<C:/Projects/ModKit/.temp/finalization-broadcast-20261130/allraces-common-owner-duplicate-retirement-20261203.jsonl>)
records the retained location and SHA-256 for each path. This includes
the complete former `scevo-prepared` tree.

### Historical placement, repack, and sound packages

The [recovery manifest](<C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/legacy-placement-audio-packages-20261203/manifest.json>)
maps seven historical MPQ packages and six adjacent files from six work
directories. The original 1,708,129,800 bytes are held in a 631,510,013-byte
archive with all original SHA-256 digests. Both a restored placement package
and a restored RTSShared texture package opened in `mpqcli info`. Current
installed packages were outside this operation.

This archive uses a 512 MiB Zstandard window. For selective restoration
use Python 3.14+ and open it with
`zstd.ZstdFile(archive, "rb", options={zstd.DecompressionParameter.window_log_max: 29})`
from `compression`, then pass the returned stream to
`tarfile.open(fileobj=stream, mode="r|")`. Copy the selected member to the
task directory, verify its size and SHA-256, and open the MPQ as needed.
The default Zstandard decoder window may reject this archive.

### Closure of allraces-common-20261122

The old `allraces-common-20261122` directory has been retired. The
[AllRaces remainder manifest](<C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/allraces-common-remainder-20261203/manifest.json>)
maps 324 remaining paths to 315 archive members. The 50 remaining
`extension-generic` files went to the
[Library owner archive](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/allraces-extension-generic-20261203/manifest.json>).
All archive members passed SHA-256 readback. For recovery, extract the
mapped member of the adjacent `recovery.tar.zst` into task scratch and
verify its SHA-256. Restore aliases to the relative paths in the manifest.
Earlier recovery archives and maps above still cover previous passes.
