# Met l'icône 1M sur les raccourcis de l'app Objectifs (Bureau + menu Démarrer).
# Met à jour les raccourcis existants, ou les crée s'il n'y en a pas.
$root = Split-Path -Parent $PSScriptRoot
$ico = Join-Path $root 'app\icone\objectifs-or.ico'
$vbs = Join-Path $root 'scripts\open-app.vbs'
$sh = New-Object -ComObject WScript.Shell
$places = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'))

$found = @()
foreach ($p in $places) {
  Get-ChildItem -Path $p -Filter '*.lnk' -ErrorAction SilentlyContinue | ForEach-Object {
    $l = $sh.CreateShortcut($_.FullName)
    if ($l.Arguments -like '*open-app.vbs*' -or $l.TargetPath -like '*open-app.vbs*' -or $_.BaseName -eq 'Objectifs') { $found += $_.FullName }
  }
}
if (-not $found) { $found = $places | ForEach-Object { Join-Path $_ 'Objectifs.lnk' } }

foreach ($f in $found) {
  $l = $sh.CreateShortcut($f)
  $l.TargetPath = "$env:SystemRoot\System32\wscript.exe"
  $l.Arguments = '"' + $vbs + '"'
  $l.WorkingDirectory = $root
  $l.IconLocation = "$ico,0"
  $l.Description = 'Objectifs - 1 000 000 EUR'
  if ($f.StartsWith([Environment]::GetFolderPath('Desktop')) -and -not $l.Hotkey) { $l.Hotkey = 'CTRL+ALT+O' }
  $l.Save()
  Write-Host "Icone 1M appliquee : $f"
}
