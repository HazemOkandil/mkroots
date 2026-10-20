@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem DentFlow 1.2 go-live, step 8 (and after a rollback): check the data after the update (spec 13.2, 13.4 and 17.20).
rem Double-click it in the live DentFlow folder (tools\check-after-update.bat). DentFlow may be running: the database is only read.
rem It checks the data (RESULT: OK) and compares it with the newest C:\DentFlow-backups\before-1.2-*\report.txt.
rem Notifications, settings, sessions, sign-ins, activity and "Seen by" records (item_views) and the reference lists 1.6 fills at its first start (inst_categories, stage_templates, stage_template_items) are allowed to differ. The last line is ALL SAME or DIFFERENCES: ...
rem DF_BACKUP_ROOT exists only for the automated tests. Leave it unset.
cd /d "%~dp0.."
set "DFT_LIVE=%CD%"
if "%DFT_LIVE:~-1%"=="\" set "DFT_LIVE=%DFT_LIVE:~0,-1%"
if not defined DF_BACKUP_ROOT set "DF_BACKUP_ROOT=C:\DentFlow-backups"
if "%DF_BACKUP_ROOT:~-1%"=="\" set "DF_BACKUP_ROOT=%DF_BACKUP_ROOT:~0,-1%"
echo Roots check after the update - Roots folder "%DFT_LIVE%" - backups in "%DF_BACKUP_ROOT%"
echo.
set "DFT_DBCHECK=%DFT_LIVE%\server-setup\dbcheck.js"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found on this computer.
  goto failed
)
if not exist "%DFT_DBCHECK%" (
  echo server-setup\dbcheck.js is missing from this folder.
  goto failed
)
if not exist "%DFT_LIVE%\data\dentflow.db" (
  echo There is no data\dentflow.db here. Run this file from the tools folder inside the live Roots folder.
  goto failed
)

rem ---- the newest backup report
set "DFT_BK="
for /f "delims=" %%D in ('dir /b /a:d /o:-n "%DF_BACKUP_ROOT%\before-1.2-*" 2^>nul') do if not defined DFT_BK if exist "%DF_BACKUP_ROOT%\%%D\report.txt" set "DFT_BK=%DF_BACKUP_ROOT%\%%D"

rem ---- 1. the data check, written by dbcheck itself to a file in the temp folder
set "DFT_STAMP="
for /f "delims=" %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd-HHmmss"') do set "DFT_STAMP=%%T"
set "DFT_AFTER=%TEMP%\dentflow-after-update-%DFT_STAMP%.txt"
echo Checking the data (read only)...
node "%DFT_DBCHECK%" report "%DFT_LIVE%\data" --out "%DFT_AFTER%"
set "DFT_REP=%errorlevel%"
if not exist "%DFT_AFTER%" (
  echo The data check could not run.
  goto failed
)
echo.
echo Data check, saved in "%DFT_AFTER%":
findstr /b /c:"RESULT:" "%DFT_AFTER%"

rem ---- 2. the comparison with the go-live backup
echo.
if not defined DFT_BK (
  echo No backup report was found in "%DF_BACKUP_ROOT%\before-1.2-*\report.txt", so there is nothing to compare with.
  goto failed
)
echo Compared with the backup "%DFT_BK%":
node "%DFT_DBCHECK%" compare "%DFT_BK%\report.txt" "%DFT_AFTER%" --ignore notifications,settings,sessions,logins,activity,item_views,inst_categories,stage_templates,stage_template_items
set "DFT_CMP=%errorlevel%"
echo.
if not "%DFT_REP%"=="0" goto failed
if not "%DFT_CMP%"=="0" goto failed
pause
exit /b 0

:failed
echo Differences found, or the check could not finish (see the lines above).
echo - On the update evening: close Roots, do not let staff in, and call the builder.
echo - During a rollback to 1.1 (R1): differences are expected, because staff have worked since the update.
echo   Only "RESULT: OK" in the data check matters then. If it says PROBLEM, call the builder.
echo.
pause
exit /b 1
