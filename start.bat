@echo off
setlocal
title DentFlow
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" >nul 2>nul
if errorlevel 1 goto oldnode
rem Never create a new, empty database here: a missing database means the data folder was lost or moved, and it must be
rem restored from a backup. (A brand-new installation is started once by install.bat, which creates the database.)
set "REQUIRE_EXISTING_DB=1"
if not defined DATA_DIR if not exist "%~dp0data\dentflow.db" (
  echo There is no DentFlow database in the data folder here, so DentFlow will not start.
  echo For a brand-new installation, double-click install.bat once instead. If DentFlow was already in use on
  echo this computer, do not continue: restore the data folder from your backup, or call the builder.
)
echo Starting DentFlow... keep this window open while people use the system.
node --disable-warning=ExperimentalWarning server.js
pause
exit /b

:nonode
echo Node.js is not installed on this computer.
echo Double-click install.bat, or download the LTS version from https://nodejs.org ,
echo install it, then run this file again.
pause
exit /b 1

:oldnode
for /f "tokens=*" %%v in ('node --version') do echo This computer has Node.js %%v, which is too old.
echo DentFlow needs Node.js 22.13 or newer. Double-click install.bat to upgrade it,
echo or download the LTS version from https://nodejs.org , then run this file again.
pause
exit /b 1
