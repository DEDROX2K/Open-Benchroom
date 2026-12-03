# Adds Ezuthu to the Start menu and Desktop.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$shell = New-Object -ComObject WScript.Shell
$targets = @(
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'Ezuthu.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Ezuthu.lnk')
)
foreach ($t in $targets) {
  $s = $shell.CreateShortcut($t)
  $s.TargetPath = "$env:WINDIR\System32\wscript.exe"
  $s.Arguments = "`"$here\Ezuthu.vbs`""
  $s.WorkingDirectory = $here
  $s.Description = 'Ezuthu — a notebook that thinks both ways'
  $s.Save()
  Write-Host "Created $t"
}
