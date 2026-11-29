# Authenticode release gate. Never vendors private keys or signs arbitrarily.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$Installer,
  [Parameter(Mandatory=$true)][string]$CertificateThumbprint,
  [Parameter(Mandatory=$true)][string]$OutputDir,
  [string]$SignToolPath = "",
  [string]$TimestampUrl = "https://timestamp.digicert.com"
)
$ErrorActionPreference='Stop'
$source=(Resolve-Path -LiteralPath $Installer -ErrorAction Stop).Path
$expectedName='\AVECTOR-DJ-Studio-[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?-Setup-UNSIGNED\.exe\z'
if (-not [regex]::IsMatch([IO.Path]::GetFileName($source),$expectedName,
    [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)) {
  throw 'Expected VECTOR versioned unsigned setup input, not an arbitrary executable.'
}
if (-not [regex]::IsMatch($CertificateThumbprint,'\A[0-9a-fA-F]{40}\z')) {
  throw 'Expected a 40-hex-digit code-signing certificate thumbprint.'
}
if (-not ($TimestampUrl -match '\Ahttps://[a-zA-Z0-9.-]+(?:/[a-zA-Z0-9/_?=.&%-]*)?\z')) {
  throw 'Expected a trusted HTTPS RFC3161 timestamp endpoint.'
}
if ([string]::IsNullOrWhiteSpace($SignToolPath)){
  $cmd=Get-Command signtool.exe -ErrorAction SilentlyContinue
  if ($cmd){$SignToolPath=$cmd.Source}
  else {throw 'Windows SDK SignTool is required, no unsigned fallback.'}
}
$signtool=(Resolve-Path -LiteralPath $SignToolPath -ErrorAction Stop).Path
$certificate=Get-ChildItem Cert:\CurrentUser\My | Where-Object {
  $_.Thumbprint -eq $CertificateThumbprint.ToUpperInvariant()
} | Select-Object -First 1
if (-not $certificate -or -not $certificate.HasPrivateKey) {
  throw 'No usable private-key certificate in CurrentUser\My.'
}
$now=Get-Date
if ($certificate.NotBefore -gt $now -or $certificate.NotAfter -lt $now) {
  throw 'Certificate is not valid at signing time.'
}
$eku=@($certificate.EnhancedKeyUsageList | ForEach-Object { $_.ObjectId })
if ($eku -notcontains '1.3.6.1.5.5.7.3.3') {
  throw 'Certificate is not explicitly authorized for Code Signing EKU.'
}
$directory=[IO.Path]::GetFullPath($OutputDir)
if ($directory.TrimEnd('\') -eq ([IO.Path]::GetDirectoryName($source)).TrimEnd('\')) {
  throw 'Signed output must be separate from unsigned input.'
}
New-Item -Path $directory -ItemType Directory -Force | Out-Null
$name=([IO.Path]::GetFileName($source)).Replace('-UNSIGNED.exe','-SIGNED.exe')
$target=Join-Path $directory $name
$manifest=Join-Path $directory 'signed-installer-manifest.json'
if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath $manifest)) {
  throw 'Refusing to overwrite a signed release or manifest.'
}
Copy-Item -LiteralPath $source -Destination $target -ErrorAction Stop
try {
  & $signtool sign /sha1 $CertificateThumbprint /fd SHA256 /tr $TimestampUrl /td SHA256 $target
  if($LASTEXITCODE -ne 0){throw 'SignTool signing failed.'}
  & $signtool verify /pa /all $target
  if($LASTEXITCODE -ne 0){throw 'SignTool trust verification failed.'}
  $sig=Get-AuthenticodeSignature -LiteralPath $target
  if($sig.Status -ne 'Valid'){throw "Invalid Authenticode signature: $($sig.Status)"}
  if($sig.SignerCertificate.Thumbprint -ne $CertificateThumbprint.ToUpperInvariant()) {
    throw 'Wrong signer certificate.'
  }
  if (-not $sig.TimeStamperCertificate) {
    throw 'No verified RFC3161 timestamp on the installer.'
  }
  $record=[ordered]@{
    schema='vector-signed-installer-v1'
    filename=$name
    sha256=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
    signer_thumbprint=$sig.SignerCertificate.Thumbprint
    unsigned_sha256=(Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
    verified_utc=(Get-Date).ToUniversalTime().ToString('o')
    signature_status=$sig.Status.ToString()
    physical_device_verified=$false
  }
  $record | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $manifest -Encoding UTF8
  Write-Host 'SIGNED AND VERIFIED:' $name
}
catch {
  Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
  throw
}
