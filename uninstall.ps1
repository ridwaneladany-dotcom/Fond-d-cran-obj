# Desinstalle : retire les raccourcis, arrete le serveur, remet l'ancien fond d'ecran. Tes donnees (data\) sont conservees.
$root = $PSScriptRoot
foreach ($p in @(
  (Join-Path ([Environment]::GetFolderPath('Startup')) 'Objectifs-serveur.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Objectifs.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'Objectifs.lnk'))) { Remove-Item $p -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server.js*' -and $_.CommandLine -like "*$root*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
$prev = Join-Path $root 'data\previous-wallpaper.txt'
if (Test-Path $prev) { & (Join-Path $root 'scripts\set-wallpaper.ps1') -Path (Get-Content $prev -Raw).Trim() }
"Desinstalle."
