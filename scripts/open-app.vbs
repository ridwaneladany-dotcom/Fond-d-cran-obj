' Ouvre la mini-app Objectifs (demarre le serveur si besoin).
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = root
sh.Run "node """ & root & "\server.js""", 0, False
WScript.Sleep 900
sh.Run "msedge --app=http://localhost:4747/ --window-size=1240,900", 1, False
