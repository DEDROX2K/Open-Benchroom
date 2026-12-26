# Adds Benchroom to the Start menu and Desktop.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$shell = New-Object -ComObject WScript.Shell
$targets = @(
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'Benchroom.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Benchroom.lnk')
)
foreach ($t in $targets) {
  $s = $shell.CreateShortcut($t)
  $s.TargetPath = "$env:WINDIR\System32\wscript.exe"
  $s.Arguments = "`"$here\OpenBenchroom.vbs`""
  $s.WorkingDirectory = $here
  $s.IconLocation = "$here\electron\icon.ico"
  $s.Description = 'Benchroom — a notebook that thinks both ways'
  $s.Save()
  Write-Host "Created $t"
}
