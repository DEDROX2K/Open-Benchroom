' Launches Open Benchroom (the Electron app) with no console window.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
exe = here & "\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Then
  MsgBox "Electron is not installed yet." & vbCrLf & vbCrLf & "Open a terminal in" & vbCrLf & here & vbCrLf & "and run:  npm install", vbExclamation, "Open Benchroom"
  WScript.Quit 1
End If
extra = ""
For Each a In WScript.Arguments
  extra = extra & " """ & a & """"
Next
sh.Run """" & exe & """ """ & here & """" & extra, 1, False
