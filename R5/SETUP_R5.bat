@echo off
setlocal
cd /d "%~dp0backend"
call setup_windows.bat
if errorlevel 1 exit /b 1
exit /b 0
