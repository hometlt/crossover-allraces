# Crossover buttons and readable assets handoff

Finalization date 2026-11-30. Observed branch master, baseline SHA 113071cf8621f162d7d3f3427900252600e9b0d9.

The scoped work added readable faction icon paths and shared CButton templates. Preserve concrete catalog IDs, localized names, tooltips, hotkeys, HotkeyAlias, custom presentation and stock-command overrides. Native stock parents such as Attack and Move can retain parent-bound labels, so concrete label overrides can be necessary.

Historical verification on 2026-11-23 covered 15 data packages with zero unexpected effective Button-field differences. It allowed newly supplied AlertIcon values matching Icon. The 1030 renamed images retained their SHA-256 values. Star Wars project validation passed with zero failures. This was static Modkit verification. Current game or Editor acceptance must be qualified on the current composed package.

The scope excluded crossover-broodwar. The work created no source branches, linked worktrees or parked directories. Other agents' detached worktrees and staged changes remain the responsibility of their owners.

Local preservation is described in .temp/crossover-buttons-20261130/manifest.json. Retained files have SHA-256, byte count, old path, new path and reason. They are historical authored preimages and compact observations whose exact original WIP/dependency state cannot be reproduced from current main. Binary game assets, candidate SC2Mod trees, duplicated DDS images, large resolved exports and intermediate failed transformations were excluded. The .temp folder is locally ignored through .git/info/exclude and will not be transferred by Git.

The finalization Git transaction records its commit SHA and index-preservation evidence in .temp/crossover-buttons-20261130/git-transaction.json. It locks the shared index and preserves foreign staged entries. An ambiguous current branch or overlapping staged ownership is reported as a blocker.

Reapply the project rules with node tools/normalize-buttons.mjs from this repository. The command uses tools/button-icon-paths.json and shared owner scripts in modkit-extensions-blizzard/scripts. It recreates its output directory under F:/MKTEMP/crossover-naming when needed. Installed media in assets/ is the runtime input and must remain available outside temporary folders. Game binary assets are excluded from this finalization commit.

Inspect effective values with crossover-tiberium/tools/validate/resolved.mjs and an explicit output path, --project and --mod. Keep generated output in a fresh temporary directory. Compare effective Button records, account for path mappings and intended matching alert icons, and validate resources through the actual dependency chain. Run the project's validator where supplied.

The shared worktree was observed on master with foreign staged build and AI files. Coordinate the main-commit request with the AllRaces owner before changing this shared branch. Retain tools/normalize-buttons.mjs and tools/button-icon-paths.json. Rebuild distribution packages through the existing ordered pipeline when the shared writer is available.


The owned tooling and this handoff were committed to the existing main using a private index. The shared master checkout and its index remained byte-identical. Master contains foreign staged work and its eventual merge and branch cleanup require its owner.
