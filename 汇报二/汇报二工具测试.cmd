@echo off
setlocal
cd /d "%~dp0"
node test.mjs
if errorlevel 1 pause
pause
