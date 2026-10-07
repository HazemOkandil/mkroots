@echo off
setlocal
title DentFlow setup
cd /d "%~dp0"
if not defined PORT set "PORT=8080"
echo.
echo  ===== DentFlow one-time setup =====
echo.

rem ---- 1. Node.js 22.13 or newer (installs or upgrades it with winget if needed)
call :nodeok
if not errorlevel 1 goto nodeready
where node >nul 2>nul
if errorlevel 1 (echo  Node.js is not on this computer yet. Installing it now...) else (echo  This computer has an old Node.js. DentFlow needs version 22.13 or newer. Upgrading it now...)
echo  If Windows asks "Do you want to allow this app to make changes?", click Yes.
echo.
where winget >nul 2>nul
if errorlevel 1 goto nowinget
winget upgrade --id OpenJS.NodeJS.LTS -e --silent --accept-source-agreements --accept-package-agreements >nul 2>nul
winget install --id OpenJS.NodeJS.LTS -e --silent --accept-source-agreements --accept-package-agreements
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call :nodeok
if not errorlevel 1 goto nodeready
echo.
echo  Node.js was installed, but this window cannot use it yet.
echo  Close this window and double-click install.bat once more.
echo  If you see this message again, install the LTS version from https://nodejs.org yourself.
pause
exit /b 1
:nowinget
echo  This Windows cannot install it automatically. Opening nodejs.org:
echo  install the LTS version with the default options, then run install.bat again.
start "" https://nodejs.org
pause
exit /b 1
:nodeready
for /f "tokens=*" %%v in ('node --version') do echo  Node.js version: %%v  ^(OK^)
echo.

rem ---- 2. Start DentFlow when this Windows user signs in (a shortcut in their Startup folder)
echo  Setting DentFlow to start each time you sign in to this computer...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\DentFlow.lnk'); $s.TargetPath='%~dp0start.bat'; $s.WorkingDirectory='%~dp0'; $s.Save()" >nul 2>nul && echo  Done. || echo  Could not create the startup shortcut - see README.md, section 7.
echo.

rem ---- 3. Firewall: let the office network reach port %PORT% (needs administrator rights, so Windows asks)
echo  Allowing your team to reach DentFlow through the Windows firewall...
echo  Windows will ask "Do you want to allow this app to make changes?" - click Yes.
set "FWCMD=netsh advfirewall firewall delete rule name=DentFlow >nul 2>nul & netsh advfirewall firewall add rule name=DentFlow dir=in action=allow protocol=TCP localport=%PORT% profile=private >nul"
net session >nul 2>nul
if errorlevel 1 (
  powershell -NoProfile -Command "try { Start-Process -FilePath cmd.exe -ArgumentList '/c %FWCMD%' -Verb RunAs -WindowStyle Hidden -Wait -ErrorAction Stop } catch { exit 1 }" >nul 2>nul
) else (
  cmd /c "%FWCMD%"
)
netsh advfirewall firewall show rule name=DentFlow >nul 2>nul
if errorlevel 1 (
  echo  The firewall was not changed ^(the Windows question was answered No, or this account is not an administrator^).
  echo  When Windows later asks about Node.js, tick "Private networks" and click "Allow access".
) else (
  echo  Done. Port %PORT% is open on private ^(office^) networks.
  echo  If others still cannot connect, make sure Windows calls this network "Private", not "Public".
)
echo.

rem ---- 4. Start
echo  Starting DentFlow. Keep this window open while people use the system.
echo  Sign in with  admin@dentflow.local  /  admin1234  and choose your own password.
echo.
start "" cmd /c "timeout /t 3 >nul & start "" http://localhost:%PORT%"
node --disable-warning=ExperimentalWarning server.js
pause
exit /b

rem ---- returns 0 when "node" exists and is version 22.13 or newer
:nodeok
where node >nul 2>nul || exit /b 1
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" >nul 2>nul
exit /b %errorlevel%
