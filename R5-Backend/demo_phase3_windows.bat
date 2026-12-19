@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" call setup_windows.bat
if errorlevel 1 goto fail
".venv\Scripts\python.exe" tools\demo_phase3.py
if errorlevel 1 goto fail
pause
exit /b 0
:fail
echo Demo failed. Review the output above.
pause
exit /b 1
