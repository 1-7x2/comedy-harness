@echo off
setlocal
rem Double-click launcher for the ComedyAgent Model Switcher app (Windows).
rem Needs Node.js 20 or newer. It downloads and installs nothing.
title ComedyAgent
cd /d "%~dp0..\.."
where node >nul 2>nul
if errorlevel 1 (
  echo ComedyAgent needs Node.js 20 or newer. Install it from https://nodejs.org, then double-click this file again.
  pause
  exit /b 1
)
node "%~dp0app.mjs" %*
set "CODE=%errorlevel%"
if not "%CODE%"=="0" (
  echo.
  echo ComedyAgent exited with code %CODE%. Read the message above.
  rem Pause only when double-clicked (no arguments), so CLI calls do not hang waiting for Enter.
  if "%~1"=="" pause
)
exit /b %CODE%
