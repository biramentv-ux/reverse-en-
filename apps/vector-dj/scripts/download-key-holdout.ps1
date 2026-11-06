$ErrorActionPreference='Stop'
$target=Join-Path (Get-Location) 'output/key-benchmark-giantsteps-holdout'
New-Item -ItemType Directory -Path $target -Force | Out-Null
$entries=Invoke-RestMethod 'https://api.github.com/repos/GiantSteps/giantsteps-key-dataset/contents/annotations/key?per_page=1000'
$selected=@($entries | Sort-Object name | Select-Object -Skip 12 -First 8)
$rows=@()
foreach($entry in $selected){
 $stem=$entry.name -replace '\.key$',''
 try{
  $key=(Invoke-RestMethod "https://raw.githubusercontent.com/GiantSteps/giantsteps-key-dataset/master/annotations/key/$stem.key" -TimeoutSec 20).Trim()
  $expected=(Invoke-RestMethod "https://raw.githubusercontent.com/GiantSteps/giantsteps-key-dataset/master/md5/$stem.md5" -TimeoutSec 20).Trim().ToLowerInvariant()
  $audio=Join-Path $target "$stem.mp3"
  Invoke-WebRequest -Uri "https://www.cp.jku.at/datasets/giantsteps/backup/$stem.mp3" -OutFile $audio -TimeoutSec 35
  $actual=(Get-FileHash -LiteralPath $audio -Algorithm MD5).Hash.ToLowerInvariant()
  $rows+=@{id=$stem;reference=$key;md5=$actual;expectedMd5=$expected;valid=($actual -eq $expected);file=$audio}
  Write-Output "$stem | $key | verified=$($actual -eq $expected)"
 }catch{$rows+=@{id=$stem;valid=$false;error=$_.Exception.Message};Write-Output "$stem | unavailable"}
}
$rows | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $target 'manifest.json') -Encoding UTF8
