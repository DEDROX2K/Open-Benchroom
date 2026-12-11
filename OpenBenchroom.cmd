@echo off
rem Launches Open Benchroom with a visible console (useful for seeing logs).
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron is not installed. Run "npm install" in this folder first.
  pause
  exit /b 1
)
"node_modules\electron\dist\electron.exe" . %*
