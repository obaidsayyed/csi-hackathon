@echo off
setlocal
cd /d "%~dp0"
set "R5_WHEELHOUSE=%~dp0atlas-wheels"
if not exist "%R5_WHEELHOUSE%\SHA256SUMS" goto fail
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $dir=$env:R5_WHEELHOUSE; $manifest=Get-Content -LiteralPath (Join-Path $dir 'SHA256SUMS'); if (@(Get-ChildItem -LiteralPath $dir -Filter '*.whl' -File).Count -ne $manifest.Count) {exit 1}; foreach ($row in $manifest) {$pair=$row -split '  ',2; if ((Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $dir $pair[1])).Hash -ne $pair[0]) {exit 1}}"
if errorlevel 1 goto fail
echo Atlas offline wheels selected. Upload Atlas-Review-v2.zip from this folder.
call "%~dp0START_ULTRON_X.bat"
exit /b %errorlevel%
:fail
echo Cannot verify Atlas wheels. Extract the complete package and check PowerShell availability.
pause
exit /b 1
