# Production Authenticode signing. Never modifies the verified unsigned input.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$UnsignedPackage,
  [Parameter(Mandatory=$true)][string]$UnsignedManifest,
  [Parameter(Mandatory=$true)][string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
$Root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if ([string]::IsNullOrWhiteSpace($env:VECTOR_SIGNING_PFX_BASE64) -or [string]::IsNullOrWhiteSpace($env:VECTOR_SIGNING_PFX_PASSWORD)) {
    throw 'Production signing needs both PFX certificate and password secrets.'
}
$Unsigned=(Resolve-Path $UnsignedPackage).Path
$Manifest=(Resolve-Path $UnsignedManifest).Path
$Output=[IO.Path]::GetFullPath($OutputDirectory)
if ($Output.StartsWith($Unsigned+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or $Unsigned.StartsWith($Output+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) {
    throw 'Signing output must be outside the original package directory.'
}
$Source=Get-Content $Manifest -Raw | ConvertFrom-Json
if ($Source.signed -ne $false) { throw 'Source must explicitly declare unsigned build.' }
& node (Join-Path $Root 'scripts/verify-windows-package.mjs') --package $Unsigned --manifest $Manifest
if ($LASTEXITCODE -ne 0) { throw 'Unsigned package integrity verification failed.' }
$Stage=Join-Path $Output 'signed-app'
$Release=Join-Path $Output 'installer'
$CertFile=Join-Path $env:RUNNER_TEMP ('vector-signing-'+[guid]::NewGuid().ToString('N')+'.pfx')
$Imported=$null
try {
    New-Item $Output -ItemType Directory -Force | Out-Null
    if (Test-Path $Stage) { throw 'Signing destination exists; refusing overwrite.' }
    Copy-Item -LiteralPath $Unsigned -Destination $Stage -Recurse
    $Secret=ConvertTo-SecureString $env:VECTOR_SIGNING_PFX_PASSWORD -AsPlainText -Force
    $Bytes=[Convert]::FromBase64String($env:VECTOR_SIGNING_PFX_BASE64)
    [IO.File]::WriteAllBytes($CertFile,$Bytes)
    $Imported=Import-PfxCertificate -FilePath $CertFile -Password $Secret -CertStoreLocation 'Cert:\CurrentUser\My' -Exportable:$false
    if (!$Imported -or !$Imported.HasPrivateKey) { throw 'Missing private key in signing certificate.' }
    if (($Imported.EnhancedKeyUsageList | Where-Object { $_.ObjectId -eq '1.3.6.1.5.5.7.3.3' }).Count -eq 0) {
        throw 'Certificate lacks code-signing EKU.'
    }
    $Targets=@(Join-Path $Stage 'VECTOR DJ Studio.exe')
    $Targets+=@(Get-ChildItem -LiteralPath $Stage -Filter 'vector_wasapi_probe.exe' -File -Recurse | Select-Object -ExpandProperty FullName)
    foreach ($Target in $Targets) {
        if (!(Test-Path $Target -PathType Leaf)) { throw 'Expected executable missing.' }
        $Result=Set-AuthenticodeSignature -FilePath $Target -Certificate $Imported -HashAlgorithm SHA256 -TimestampServer 'http://timestamp.digicert.com'
        if ($Result.Status -ne 'Valid') { throw "Authenticode failed for $Target with $($Result.Status)" }
    }
    $Compiler=Get-Command ISCC.exe -ErrorAction SilentlyContinue
    $Iscc=if($Compiler){$Compiler.Source}else{Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Inno Setup 6\ISCC.exe'}
    if (!(Test-Path $Iscc -PathType Leaf)) { throw 'Inno Setup 6 compiler is missing.' }
    New-Item $Release -ItemType Directory -Force | Out-Null
    & $Iscc "/DSourceDir=$Stage" "/O$Release" (Join-Path $Root 'installer/vector-studio.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Inno Setup assembly failed.' }
    $Installers=@(Get-ChildItem $Release -Filter '*.exe' -File)
    if ($Installers.Count -ne 1) { throw 'Expected exactly one installer.' }
    $Signature=Set-AuthenticodeSignature -FilePath $Installers[0].FullName -Certificate $Imported -HashAlgorithm SHA256 -TimestampServer 'http://timestamp.digicert.com'
    if ($Signature.Status -ne 'Valid') { throw 'Installer signature is invalid.' }
    $Attestation=[ordered]@{
      schema=1;kind='vector-authenticode-manual-release-gate'
      version=$Source.version
      unsignedManifestSha256=(Get-FileHash $Manifest -Algorithm SHA256).Hash.ToLowerInvariant()
      unsignedSourceVerified=$true
      signerThumbprint=$Imported.Thumbprint
      signedExecutableCount=$Targets.Count
      installerName=$Installers[0].Name
      installerSha256=(Get-FileHash $Installers[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
      installerSignature=(Get-AuthenticodeSignature $Installers[0].FullName).Status.ToString()
      cleanWindowsInstallVerified=$false
      windowsSmartScreenReputationCertified=$false
    }
    $Attestation | ConvertTo-Json -Depth 5 | Set-Content -Path (Join-Path $Output 'SIGNING_ATTESTATION.json') -Encoding utf8
    Write-Host 'Signed executable and installer Authenticode PASS. Clean machine installation not tested.'
} finally {
    if (Test-Path $CertFile) { Remove-Item $CertFile -Force }
    if ($Imported -and $Imported.Thumbprint) { Remove-Item ("Cert:\CurrentUser\My\"+$Imported.Thumbprint) -ErrorAction SilentlyContinue }
}
