# Adds Benchroom to the Start menu and Desktop.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist = Join-Path $here 'node_modules\electron\dist'
if (-not (Test-Path (Join-Path $dist 'electron.exe'))) {
  Write-Host 'Electron is not installed. Run "npm install" in this folder first.'
  exit 1
}
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $here 'scripts\brand-exe.ps1')
$exe = Join-Path $dist 'Benchroom.exe'
if (-not (Test-Path $exe)) { $exe = Join-Path $dist 'electron.exe' }
# The app writes the shortcuts itself: only so can they carry its Windows id (the taskbar then knows them as one).
$run = Start-Process -FilePath $exe -ArgumentList "`"$here`"", '--install-shortcuts' -Wait -PassThru
if ($run.ExitCode -eq 0) { Write-Host 'Benchroom is in the Start menu and on the Desktop.' }
else { Write-Host 'The shortcuts could not be made.' }
