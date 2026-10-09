@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem DentFlow 1.2 go-live, step 5: the verified backup before the update (spec 13.2 and 17.20).
rem Double-click it in the LIVE DentFlow folder (tools\backup-before-update.bat) after DentFlow has been closed.
rem It saves a checked copy of the database, the uploaded files, the branding and the 1.1 program files to
rem C:\DentFlow-backups\before-1.2-<yyyy-mm-dd-hhmm>\ and ends with BACKUP VERIFIED only when everything checked out.
rem DF_LIVE_PORT and DF_BACKUP_ROOT exist only for the automated tests. Leave them unset.
cd /d "%~dp0.."
set "DFT_LIVE=%CD%"
if "%DFT_LIVE:~-1%"=="\" set "DFT_LIVE=%DFT_LIVE:~0,-1%"
if not defined DF_LIVE_PORT set "DF_LIVE_PORT=8080"
if not defined DF_BACKUP_ROOT set "DF_BACKUP_ROOT=C:\DentFlow-backups"
if "%DF_BACKUP_ROOT:~-1%"=="\" set "DF_BACKUP_ROOT=%DF_BACKUP_ROOT:~0,-1%"
echo DentFlow backup before 1.2 - DentFlow folder "%DFT_LIVE%" - port %DF_LIVE_PORT% - backups in "%DF_BACKUP_ROOT%"
echo.
set "DFT_DBCHECK=%DFT_LIVE%\server-setup\dbcheck.js"
set "DFT_NOTE=%DFT_LIVE%\data\verified-backup-before-1.2.txt"

rem ---- the date and time for the folder name (to the minute) and for a set-aside note (to the second)
set "DFT_STAMP="
set "DFT_STAMPS="
for /f "tokens=1,2" %%T in ('powershell -NoProfile -Command "Get-Date -Format 'yyyy-MM-dd-HHmm yyyy-MM-dd-HHmmss'"') do (
  set "DFT_STAMP=%%T"
  set "DFT_STAMPS=%%U"
)
if not defined DFT_STAMPS (
  echo The date and time could not be read.
  goto notverified
)

rem An older note must never stand in for this backup. It is set aside first, before any check can refuse,
rem so only a fully verified run leaves a note behind. (1.1 ignores the note; 1.2 renames its own after the clean-up.)
if exist "%DFT_NOTE%" ren "%DFT_NOTE%" "verified-backup-before-1.2.replaced-%DFT_STAMPS%.txt"
if exist "%DFT_NOTE%" (
  echo The older data\verified-backup-before-1.2.txt could not be renamed. Remove it by hand, then run this again.
  goto notverified
)

rem ---- 1. DentFlow must be closed: nothing listens on the port, no node.exe runs this folder's server.js,
rem         and no program has the database open
echo Checking that DentFlow is closed...
powershell -NoProfile -Command "$port=[int]$env:DF_LIVE_PORT; $live=$env:DFT_LIVE; $why=@(); try { if (@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop).Count -gt 0) { $why+=('a program is listening on port '+$port) } } catch { if ([string]$_.FullyQualifiedErrorId -notlike 'CmdletizationQuery_NotFound*') { $why+=('port '+$port+' could not be checked, so DentFlow may still be running: '+$_.Exception.Message) } }; $me=($live+'\server.js').ToLowerInvariant(); try { foreach ($p in @(Get-CimInstance Win32_Process -Filter 'Name=''node.exe''' -ErrorAction Stop)) { $c=[string]$p.CommandLine; if ($c.Replace('/','\').ToLowerInvariant().Contains($me)) { $why+=('node.exe (process '+$p.ProcessId+') runs '+$live+'\server.js') } } } catch { $why+=('the running programs could not be checked: '+$_.Exception.Message) }; $db=$live+'\data\dentflow.db'; if (Test-Path -LiteralPath $db) { try { $f=[IO.File]::Open($db,'Open','Read','None'); $f.Close() } catch { $why+='data\dentflow.db is open in another program' } }; foreach ($w in $why) { Write-Output ('  - '+$w) }; if ($why.Count -gt 0) { exit 1 }; exit 0"
if errorlevel 1 goto running

rem ---- the tools and the data must be where this file expects them
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found on this computer.
  goto notverified
)
if not exist "%DFT_DBCHECK%" (
  echo server-setup\dbcheck.js is missing. Copy the tools and server-setup folders from the 1.2 package into this folder first.
  goto notverified
)
if not exist "%DFT_LIVE%\data\dentflow.db" (
  echo There is no data\dentflow.db here. Run this file from the tools folder inside the live DentFlow folder.
  goto notverified
)

rem ---- 2. free space (uploads + database + 1 GB), then the dated backup folder
echo Checking the free space...
powershell -NoProfile -Command "$data=Join-Path $env:DFT_LIVE 'data'; $need=[int64]1GB; foreach ($n in @('dentflow.db','dentflow.db-wal')) { $p=Join-Path $data $n; if (Test-Path -LiteralPath $p) { $need+=(Get-Item -LiteralPath $p).Length } }; foreach ($d in @('uploads','branding')) { $p=Join-Path $data $d; if (Test-Path -LiteralPath $p) { $s=(Get-ChildItem -LiteralPath $p -Recurse -File -Force | Measure-Object -Property Length -Sum).Sum; if ($s) { $need+=[int64]$s } } }; try { $root=[IO.Path]::GetPathRoot([IO.Path]::GetFullPath($env:DF_BACKUP_ROOT)); $free=(New-Object IO.DriveInfo $root).AvailableFreeSpace } catch { Write-Output ('  The free space for '+$env:DF_BACKUP_ROOT+' could not be measured; continuing.'); exit 0 }; Write-Output ('  Needed: '+[math]::Round($need/1GB,2)+' GB. Free on '+$root+': '+[math]::Round($free/1GB,2)+' GB.'); if ($free -lt $need) { Write-Output '  Not enough free space. Free some space on that drive, then run this again.'; exit 1 }; exit 0"
if errorlevel 1 goto notverified

set "DFT_DIR=%DF_BACKUP_ROOT%\before-1.2-%DFT_STAMP%"
if exist "%DFT_DIR%" (
  echo "%DFT_DIR%" already exists. Wait one minute, then run this again.
  goto notverified
)
mkdir "%DFT_DIR%"
if errorlevel 1 (
  echo The folder "%DFT_DIR%" could not be created.
  goto notverified
)
echo Backup folder: "%DFT_DIR%"

rem ---- 3. the database: a checked snapshot (the live files are only read) and its report
echo.
echo Saving the database (a checked copy)...
node "%DFT_DBCHECK%" snapshot "%DFT_LIVE%\data" "%DFT_DIR%\dentflow.db" --out "%DFT_DIR%\report.txt"
set "DFT_SNAP=%errorlevel%"

rem ---- 4. uploaded files and branding
set "DFT_COPYFAIL="
echo.
echo Copying the uploaded files and the branding...
call :copytree "%DFT_LIVE%\data\uploads" "%DFT_DIR%\uploads"
call :copytree "%DFT_LIVE%\data\branding" "%DFT_DIR%\branding"

rem ---- 5. the 1.1 program files: everything except data, data-*, tests
echo Copying the program files to code-1.1...
set "DFT_SRC=%DFT_LIVE%"
set "DFT_DST=%DFT_DIR%\code-1.1"
call :copyprogram

rem ---- 6. the verdict
echo.
if not "%DFT_SNAP%"=="0" goto notverified
if not exist "%DFT_DIR%\report.txt" goto notverified
findstr /b /c:"RESULT: OK" "%DFT_DIR%\report.txt" >nul
if errorlevel 1 goto notverified
if defined DFT_COPYFAIL goto notverified
set "DFT_SHA="
for /f "usebackq tokens=1,2" %%A in ("%DFT_DIR%\report.txt") do if "%%A"=="SHA256" set "DFT_SHA=%%B"
if not defined DFT_SHA goto notverified
set "DFT_WHEN=%DFT_STAMP%"
powershell -NoProfile -Command "$t=@('DentFlow: verified backup before the 1.2 update', ('Backup folder: '+$env:DFT_DIR), ('Made: '+(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')), ('Database copy SHA256: '+$env:DFT_SHA), 'DentFlow 1.2 uses this note once, for its one-time clean-up of old read notifications, and then renames it.') -join [Environment]::NewLine; [IO.File]::WriteAllText($env:DFT_NOTE, $t+[Environment]::NewLine, (New-Object Text.UTF8Encoding $false))"
if errorlevel 1 goto notverified
if not exist "%DFT_NOTE%" goto notverified
echo BACKUP VERIFIED
echo Everything is saved in "%DFT_DIR%".
echo.
pause
exit /b 0

:running
echo.
echo DentFlow is still running. Close it first (Ctrl+C, Y), then run this again.
echo If the reason above is "data\dentflow.db is open in another program" while DentFlow is closed, another program
echo (OneDrive, antivirus or backup software) may be holding the database: pause OneDrive, wait a minute, then run this again.
echo.
pause
exit /b 1

:notverified
echo.
node -e "console.log('BACKUP NOT VERIFIED \u2013 do not continue')" 2>nul || echo BACKUP NOT VERIFIED - do not continue
echo Start DentFlow 1.1 again with start.bat and call the builder.
echo.
pause
exit /b 1

rem ---- copytree <from> <to>: robocopy a folder; exit codes 8 and above are failures
:copytree
if not exist "%~1" (
  mkdir "%~2" 2>nul
  exit /b 0
)
robocopy "%~1" "%~2" /E /COPY:DAT /R:1 /W:1 /NP /NFL /NDL /NJH /NJS
if errorlevel 8 (
  echo   Copying "%~1" failed.
  set "DFT_COPYFAIL=1"
)
exit /b 0

rem ---- copyprogram: DFT_SRC to DFT_DST without data, data-* and tests (hidden folders included)
:copyprogram
robocopy "%DFT_SRC%" "%DFT_DST%" /COPY:DAT /R:1 /W:1 /NP /NFL /NDL /NJH /NJS
if errorlevel 8 (
  echo   Copying the files in "%DFT_SRC%" failed.
  set "DFT_COPYFAIL=1"
)
for /f "delims=" %%D in ('dir /b /a:d "%DFT_SRC%" 2^>nul') do call :copyprogramdir "%%D"
exit /b 0

:copyprogramdir
set "DFT_N=%~1"
if /i "%DFT_N%"=="data" exit /b 0
if /i "%DFT_N%"=="tests" exit /b 0
if /i "%DFT_N:~0,5%"=="data-" exit /b 0
call :copytree "%DFT_SRC%\%DFT_N%" "%DFT_DST%\%DFT_N%"
exit /b 0
