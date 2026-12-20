# Installe le fond d'ecran vivant : demarrage auto + raccourci Ctrl+Alt+O + lancement.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'
$sh = New-Object -ComObject WScript.Shell

# memorise le fond d'ecran actuel pour pouvoir le remettre (uninstall.ps1)
New-Item -ItemType Directory -Force -Path (Join-Path $root 'data') | Out-Null
$prevFile = Join-Path $root 'data\previous-wallpaper.txt'
if (-not (Test-Path $prevFile)) { (Get-ItemProperty 'HKCU:\Control Panel\Desktop').WallPaper | Set-Content -Encoding UTF8 $prevFile }

function New-Shortcut($path, $vbs, $hotkey) {
  $s = $sh.CreateShortcut($path)
  $s.TargetPath = $wscript
  $s.Arguments = '"' + (Join-Path $root $vbs) + '"'
  $s.WorkingDirectory = $root
  $s.IconLocation = "$env:WINDIR\System32\shell32.dll,43"
  if ($hotkey) { $s.Hotkey = $hotkey }
  $s.Save()
}

$startup = [Environment]::GetFolderPath('Startup')
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
New-Shortcut (Join-Path $startup 'Objectifs-serveur.lnk') 'scripts\start-server.vbs' $null
New-Shortcut (Join-Path $desktop 'Objectifs.lnk') 'scripts\open-app.vbs' 'Ctrl+Alt+O'
New-Shortcut (Join-Path $programs 'Objectifs.lnk') 'scripts\open-app.vbs' $null

# demarre le serveur maintenant (il applique le fond d'ecran tout de suite)
Start-Process $wscript -ArgumentList ('"' + (Join-Path $root 'scripts\start-server.vbs') + '"')
Start-Sleep -Seconds 8
try { $st = Invoke-RestMethod http://localhost:4747/api/status; "Serveur OK - dernier rendu : $($st.lastRender) $($st.error)" } catch { "Serveur pas encore pret : $_" }
"Installe. Raccourcis : Bureau > Objectifs (Ctrl+Alt+O), menu Demarrer > Objectifs, demarrage auto a l'ouverture de session."
