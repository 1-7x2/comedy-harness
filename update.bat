@echo off
setlocal
set "N="
title Comedy Harness - Update
cd /d "%~dp0"

rem Words after update.bat:
rem   pull      first get the newest version from GitHub: a release (Update button or `comedy upgrade`) or the main branch
rem   relaunch  open the new app when it's done
rem   keep      keep the window open when something fails (pull does this too)
rem Any word also skips the "press a key" at the end.
set "PULL="
set "RELAUNCH="
set "KEEP="
for %%A in (%*) do (
  if /i "%%~A"=="pull" set "PULL=1"
  if /i "%%~A"=="relaunch" set "RELAUNCH=1"
  if /i "%%~A"=="keep" set "KEEP=1"
)
if defined PULL set "KEEP=1"
set "STEPS=5"
if defined PULL set "STEPS=6"

rem The pull can change this very file, and cmd.exe reads a batch file line by line at byte offsets while it runs it:
rem after a pull that changed update.bat it would go on in the middle of the new file (garbage commands, the build
rem run twice). So the pull runs from a copy in %TEMP%, which then hands over to the freshly pulled update.bat.
if defined CH_UPDATE_COPY cd /d "%CH_UPDATE_SRC%"
if not defined PULL goto :ready
if defined CH_UPDATE_COPY goto :ready
set "CH_UPDATE_SRC=%~dp0"
set "CH_UPDATE_COPY=1"
copy /y "%~f0" "%TEMP%\comedy-harness-update.bat" >nul
if errorlevel 1 (
  echo Could not copy update.bat to %TEMP%.
  goto :fail
)
"%TEMP%\comedy-harness-update.bat" %*

:ready

echo ==============================================
rem ................................
if "%N%"=="1" if defined PULL if not defined CH_UPDATE_COPY goto :legacy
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
rem Windows' own find and timeout: Git's Unix tools of the same names can come first on PATH.
call :close_app
rem Closing the running app and waiting up to 20s lives in :close_app
rem below so the legacy guard offsets at lines 42-43 and 82-83 stay
rem byte-exact for older update.bat copies.-----------------------
rem ------------------------------------------------------------
rem -----------------------------------------------------------
rem .

set "N=0"
if not defined PULL goto :install
call :pull
if errorlevel 1 goto :fail
rem The pulled update.bat does the rest (it may have new steps). Without "call", this copy is never read again.
set "CH_UPDATE_COPY="
set "NEXT=keep"
if defined RELAUNCH set "NEXT=keep relaunch"
"%CH_UPDATE_SRC%update.bat" %NEXT%

:install
set /a N+=1
rem ...................................................
if "%N%"=="1" if defined PULL if not defined CH_UPDATE_COPY exit /b %errorlevel%
echo [%N%/%STEPS%] Installing packages from package.json...
call :step packages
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
call :step build
call npm run package
if errorlevel 1 goto :fail
rem The Start menu opens the installed copy, not dist\: when there is one, it gets the new build too.
if exist "scripts\installer\installed.mjs" call node "scripts\installer\installed.mjs"

echo.
set /a N+=1
echo [%N%/%STEPS%] Checking Comedy Agent runner service...
if exist "scripts\comedy-agent\install-service.mjs" (
  call node "scripts\comedy-agent\install-service.mjs" --auto
  if errorlevel 1 echo       Note: Comedy Agent runner service setup did not complete. Run "npm run agent:service" as Administrator if needed.
) else (
  echo       Comedy Agent runner service script not found; skipping.
)

echo.
echo ==============================================
echo   Done. The app is built from the code in this folder.
echo   App: dist\Comedy Harness-win32-x64\Comedy Harness.exe
echo ==============================================
if not defined RELAUNCH goto :done_pause
set "SRC_DIR=%~dp0"
if defined CH_UPDATE_SRC set "SRC_DIR=%CH_UPDATE_SRC%"
set "APP_EXE=%SRC_DIR%dist\Comedy Harness-win32-x64\Comedy Harness.exe"
if not exist "%APP_EXE%" if defined CH_APP_EXE set "APP_EXE=%CH_APP_EXE%"
if exist "%APP_EXE%" (
  call :wait_closed
  echo   Reopening Comedy Harness...
  call :step open
  call :launch_app "%APP_EXE%"
) else (
  echo   Comedy Harness executable was not found in dist\.
)
:done_pause
if "%~1"=="" pause
exit /b 0

:legacy
rem An update.bat from before 2026-12-06 pulled this file while it was running and arrived here through the guards
rem above (they sit exactly where it goes on reading). The pulled update.bat does the rest.
if errorlevel 1 goto :fail
set "NEXT=keep"
if defined RELAUNCH set "NEXT=keep relaunch"
"%~dp0update.bat" %NEXT%
:pull
set /a N+=1
rem The app's Update button and `comedy upgrade` name the release to get (lib/selfupdate.js checks both values first):
rem CH_UPDATE_TAG is its tag, CH_UPDATE_COMMIT the commit whose checks were green. Without them it is main's newest commit.
set "WHAT=main"
if defined CH_UPDATE_TAG set "WHAT=release %CH_UPDATE_TAG%"
echo [%N%/%STEPS%] Getting the newest version from GitHub (%WHAT%)...
call :step get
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
rem package-lock.json changes come from this script's own "npm update" step on an earlier run, and npm writes the
rem file again right after the pull. Put the committed copy back so it never stops the pull.
git diff --quiet HEAD -- package-lock.json 2>nul
if errorlevel 1 (
  echo       Putting back the committed package-lock.json first. npm writes it again below.
  git checkout HEAD -- package-lock.json
)
if not defined CH_UPDATE_TAG git pull --ff-only origin main
if defined CH_UPDATE_TAG git fetch origin "refs/tags/%CH_UPDATE_TAG%" && git merge --ff-only %CH_UPDATE_COMMIT%
if errorlevel 1 (
  echo Could not get %WHAT% from GitHub. Uncommitted changes or a local commit can block it: see the messages above.
  exit /b 1
)
echo.
exit /b 0

:fail
echo.
echo *** Update failed. Read the messages above. ***
call :step fail
set "REOPEN="
if defined RELAUNCH set "REOPEN=1"
if defined CH_UPDATE_CLOSED set "REOPEN=1"
if not defined REOPEN goto :fail_pause
set "SRC_DIR=%~dp0"
if defined CH_UPDATE_SRC set "SRC_DIR=%CH_UPDATE_SRC%"
set "APP_EXE=%SRC_DIR%dist\Comedy Harness-win32-x64\Comedy Harness.exe"
if not exist "%APP_EXE%" if defined CH_APP_EXE set "APP_EXE=%CH_APP_EXE%"
if exist "%APP_EXE%" (
  call :wait_closed
  echo Reopening the previous Comedy Harness app...
  call :launch_app "%APP_EXE%"
) else (
  echo The previous Comedy Harness app could not be reopened because its executable is missing.
)
:fail_pause
rem The update window says it and has the log. Nobody could press a key here: this console isn't shown.
if defined CH_UPDATE_STATUS exit /b 1
if "%~1"=="" pause
if not "%~1"=="" if defined KEEP pause
exit /b 1

:close_app
tasklist /fi "imagename eq Comedy Harness.exe" 2>nul | "%SystemRoot%\System32\find.exe" /i "Comedy Harness.exe" >nul
if errorlevel 1 exit /b 0
set "CH_UPDATE_CLOSED=1"
echo [0/%STEPS%] Closing the running Comedy Harness app...
taskkill /im "Comedy Harness.exe" >nul 2>nul
for /l %%I in (1,1,20) do (
  tasklist /fi "imagename eq Comedy Harness.exe" 2>nul | "%SystemRoot%\System32\find.exe" /i "Comedy Harness.exe" >nul
  if errorlevel 1 exit /b 0
  "%SystemRoot%\System32\timeout.exe" /t 1 /nobreak >nul 2>nul || "%SystemRoot%\System32\ping.exe" -n 2 127.0.0.1 >nul
)
taskkill /f /im "Comedy Harness.exe" >nul 2>nul
call :wait_closed
exit /b 0

:wait_closed
for /l %%I in (1,1,10) do (
  tasklist /fi "imagename eq Comedy Harness.exe" 2>nul | "%SystemRoot%\System32\find.exe" /i "Comedy Harness.exe" >nul
  if errorlevel 1 exit /b 0
  "%SystemRoot%\System32\timeout.exe" /t 1 /nobreak >nul 2>nul || "%SystemRoot%\System32\ping.exe" -n 2 127.0.0.1 >nul
)
exit /b 0

:launch_app
setlocal
set "TARGET=%~1"
if not exist "%TARGET%" exit /b 1
for %%D in ("%TARGET%") do set "APP_DIR=%%~dpD"
set "CH_UPDATE_TAG="
set "CH_UPDATE_COMMIT="
set "CH_UPDATE_COPY="
set "CH_UPDATE_SRC="
set "CH_UPDATE_CLOSED="
set "CH_APP_EXE="
set "CH_UPDATE_STATUS="
set "CH_UPDATE_LOG="
set "CH_UPDATE_SRC_DIR="
start "" /d "%APP_DIR%" "%TARGET%"
exit /b %errorlevel%


:step
rem The update window (lib/updatewindow.js) shows the last step written to this file.
if defined CH_UPDATE_STATUS >>"%CH_UPDATE_STATUS%" echo %~1
exit /b 0
