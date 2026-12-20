# Vérifie l'installation : démarrage automatique, raccourcis, serveur.
$sh = New-Object -ComObject WScript.Shell
$startup = [Environment]::GetFolderPath('Startup')
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
foreach ($f in @((Join-Path $startup 'Objectifs-serveur.lnk'), (Join-Path $desktop 'Objectifs.lnk'), (Join-Path $programs 'Objectifs.lnk'))) {
  if (Test-Path $f) { $l = $sh.CreateShortcut($f); Write-Host "OK  $f  -> $($l.Arguments)  touche: $($l.Hotkey)" } else { Write-Host "ABSENT  $f" }
}
# un seul raccourci clavier : celui du Bureau
$p = Join-Path $programs 'Objectifs.lnk'
if (Test-Path $p) { $l = $sh.CreateShortcut($p); if ($l.Hotkey) { $l.Hotkey = ''; $l.Save(); Write-Host 'Raccourci clavier en double retiré du menu Démarrer' } }
try { $st = Invoke-RestMethod http://localhost:4747/api/status; Write-Host "Serveur actif - dernier rendu : $($st.lastRender)" } catch { Write-Host 'Serveur arrêté' }
