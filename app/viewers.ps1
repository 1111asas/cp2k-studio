$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$paths=[Collections.Generic.List[string]]::new()
function Add-Viewer([string]$p) {
  if(!$p){return}
  $p=[Environment]::ExpandEnvironmentVariables($p.Trim('"') -replace ',\d+$','').Trim('"')
  if($p -match '^[A-Za-z]:[\\/]' -and $p -match '[\\/](vmd|ovito)\.exe$' -and (Test-Path -LiteralPath $p -PathType Leaf)){$paths.Add($p)}
}
function Find-ViewerInFolder([string]$d) {
  if(!$d -or $d -notmatch '^[A-Za-z]:[\\/]'){return}
  foreach($name in 'vmd.exe','ovito.exe','bin\ovito.exe','bin\vmd.exe'){Add-Viewer (Join-Path $d $name)}
}
foreach($name in 'vmd.exe','ovito.exe'){
  Get-Command $name -CommandType Application -All | ForEach-Object { Add-Viewer $_.Source }
  foreach($hive in 'HKLM:','HKCU:'){
    Add-Viewer (Get-Item "$hive\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$name").GetValue('')
  }
}
foreach($key in 'HKLM:\SOFTWARE','HKCU:\SOFTWARE','HKLM:\SOFTWARE\WOW6432Node'){
  Get-ItemProperty "$key\Microsoft\Windows\CurrentVersion\Uninstall\*" | Where-Object { $_.DisplayName -match '^(VMD|OVITO)' } | ForEach-Object {
    Add-Viewer $_.DisplayIcon
    Find-ViewerInFolder $_.InstallLocation
    if($_.UninstallString -match '^"([^"]+\.exe)"'){Find-ViewerInFolder (Split-Path -Parent $Matches[1])}
  }
}
$w=New-Object -ComObject WScript.Shell
foreach($folder in 'CommonPrograms','Programs','DesktopDirectory','CommonDesktopDirectory'){
  $d=[Environment]::GetFolderPath($folder)
  if(!$d){continue}
  Get-ChildItem -LiteralPath $d -Filter '*.lnk' -File -Recurse | Where-Object { $_.Name -match 'VMD|OVITO' } | ForEach-Object {
    $s=$w.CreateShortcut($_.FullName)
    Add-Viewer $s.TargetPath
    Find-ViewerInFolder $s.WorkingDirectory
  }
}
Find-ViewerInFolder $env:VMDDIR
foreach($root in @($env:ProgramFiles,[Environment]::GetFolderPath('ProgramFilesX86'),"$env:LOCALAPPDATA\Programs")){
  Get-ChildItem -LiteralPath $root -Directory | Where-Object { $_.Name -match '^(VMD|OVITO|University of Illinois)' } | ForEach-Object {
    Find-ViewerInFolder $_.FullName
    Get-ChildItem -LiteralPath $_.FullName -Directory | Where-Object { $_.Name -match '^(VMD|OVITO)' } | ForEach-Object {Find-ViewerInFolder $_.FullName}
  }
}
[Console]::Write((ConvertTo-Json -InputObject @($paths|Sort-Object -Unique) -Compress))
