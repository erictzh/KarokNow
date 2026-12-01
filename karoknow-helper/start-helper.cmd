@echo off
rem Starts the KarokNow helper (Windows). It first gets the newest KarokNow, then starts the helper.
rem Double-click it, or use the "Start the helper" button in KarokNow's Settings after running
rem setup-windows.cmd once. To start without updating, run:  start-helper.cmd noupdate
cd /d "%~dp0"
title KarokNow helper
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if /i not "%~1"=="noupdate" node update.mjs
if not exist node_modules (
  echo Installing the helper for the first time...
  call npm install
) else (
  call npm install --silent --no-audit --no-fund >nul 2>nul
)
node server.mjs
pause
