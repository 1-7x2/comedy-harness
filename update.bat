@echo off
setlocal
title Comedy Harness - Update
cd /d "%~dp0"

rem Words after update.bat:
rem   pull      first get the newest version of the main branch from GitHub (the app's Update button and `comedy upgrade`)
rem   relaunch  open the new app when it's done
rem Any word also skips the "press a key" at the end.
set "PULL="
set "RELAUNCH="
for %%A in (%*) do (
  if /i "%%~A"=="pull" set "PULL=1"
  if /i "%%~A"=="relaunch" set "RELAUNCH=1"
)
set "STEPS=4"
if defined PULL set "STEPS=5"

echo ==============================================
echo   Comedy Harness - updating everything
echo ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required. Install it from nodejs.org, then run this again.
  goto :fail
)
where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js from nodejs.org, then run this again.
  goto :fail
)

rem The packager overwrites dist\, which fails while the app is open.
rem Chats are stored in AppData, so closing and rebuilding does not touch them.
tasklist /fi "imagename eq Comedy Harness.exe" 2>nul | find /i "Comedy Harness.exe" >nul
if not errorlevel 1 (
  echo [0/%STEPS%] Closing the running Comedy Harness app...
  taskkill /im "Comedy Harness.exe" >nul 2>nul
  timeout /t 3 /nobreak >nul
  taskkill /f /im "Comedy Harness.exe" >nul 2>nul
)

set "N=0"
if not defined PULL goto :install
call :pull
if errorlevel 1 goto :fail

:install
set /a N+=1
echo [%N%/%STEPS%] Installing packages from package.json...
call npm install --no-fund --no-audit
if errorlevel 1 goto :fail

echo.
set /a N+=1
echo [%N%/%STEPS%] Updating packages to their newest allowed versions...
call npm update --no-fund --no-audit
if errorlevel 1 goto :fail

echo.
set /a N+=1
echo [%N%/%STEPS%] Checking the app icon...
if not exist "build\icon.ico" (
  call npm run icon
  if errorlevel 1 goto :fail
) else (
  echo       Icon already built.
)

echo.
set /a N+=1
echo [%N%/%STEPS%] Rebuilding the desktop app...
call npm run package
if errorlevel 1 goto :fail

echo.
echo ==============================================
echo   Done. Everything is up to date.
echo   App: dist\Comedy Harness-win32-x64\Comedy Harness.exe
echo ==============================================
if defined RELAUNCH start "" "dist\Comedy Harness-win32-x64\Comedy Harness.exe"
if "%~1"=="" pause
exit /b 0

:pull
set /a N+=1
echo [%N%/%STEPS%] Getting the newest version from GitHub (main)...
where git >nul 2>nul
if errorlevel 1 (
  echo Git was not found. Install it from git-scm.com, then run this again.
  exit /b 1
)
set "BRANCH="
for /f "delims=" %%B in ('git rev-parse --abbrev-ref HEAD 2^>nul') do set "BRANCH=%%B"
if /i not "%BRANCH%"=="main" (
  echo This folder is on the branch "%BRANCH%", not main. Switch with: git switch main
  exit /b 1
)
git pull --ff-only origin main
if errorlevel 1 (
  echo Could not get main from GitHub. Uncommitted changes or a local commit can block it: see the messages above.
  exit /b 1
)
echo.
exit /b 0

:fail
echo.
echo *** Update failed. Read the messages above. ***
if "%~1"=="" pause
if not "%~1"=="" if defined PULL pause
exit /b 1
