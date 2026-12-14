@echo off
setlocal
cd /d "%~dp0"
node web.mjs
if errorlevel 1 pause
