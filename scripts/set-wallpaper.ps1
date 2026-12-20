param([Parameter(Mandatory = $true)][string]$Path)
# Applique l image comme fond d ecran (mode Remplir) sur tous les ecrans.
Add-Type -TypeDefinition @"
using System.Runtime.InteropServices;
public static class WallpaperApi {
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni);
}
"@
Set-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name WallpaperStyle -Value '10'
Set-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name TileWallpaper -Value '0'
# 20 = SPI_SETDESKWALLPAPER ; 3 = SPIF_UPDATEINIFILE | SPIF_SENDCHANGE
$r = [WallpaperApi]::SystemParametersInfo(20, 0, $Path, 3)
if ($r -eq 0) { Write-Error "SystemParametersInfo a echoue"; exit 1 }
