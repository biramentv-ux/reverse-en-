param(
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$source = Join-Path $repoRoot 'wiki'
$wikiGit = 'https://github.com/biramentv-ux/reverse-en-.wiki.git'
if (-not (Test-Path (Join-Path $source 'Home.md'))) { throw 'Missing wiki/Home.md. Run from the checked-out project.' }
if (-not (Test-Path (Join-Path $source '_Sidebar.md'))) { throw 'Missing wiki/_Sidebar.md.' }
$temporary = Join-Path ([System.IO.Path]::GetTempPath()) ('reverse-en-wiki-' + [guid]::NewGuid().ToString('N'))
try {
  & git clone --depth 1 $wikiGit $temporary
  if ($LASTEXITCODE -ne 0) { throw 'Wiki clone failed. Enable Wikis under Settings -> General, create Home in the Wiki UI, and authenticate with Git first.' }
  Get-ChildItem -Path $source -Filter '*.md' -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $temporary $_.Name) -Force
  }
  & git -C $temporary add --all
  if ($LASTEXITCODE -ne 0) { throw 'git add failed' }
  & git -C $temporary status --short
  & git -C $temporary diff --cached --quiet
  $differenceStatus = $LASTEXITCODE
  if ($differenceStatus -eq 0) { Write-Host 'Wiki is already up to date.'; return }
  if ($differenceStatus -ne 1) { throw 'Could not calculate Wiki changes' }
  if ($DryRun) { Write-Host 'Dry run: changes were staged only in a disposable local clone; no push.'; return }
  & git -C $temporary commit -m 'docs: sync DyrakArmySTUDIO Bulgarian Wiki'
  if ($LASTEXITCODE -ne 0) { throw 'Wiki commit failed. Configure git user.name and user.email.' }
  & git -C $temporary push origin HEAD
  if ($LASTEXITCODE -ne 0) { throw 'Wiki push failed. Check GitHub authentication and repository Wiki permissions.' }
  Write-Host 'Wiki published to https://github.com/biramentv-ux/reverse-en-/wiki'
}
finally {
  if (Test-Path $temporary) { Remove-Item -LiteralPath $temporary -Recurse -Force }
}
