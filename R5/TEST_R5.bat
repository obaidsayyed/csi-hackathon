@echo off
setlocal
cd /d "%~dp0backend"
call setup_windows.bat
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m pytest -q -W error tests ..\integration-tests
if errorlevel 1 goto fail
echo Backend and integration checks passed. See TESTING.md for browser and live checks.
pause
exit /b 0
:fail
echo Test run failed. Review the output above.
pause
exit /b 1
