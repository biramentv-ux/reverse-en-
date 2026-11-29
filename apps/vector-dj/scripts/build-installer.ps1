# Build a real UNSIGNED per-user installer from an independently verified,
# already packaged Windows x64 Electron directory. Never overwrites input.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$PackageDir,
  [Parameter(Mandatory=$true)][string]$Manifest,
  [string]$OutputDir = "",
  [string]$IsccPath = ""
)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Package = (Resolve-Path $PackageDir).Path
$ManifestPath = (Resolve-Path $Manifest).Path
$Exe = Join-Path $Package 'VECTOR DJ Studio.exe'
if (!(Test-Path $Exe -PathType Leaf)) { throw 'Expected packaged Electron executable is missing.' }
$Node = Get-Command node -ErrorAction Stop
& $Node.Source (Join-Path $Root 'scripts/verify-windows-package.mjs') --package $Package --manifest $ManifestPath
if ($LASTEXITCODE -ne 0) { throw 'Package integrity verification failed; refusing to build installer.' }
if (![string]::IsNullOrWhiteSpace($IsccPath)) { $Compiler = $IsccPath }
else {
  $Found = Get-Command ISCC.exe -ErrorAction SilentlyContinue
  if ($Found) { $Compiler = $Found.Source }
  else { $Compiler = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe' }
}
if (!(Test-Path $Compiler -PathType Leaf)) { throw 'Inno Setup 6 ISCC.exe is required, but is not installed.' }
if ([string]::IsNullOrWhiteSpace($OutputDir)) { $OutputDir = Join-Path $Root 'installer-output' }
$Output = [IO.Path]::GetFullPath($OutputDir)
if ($Output -eq $Package -or $Output.StartsWith($Package + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) {
  throw 'Installer output must not be inside the original package.'
}
New-Item -Path $Output -ItemType Directory -Force | Out-Null
& $Compiler "/DSourceDir=$Package" "/O$Output" (Join-Path $Root 'installer/vector-studio.iss')
if ($LASTEXITCODE -ne 0) { throw 'Inno Setup compile failed.' }
Write-Host 'Unsigned installer created in:' $Output
Write-Host 'This is NOT signed or certified for release.'
