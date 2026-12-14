@echo off
setlocal
cd /d "%~dp0"
node reset.mjs
if errorlevel 1 pause
pause
