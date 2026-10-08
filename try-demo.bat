@echo off
setlocal
title DentFlow DEMO (sample data) - http://127.0.0.1:8090
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto badnode
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" >nul 2>nul
if errorlevel 1 goto badnode
echo This runs DentFlow with sample projects and demo users, in a separate "data-demo" folder.
echo Your real data folder is not touched.
echo.
echo The demo uses port 8090, so it can run next to your real DentFlow (port 8080).
echo Open  http://127.0.0.1:8090  and sign in as  ceo@dentflow.local  /  demo1234
echo.
set "DATA_DIR=data-demo"
set "PORT=8090"
set "HOST=127.0.0.1"
start "" cmd /c "timeout /t 3 >nul & start "" http://127.0.0.1:8090"
node --disable-warning=ExperimentalWarning server.js --demo
pause
exit /b

:badnode
echo DentFlow needs Node.js 22.13 or newer, and this computer does not have it.
echo Double-click install.bat, or install the LTS version from https://nodejs.org , then try again.
pause
exit /b 1
