@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0"
if errorlevel 1 goto directory_error
node scripts/day3.mjs
set "leanproofResult=%errorlevel%"
echo(
if not "%leanproofResult%"=="0" goto verification_failed
echo [PASS] Day 3 verification completed. Logs: reports
goto finish
:verification_failed
echo [FAIL] Verification failed. Please keep the logs in reports.
:finish
popd
if /i not "%~1"=="--no-pause" pause
exit /b %leanproofResult%
:directory_error
echo [FAIL] Cannot open the project directory.
if /i not "%~1"=="--no-pause" pause
exit /b 2
