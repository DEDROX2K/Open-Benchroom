@echo off
rem Launches Open Benchroom with a visible console (useful for seeing logs).
cd /d "%~dp0"
node server\index.js --app
