@echo off
title Add Roots to this computer
cd /d "%~dp0"
echo.
echo  This puts a "Roots" icon on the desktop. It opens Roots
echo  in its own window, like an installed program. Nothing else is installed.
echo.
set "URL="
if exist "%~dp0address.txt" set /p URL=<"%~dp0address.txt"
if defined URL (
  echo  Address: %URL%
) else (
  echo  address.txt is empty, so type the Roots address below.
  echo  It is the address shown in the black Roots window on the server computer,
  echo  for example  http://192.168.1.25:8080  - or your cloud address, e.g.  https://flow.mk-roots.com
  echo  Tip: write it in address.txt once, and the other computers will not ask.
  echo.
  set /p URL= Address:
)
if not defined URL ( echo  No address given. & pause & exit /b 1 )
rem a bare "192.168.1.25:8080" also works: add http:// when it is missing
if /i not "%URL:~0,4%"=="http" set "URL=http://%URL%"
set "DIR=%LOCALAPPDATA%\MK Roots DentFlow"
if not exist "%DIR%" mkdir "%DIR%"
copy /y "%~dp0dentflow.ico" "%DIR%\dentflow.ico" >nul
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut($d+'\Roots.lnk'); $s.TargetPath='%EDGE%'; $s.Arguments='--app=%URL%'; $s.IconLocation='%DIR%\dentflow.ico'; $s.Description='Roots'; $s.Save(); if (-not (Test-Path -LiteralPath ($d+'\Roots.lnk') -PathType Leaf)) { exit 1 }; foreach ($o in @(($d+'\MK Roots DentFlow.lnk'),($d+'\MK Roots DentFlow.url'))) { if (Test-Path -LiteralPath $o -PathType Leaf) { Remove-Item -LiteralPath $o } }; exit 0"
) else (
  powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); Set-Content -Path ($d+'\Roots.url') -Value ('[InternetShortcut]'+[Environment]::NewLine+'URL=%URL%'+[Environment]::NewLine+'IconFile=%DIR%\dentflow.ico'+[Environment]::NewLine+'IconIndex=0'); if (-not (Test-Path -LiteralPath ($d+'\Roots.url') -PathType Leaf)) { exit 1 }; foreach ($o in @(($d+'\MK Roots DentFlow.lnk'),($d+'\MK Roots DentFlow.url'))) { if (Test-Path -LiteralPath $o -PathType Leaf) { Remove-Item -LiteralPath $o } }; exit 0"
)
echo.
echo  Done. Look for "Roots" on the desktop.
pause
