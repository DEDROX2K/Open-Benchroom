' Launches Benchroom (the Electron app) with no console window.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
exe = here & "\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Then
  MsgBox "Electron is not installed yet." & vbCrLf & vbCrLf & "Open a terminal in" & vbCrLf & here & vbCrLf & "and run:  npm install", vbExclamation, "Benchroom"
  WScript.Quit 1
End If
' Benchroom.exe is Electron's program with our name and icon (scripts\brand-exe.ps1); made again when something changed.
ours = here & "\node_modules\electron\dist\Benchroom.exe"
stale = Not fso.FileExists(ours)
If Not stale Then
  For Each f In Array(exe, here & "\electron\icon.ico", here & "\package.json", here & "\scripts\brand-exe.ps1")
    If fso.GetFile(f).DateLastModified > fso.GetFile(ours).DateLastModified Then stale = True
  Next
End If
If stale Then sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & here & "\scripts\brand-exe.ps1""", 0, True
If fso.FileExists(ours) Then exe = ours
extra = ""
For Each a In WScript.Arguments
  extra = extra & " """ & a & """"
Next
sh.Run """" & exe & """ """ & here & """" & extra, 1, False
