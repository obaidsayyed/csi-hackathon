@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" call setup_windows.bat
if errorlevel 1 goto fail
where docker.exe >nul 2>&1
if errorlevel 1 if exist "%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe" set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%PATH%"
where docker.exe >nul 2>&1
if errorlevel 1 if exist "%ProgramFiles%\Docker\Docker\resources\bin\docker.exe" set "PATH=%ProgramFiles%\Docker\Docker\resources\bin;%PATH%"
".venv\Scripts\python.exe" tools\demo_phase4.py %*
if errorlevel 1 goto fail
pause
exit /b 0
:fail
echo Phase 4 check failed. Read the messages above.
pause
exit /b 1
