param(
  [Parameter(Mandatory)] [ValidatePattern('^[0-9a-fA-F]{40}$')] [string] $Revision
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).ProviderPath
$base = '272671976c0994d5fdfeb03fddb7034af4a31af1'
$commit = (git -C $repo rev-parse --verify "${Revision}^{commit}").Trim()
if ($LASTEXITCODE -ne 0 -or $commit -ine $Revision) { throw 'Supply the exact candidate commit.' }
git -C $repo merge-base --is-ancestor $base $commit
if ($LASTEXITCODE -ne 0) { throw 'Review commit is not based on the expected task-center baseline.' }
$nodeVersion = (node --version).Trim()
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v24\.') { throw 'Use Node 24 for this verification.' }

function InvokeSuite([string] $File) {
  $out = @(& node --disable-warning=ExperimentalWarning --test-reporter=tap $File)
  if ($LASTEXITCODE -ne 0) {
    $out | Write-Host
    throw "Test failure: $File"
  }
  $custom = @($out | Where-Object { $_ -match '^\{"passed":\s*\d+' })
  if ($custom.Count -eq 1) {
    $summary = $custom[0] | ConvertFrom-Json
    if ($summary.passed -lt 1 -or $summary.failed -ne 0 -or $summary.skipped -gt 0) { throw "Nonpassing suite: $File" }
    $passed = [int] $summary.passed
  } elseif ($custom.Count -eq 0 -and $out -contains 'TAP version 13') {
    $counts = @{}
    foreach ($line in $out) {
      if ($line -match '^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$') {
        if ($counts.ContainsKey($Matches[1])) { throw "Duplicate TAP count: $File" }
        $counts[$Matches[1]] = [int] $Matches[2]
      }
    }
    if ($counts.Count -ne 6 -or $counts.pass -lt 1 -or $counts.tests -ne $counts.pass -or
      $counts.fail -ne 0 -or $counts.cancelled -ne 0 -or $counts.skipped -ne 0 -or $counts.todo -ne 0) {
      throw "Incomplete or nonpassing TAP summary: $File"
    }
    $passed = [int] $counts.pass
  } else { throw "Cannot account for suite results: $File" }
  Write-Host "$(Split-Path -Leaf $File): $passed passed"
  return $passed
}

$tempPath = [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetTempPath())
$tempParent = [IO.Path]::TrimEndingDirectorySeparator((Resolve-Path -LiteralPath $tempPath).ProviderPath)
$name = 'dsh-delegation-verify-' + [guid]::NewGuid().ToString('N')
$scratch = Join-Path $tempParent $name
if (Test-Path -LiteralPath $scratch) { throw 'Temporary path already exists.' }
$keys = @('DSH_HOME', 'DSH_PROFILE_DIR', 'DSH_DATA_DIR', 'DSH_SESSIONS_DIR', 'DSH_AGENTS_HOME', 'TEMP', 'TMP', 'TMPDIR')
$saved = @{}
foreach ($key in $keys) { $saved[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
$null = New-Item -ItemType Directory -Path $scratch
try {
  foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key, $null, 'Process') }
  Write-Host "Candidate: $commit; Node: $nodeVersion"
  foreach ($mode in @('lf', 'crlf')) {
    $isolatedHome = Join-Path $scratch "profile-$mode"
    $isolatedTemp = Join-Path $scratch "isolated-$mode"
    $null = New-Item -ItemType Directory -Path $isolatedHome, $isolatedTemp
    # Repository fixtures must not reside inside the protected Harness data root.
    [Environment]::SetEnvironmentVariable('DSH_HOME', $isolatedHome, 'Process')
    foreach ($key in @('TEMP', 'TMP', 'TMPDIR')) { [Environment]::SetEnvironmentVariable($key, $isolatedTemp, 'Process') }
    $zip = Join-Path $scratch "$mode.zip"
    $export = Join-Path $scratch $mode
    $autocrlf = if ($mode -eq 'crlf') { 'true' } else { 'false' }
    git -c "core.autocrlf=$autocrlf" -C $repo archive --format=zip "--output=$zip" $commit
    if ($LASTEXITCODE -ne 0) { throw "Could not export $mode candidate." }
    Expand-Archive -LiteralPath $zip -DestinationPath $export
    $client = [IO.File]::ReadAllText((Join-Path $export 'client.js'))
    if (($mode -eq 'crlf') -ne $client.Contains("`r`n")) { throw "The $mode fixture has unexpected line endings." }
    Push-Location -LiteralPath $export
    try {
      $files = if ($mode -eq 'lf') { @(Get-ChildItem -LiteralPath 'tests' -File -Filter '*.test.mjs' | Sort-Object Name | ForEach-Object FullName) }
        else { @('tests/client.test.mjs', 'tests/r09-client.test.mjs', 'tests/r10-client.test.mjs') +
          @('tests/r11-development-client.test.mjs', 'tests/r12-review-workspace-client.test.mjs' | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf }) }
      $total = 0
      foreach ($file in $files) { $total += InvokeSuite $file }
      [pscustomobject]@{ revision = $commit; mode = $mode; files = $files.Count; passed = $total; failed = 0; skipped = 0 } | ConvertTo-Json -Compress
      if ($mode -eq 'lf') {
        $changed = @(git -C $repo diff --name-only --diff-filter=ACMR $base $commit)
        if ($LASTEXITCODE -ne 0) { throw 'Could not enumerate changed files.' }
        foreach ($nameAtCommit in ($changed | Where-Object { $_ -match '\.(?:m?js|cjs)$' })) {
          node --check (Join-Path $export $nameAtCommit)
          if ($LASTEXITCODE -ne 0) { throw "Invalid JavaScript: $nameAtCommit" }
        }
      }
    } finally { Pop-Location }
  }
  git -C $repo diff --check $base $commit
  if ($LASTEXITCODE -ne 0) { throw 'Candidate contains whitespace errors.' }
} finally {
  foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key], 'Process') }
  if (Test-Path -LiteralPath $scratch) {
    $actual = [IO.Path]::TrimEndingDirectorySeparator((Resolve-Path -LiteralPath $scratch).ProviderPath)
    $actualParent = [IO.Path]::TrimEndingDirectorySeparator((Split-Path -Parent $actual))
    if ($actual -ine $scratch -or $actualParent -ine $tempParent -or (Split-Path -Leaf $actual) -cne $name -or
      ((Get-Item -LiteralPath $actual -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Refusing cleanup of an unexpected directory.' }
    Remove-Item -LiteralPath $actual -Recurse -Force
  }
}
