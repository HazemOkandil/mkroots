@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem DentFlow 1.2: make a TEST COPY of the live data next to the live system (spec 17.20, steps 1-5).
rem Double-click it in the EXTRACTED 1.2 package (Downloads\dentflow-1.2\tools\make-test-copy.bat), never in the live folder.
rem The live DentFlow may keep running: its database is only read. The test copy can never send email or write backups.
rem It builds a fresh C:\DentFlow-test (an older one is first renamed C:\DentFlow-test-<yyyy-mm-dd-hhmm>) with:
rem   data\ (a checked, neutralised copy of the live data), code-1.1\, code-1.2\, start-test-1.2.bat and start-test-1.1.bat.
rem DF_LIVE_DIR, DF_TEST_ROOT and DF_ASSUME_YES exist only for the automated tests. Leave them unset.
cd /d "%~dp0.."
set "DFT_PKG=%CD%"
if "%DFT_PKG:~-1%"=="\" set "DFT_PKG=%DFT_PKG:~0,-1%"
if not defined DF_TEST_ROOT set "DF_TEST_ROOT=C:\DentFlow-test"
if "%DF_TEST_ROOT:~-1%"=="\" set "DF_TEST_ROOT=%DF_TEST_ROOT:~0,-1%"
set "DFT_LIVE=%DF_LIVE_DIR%"
if not defined DFT_LIVE set "DFT_LIVE=C:\Users\MK\Desktop\dentflow"
echo DentFlow test copy - this 1.2 package "%DFT_PKG%" - live folder "%DFT_LIVE%" - test copy "%DF_TEST_ROOT%"
echo.

rem ---- 1. which live folder (Enter keeps the default)
if "%DF_ASSUME_YES%"=="1" goto havelive
set "DFT_ANS="
set /p "DFT_ANS=Live DentFlow folder [%DFT_LIVE%]: "
if defined DFT_ANS set "DFT_LIVE=%DFT_ANS%"
set "DFT_LIVE=%DFT_LIVE:"=%"
:havelive
if "%DFT_LIVE:~-1%"=="\" set "DFT_LIVE=%DFT_LIVE:~0,-1%"
echo Live folder: "%DFT_LIVE%"
set "DFT_DBCHECK=%DFT_PKG%\server-setup\dbcheck.js"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found on this computer.
  goto failed
)
if not exist "%DFT_DBCHECK%" (
  echo server-setup\dbcheck.js is missing. Run this file from the tools folder of the extracted 1.2 package.
  goto failed
)
if not exist "%DFT_LIVE%\server.js" (
  echo "%DFT_LIVE%" is not a DentFlow folder: there is no server.js in it.
  goto failed
)
if not exist "%DFT_LIVE%\data\dentflow.db" (
  echo There is no data\dentflow.db in "%DFT_LIVE%".
  goto failed
)
powershell -NoProfile -Command "$f={param($x) [IO.Path]::GetFullPath($x).TrimEnd('\')+'\'}; $l=& $f $env:DFT_LIVE; $t=& $f $env:DF_TEST_ROOT; $p=& $f $env:DFT_PKG; if ($l -eq $p) { Write-Output '  This is the live folder. Run make-test-copy from the extracted 1.2 package instead.'; exit 1 }; if ($t.StartsWith($l,'OrdinalIgnoreCase') -or $l.StartsWith($t,'OrdinalIgnoreCase')) { Write-Output '  The test copy folder must be outside the live DentFlow folder.'; exit 1 }; if ($t.StartsWith($p,'OrdinalIgnoreCase') -or $p.StartsWith($t,'OrdinalIgnoreCase')) { Write-Output '  The test copy folder must be outside this 1.2 package.'; exit 1 }; exit 0"
if errorlevel 1 goto failed

rem ---- a fresh test folder: an existing one is renamed, never deleted
set "DFT_STAMP="
for /f "delims=" %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd-HHmm"') do set "DFT_STAMP=%%T"
if not defined DFT_STAMP (
  echo The date and time could not be read.
  goto failed
)
if not exist "%DF_TEST_ROOT%" goto fresh
set "DFT_OLD=%DF_TEST_ROOT%-%DFT_STAMP%"
if exist "%DFT_OLD%" (
  echo "%DFT_OLD%" already exists. Wait one minute, then run this again.
  goto failed
)
move "%DF_TEST_ROOT%" "%DFT_OLD%" >nul
if errorlevel 1 (
  echo The old test copy could not be renamed. If it is still running, close its window first.
  goto failed
)
echo The previous test copy was renamed to "%DFT_OLD%".
:fresh
mkdir "%DF_TEST_ROOT%\data"
if errorlevel 1 (
  echo The folder "%DF_TEST_ROOT%\data" could not be created.
  goto failed
)

rem ---- 2. a checked snapshot of the live database, then neutralise the copy (no email, no backups, no public address)
echo.
echo Copying the live database (it is only read)...
node "%DFT_DBCHECK%" snapshot "%DFT_LIVE%\data" "%DF_TEST_ROOT%\data\dentflow.db" --out "%DF_TEST_ROOT%\snapshot-report.txt"
set "DFT_SNAP=%errorlevel%"
if not exist "%DF_TEST_ROOT%\data\dentflow.db" (
  echo The database could not be copied.
  goto failed
)
echo.
echo Switching off email, backups and the public address in the copy...
node "%DFT_DBCHECK%" neutralise "%DF_TEST_ROOT%\data\dentflow.db" "%DF_TEST_ROOT%\snapshot-report.txt"
if errorlevel 1 goto notneutral
if not "%DFT_SNAP%"=="0" (
  echo.
  echo NOTE: the check of the live data did not say RESULT: OK - see the lines above. The test copy will not start until
  echo this is understood. Call the builder.
)

rem ---- 3. uploads and branding, after a question
echo.
powershell -NoProfile -Command "$data=Join-Path $env:DFT_LIVE 'data'; $size=[int64]0; $count=0; foreach ($d in @('uploads','branding')) { $p=Join-Path $data $d; if (Test-Path -LiteralPath $p) { $m=Get-ChildItem -LiteralPath $p -Recurse -File -Force | Measure-Object -Property Length -Sum; if ($m.Sum) { $size+=[int64]$m.Sum }; $count+=$m.Count } }; $db=(Get-Item -LiteralPath (Join-Path $data 'dentflow.db')).Length; if ($size -ge 1GB) { $shown=''+[math]::Round($size/1GB,2)+' GB' } else { $shown=''+[math]::Round($size/1MB,1)+' MB' }; Write-Output ('Uploaded files and branding to copy: '+$count+' files, '+$shown+'.'); try { $root=[IO.Path]::GetPathRoot([IO.Path]::GetFullPath($env:DF_TEST_ROOT)); $free=(New-Object IO.DriveInfo $root).AvailableFreeSpace } catch { exit 0 }; Write-Output ('Free on '+$root+': '+[math]::Round($free/1GB,2)+' GB.'); if ($free -lt ($size+$db+1GB)) { Write-Output 'Not enough free space for them (plus 1 GB to spare).'; exit 1 }; exit 0"
if errorlevel 1 goto failed
if "%DF_ASSUME_YES%"=="1" goto copyfiles
set "DFT_ANS="
set /p "DFT_ANS=Copy them now? Y = yes, N = stop here: "
if /i not "%DFT_ANS%"=="Y" goto stopped
:copyfiles
set "DFT_COPYFAIL="
echo Copying the uploaded files and the branding...
call :copytree "%DFT_LIVE%\data\uploads" "%DF_TEST_ROOT%\data\uploads"
call :copytree "%DFT_LIVE%\data\branding" "%DF_TEST_ROOT%\data\branding"

rem ---- 4. the program files: live 1.1 to code-1.1, this package to code-1.2; the verified-backup note into the test data
echo Copying the 1.1 program files to code-1.1...
set "DFT_SRC=%DFT_LIVE%"
set "DFT_DST=%DF_TEST_ROOT%\code-1.1"
call :copyprogram
echo Copying this 1.2 package to code-1.2...
set "DFT_SRC=%DFT_PKG%"
set "DFT_DST=%DF_TEST_ROOT%\code-1.2"
call :copyprogram
if defined DFT_COPYFAIL goto failed
powershell -NoProfile -Command "$t=@('DentFlow TEST COPY: verified-backup note, written by make-test-copy so the one-time clean-up of old read notifications also runs on the test copy.', ('Copied from: '+$env:DFT_LIVE), ('Made: '+(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))) -join [Environment]::NewLine; [IO.File]::WriteAllText((Join-Path $env:DF_TEST_ROOT 'data\verified-backup-before-1.2.txt'), $t+[Environment]::NewLine, (New-Object Text.UTF8Encoding $false))"
if errorlevel 1 goto failed

rem ---- 5. the two start files
call :writestart 1.2
call :writestart 1.1
if not exist "%DF_TEST_ROOT%\start-test-1.2.bat" goto failed
if not exist "%DF_TEST_ROOT%\start-test-1.1.bat" goto failed
if not "%DFT_SNAP%"=="0" goto notusable

echo.
echo TEST COPY READY in "%DF_TEST_ROOT%".
echo Double-click start-test-1.2.bat there, then open http://127.0.0.1:8091 on this computer.
echo It shows a TEST COPY strip on every page. It sends no email and makes no backups.
echo.
pause
exit /b 0

:notneutral
rem never leave a copy that still has the live email and backup settings where a start file could pick it up
ren "%DF_TEST_ROOT%\data\dentflow.db" "dentflow.db.not-neutralised" 2>nul
if exist "%DF_TEST_ROOT%\data\dentflow.db" (
  echo WARNING: the copy could not be neutralised AND could not be renamed. It may still hold the live email and backup
  echo settings. Do not start anything from "%DF_TEST_ROOT%". Delete that folder by hand and call the builder.
  goto failed
)
echo The copy could not be neutralised, so it was renamed dentflow.db.not-neutralised and no start files were made.
goto failed

:notusable
echo.
echo TEST COPY NOT USABLE: the check of the live data did not say RESULT: OK (see the lines above).
echo The files were copied to "%DF_TEST_ROOT%", but its start files will refuse to start DentFlow.
echo Do not continue with the update. Call the builder.
echo.
pause
exit /b 1

:stopped
echo Stopped. The test copy in "%DF_TEST_ROOT%" is not finished. Run this again to make a fresh one.
echo.
pause
exit /b 1

:failed
echo.
echo TEST COPY NOT MADE. Nothing in the live folder was changed.
echo.
pause
exit /b 1

rem ---- writestart <1.2 or 1.1>: the start file of one version. Both check the test data with the 1.2 dbcheck first.
:writestart
set "DFT_F=%DF_TEST_ROOT%\start-test-%~1.bat"
> "%DFT_F%" echo @echo off
>>"%DFT_F%" echo setlocal
>>"%DFT_F%" echo rem DentFlow TEST COPY, version %~1. Made by tools\make-test-copy.bat. Port 8091, this computer only.
>>"%DFT_F%" echo title DentFlow TEST COPY %~1 - http://127.0.0.1:8091
>>"%DFT_F%" echo cd /d "%%~dp0"
>>"%DFT_F%" echo set "DATA_DIR=%%~dp0data"
>>"%DFT_F%" echo set "PORT=8091"
>>"%DFT_F%" echo set "HOST=127.0.0.1"
>>"%DFT_F%" echo set "SESSION_COOKIE=dfsession_test"
>>"%DFT_F%" echo set "DENTFLOW_TEST=1"
>>"%DFT_F%" echo set "REQUIRE_EXISTING_DB=1"
>>"%DFT_F%" echo echo Checking the test data...
>>"%DFT_F%" echo node "%%~dp0code-1.2\server-setup\dbcheck.js" report "%%DATA_DIR%%" --out "%%~dp0data-check-%~1.txt"
>>"%DFT_F%" echo if errorlevel 1 goto problem
>>"%DFT_F%" echo findstr /b /c:"RESULT: OK" "%%~dp0data-check-%~1.txt" ^>nul
>>"%DFT_F%" echo if errorlevel 1 goto problem
>>"%DFT_F%" echo echo DATA CHECK OK
>>"%DFT_F%" echo if "%%DF_CHECK_ONLY%%"=="1" exit /b 0
>>"%DFT_F%" echo echo Starting the TEST COPY of DentFlow %~1. Open http://127.0.0.1:8091 and keep this window open while you test.
>>"%DFT_F%" echo node --disable-warning=ExperimentalWarning code-%~1\server.js
>>"%DFT_F%" echo pause
>>"%DFT_F%" echo exit /b
>>"%DFT_F%" echo :problem
>>"%DFT_F%" echo echo.
>>"%DFT_F%" echo echo The test data did not pass its check (see the lines above). DentFlow was not started.
>>"%DFT_F%" echo echo Make a fresh test copy with tools\make-test-copy.bat, or call the builder.
>>"%DFT_F%" echo if "%%DF_CHECK_ONLY%%"=="1" exit /b 1
>>"%DFT_F%" echo pause
>>"%DFT_F%" echo exit /b 1
exit /b 0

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

rem ---- copyprogram: DFT_SRC to DFT_DST without data, data-*, tests, dist, node_modules or .git (hidden folders included)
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
if /i "%DFT_N%"=="dist" exit /b 0
if /i "%DFT_N%"=="node_modules" exit /b 0
if /i "%DFT_N%"==".git" exit /b 0
if /i "%DFT_N:~0,5%"=="data-" exit /b 0
call :copytree "%DFT_SRC%\%DFT_N%" "%DFT_DST%\%DFT_N%"
exit /b 0
