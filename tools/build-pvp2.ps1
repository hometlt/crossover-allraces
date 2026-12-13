param(
    [Parameter(Mandatory)][string]$GameRoot,
    [Parameter(Mandatory)][string]$ModKitRoot,
    [Parameter(Mandatory)][string]$WorkRoot,
    [string]$PreparedScevo
)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node -ErrorAction Stop).Source
$game = (Resolve-Path -LiteralPath $GameRoot).Path
$kit = (Resolve-Path -LiteralPath $ModKitRoot).Path
$mods = Join-Path $game 'Mods'
$allraces = Join-Path $mods 'crossover-allraces'
$library = Join-Path $mods 'crossover-library'
$broodwar = Join-Path $mods 'crossover-broodwar'
$work = [IO.Path]::GetFullPath($WorkRoot)
if (Test-Path -LiteralPath $work) { throw "Use a fresh build folder: $work" }
$tmp = Join-Path $work 'tmp'
$shared = Join-Path $work 'shared'
$release = Join-Path $work 'release'
New-Item -ItemType Directory -Path $tmp,$shared,$release -Force | Out-Null
$env:TMP = $tmp
$env:TEMP = $tmp
$env:MODKIT_ROOT = $kit
$env:MODKIT_BLIZZARD_ROOT = Join-Path $kit 'modkit-extensions-blizzard'
$env:CROSSOVER_ALLRACES_MPQCLI = Join-Path $kit 'references/VovanSC2GameToolkit/tools/mpqcli/mpqcli.exe'
$env:CROSSOVER_ALLRACES_WORK = $work
$env:CROSSOVER_LIBRARY_WORK = $work
$env:CROSSOVER_LIBRARY_DIST = $shared
$env:CROSSOVER_ALLRACES_SHARED_DIST = $shared
$env:CROSSOVER_ALLRACES_ASSETS_DIST = Join-Path $allraces 'dist'
$env:CROSSOVER_ALLRACES_OUTPUT_STEM = 'AllRaces-PvP2-Integrated-Data'

function Invoke-Node([string]$Script, [string[]]$Arguments = @()) {
    & $node --max-old-space-size=12288 $Script @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Stage failed ($LASTEXITCODE): $Script" }
}

if (!$PreparedScevo) {
    $PreparedScevo = Join-Path $mods ('SCEvo-PvP2-' + [Guid]::NewGuid().ToString('N'))
    Invoke-Node (Join-Path $broodwar 'tools/prepare-scevo-vanilla-overrides.mjs') @($PreparedScevo)
}
$env:CROSSOVER_ALLRACES_PREPARED_SCEVO = (Resolve-Path -LiteralPath $PreparedScevo).Path
$data = Join-Path $allraces 'dist/AllRaces-PvP2-Integrated-Data.SC2Mod'
$extension = Join-Path $library 'dist/AllRaces2-Extension-PvP2-Integrated.SC2Mod'
Invoke-Node (Join-Path $library 'tools/build-rts-shared-dist.mjs')
Invoke-Node (Join-Path $allraces 'tools/build-cnc-assets.mjs') @('--pvp2-integrated')
Invoke-Node (Join-Path $allraces 'tools/build-dist.mjs') @('--pvp2-integrated')
Invoke-Node (Join-Path $library 'tools/build-allraces-extension.mjs') @('--data',$data,'--embed-data','--output',$extension)
Invoke-Node (Join-Path $allraces 'tools/stage-pvp2-release.mjs') @($game,$extension,$release)
