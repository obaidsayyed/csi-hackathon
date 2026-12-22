@echo off
setlocal
cd /d "%~dp0backend"
call setup_windows.bat
if errorlevel 1 goto fail
where docker.exe >nul 2>&1
if errorlevel 1 if exist "%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe" set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%PATH%"
where docker.exe >nul 2>&1
if errorlevel 1 if exist "%ProgramFiles%\Docker\Docker\resources\bin\docker.exe" set "PATH=%ProgramFiles%\Docker\Docker\resources\bin;%PATH%"
".venv\Scripts\python.exe" launch.py
if errorlevel 1 goto fail
exit /b 0
:fail
echo Ultron X could not start. Check Python 3.12 x64 and the port. See QUICK_START_WINDOWS.md.
pause
exit /b 1
