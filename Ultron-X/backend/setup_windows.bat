@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" goto install
py -3.12 -m venv .venv
if errorlevel 1 python -m venv .venv
if errorlevel 1 goto fail
:install
".venv\Scripts\python.exe" tools\check_install.py
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m pip --isolated --disable-pip-version-check install --no-index --only-binary=:all: --find-links=wheels\cp312 -r requirements.txt
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m pip check
if errorlevel 1 goto fail
echo Setup complete.
exit /b 0
:fail
echo Install Python 3.12 x64 or see README.md for manual setup.
exit /b 1
