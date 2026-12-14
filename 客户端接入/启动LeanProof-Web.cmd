@echo off
setlocal
cd /d "%~dp0.."
node "%~dp0start-web.mjs" %*
set "leanproofExitCode=%ERRORLEVEL%"
if not "%leanproofExitCode%"=="0" pause
exit /b %leanproofExitCode%
