@echo off
setlocal
title Comedy Harness - Update
cd /d "%~dp0"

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
  echo [0/4] Closing the running Comedy Harness app...
  taskkill /im "Comedy Harness.exe" >nul 2>nul
  timeout /t 3 /nobreak >nul
  taskkill /f /im "Comedy Harness.exe" >nul 2>nul
)

echo [1/4] Installing packages from package.json...
call npm install --no-fund --no-audit
if errorlevel 1 goto :fail

echo.
echo [2/4] Updating packages to their newest allowed versions...
call npm update --no-fund --no-audit
if errorlevel 1 goto :fail

echo.
echo [3/4] Checking the app icon...
if not exist "build\icon.ico" (
  call npm run icon
  if errorlevel 1 goto :fail
) else (
  echo       Icon already built.
)

echo.
echo [4/4] Rebuilding the desktop app...
call npm run package
if errorlevel 1 goto :fail

echo.
echo ==============================================
echo   Done. Everything is up to date.
echo   App: dist\Comedy Harness-win32-x64\Comedy Harness.exe
echo ==============================================
if "%~1"=="" pause
exit /b 0

:fail
echo.
echo *** Update failed. Read the messages above. ***
if "%~1"=="" pause
exit /b 1
