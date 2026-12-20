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

# Barre des tâches : la fenêtre ouverte par Edge (--app=http://localhost:4747/) porte
# l'identifiant « MSEdge.localhost_/ ». On donne le même identifiant aux raccourcis :
# Windows les relie alors à la fenêtre, et l'épingle prend l'icône 1M et le nom Objectifs
# au lieu de ceux d'Edge.
$appId = 'MSEdge.localhost_/'
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class LnkId {
  [StructLayout(LayoutKind.Sequential, Pack=4)] struct PK { public Guid f; public uint p; }
  [StructLayout(LayoutKind.Explicit, Size=24)] struct PV { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPS { int GetCount(out uint c); int GetAt(uint i, out PK k); int GetValue(ref PK k, out PV v); int SetValue(ref PK k, ref PV v); int Commit(); }
  [ComImport, Guid("0000010b-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPF { void GetClassID(out Guid g); [PreserveSig] int IsDirty(); void Load([MarshalAs(UnmanagedType.LPWStr)] string f, uint m); void Save([MarshalAs(UnmanagedType.LPWStr)] string f, bool r); void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string f); void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string f); }
  public static void Set(string lnk, string id) {
    var o = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
    ((IPF)o).Load(lnk, 2);
    var k = new PK { f = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), p = 5 };
    var v = new PV { vt = 31, p = Marshal.StringToCoTaskMemUni(id) };
    var ps = (IPS)o;
    Marshal.ThrowExceptionForHR(ps.SetValue(ref k, ref v));
    Marshal.ThrowExceptionForHR(ps.Commit());
    ((IPF)o).Save(lnk, true);
    Marshal.FreeCoTaskMem(v.p);
    Marshal.ReleaseComObject(o);
  }
  public static string Get(string lnk) {
    var o = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
    ((IPF)o).Load(lnk, 0);
    var k = new PK { f = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), p = 5 };
    PV v; ((IPS)o).GetValue(ref k, out v);
    var s = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : null;
    Marshal.ReleaseComObject(o); return s;
  }
}
"@
foreach ($f in $found) {
  [LnkId]::Set($f, $appId)
  Write-Host "Barre des taches reliee ($([LnkId]::Get($f))) : $f"
}
