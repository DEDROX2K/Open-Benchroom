' Launches Open Benchroom with no console window.
' "wscript OpenBenchroom.vbs reconnect" restarts only the server, for a window that's already open.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
extra = ""
For Each a In WScript.Arguments
  extra = extra & " " & a
Next
sh.Run "node """ & here & "\server\index.js"" --app" & extra, 0, False
