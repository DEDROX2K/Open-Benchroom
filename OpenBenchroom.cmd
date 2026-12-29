@echo off
rem Launches Benchroom with a visible console (useful for seeing logs).
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron is not installed. Run "npm install" in this folder first.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\brand-exe.ps1"
set "EXE=node_modules\electron\dist\electron.exe"
if exist "node_modules\electron\dist\Benchroom.exe" set "EXE=node_modules\electron\dist\Benchroom.exe"
"%EXE%" . %*
