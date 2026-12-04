@echo off
setlocal
cd /d "%~dp0"
rem One launcher for the app and the terminal CLI.
rem   Double-click (no arguments)          -> the app (desktop app when built, otherwise the browser version)
rem   "Comedy Harness.cmd" cli             -> terminal chat
rem   "Comedy Harness.cmd" run "prompt"    -> any CLI command: chat, run, serve, projects, skills, fetch, rea, --help
if "%~1"=="" goto :app
if /i "%~1"=="app" goto :app
goto :cli

:app
title Comedy Harness
rem Prefer the real desktop app when it has been built.
if exist "dist\Comedy Harness-win32-x64\Comedy Harness.exe" (
  start "" "dist\Comedy Harness-win32-x64\Comedy Harness.exe"
  exit /b 0
)
call :need_node || exit /b 1
rem Browser version: open an app-style window once the server is up.
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start "" msedge --start-maximized --app=http://127.0.0.1:7777"
rem Run the server here. Close this window to stop Comedy Harness.
node server.js
pause
exit /b 0

:cli
title Comedy Harness CLI
chcp 65001 >nul
call :need_node || exit /b 1
if /i "%~1"=="cli" (
  node "%~dp0cli.js" chat
) else (
  node "%~dp0cli.js" %*
)
exit /b %errorlevel%

:need_node
where node >nul 2>nul
if not errorlevel 1 exit /b 0
echo Comedy Harness needs Node.js 20 or newer. Install it from nodejs.org, then run this again.
pause
exit /b 1
