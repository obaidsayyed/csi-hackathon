@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" call setup_windows.bat
if errorlevel 1 goto fail
if not defined R5_PORT set R5_PORT=8000
echo Open http://127.0.0.1:%R5_PORT%/docs after startup. Press Ctrl+C to stop.
".venv\Scripts\python.exe" -m r5
if errorlevel 1 goto fail
exit /b 0
:fail
echo See README.md for troubleshooting.
pause
exit /b 1
