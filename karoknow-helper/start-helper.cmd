@echo off
rem Starts the KarokNow helper (Windows). Double-click it, or use the
rem "Start the helper" button in KarokNow's Settings after running setup-windows.cmd once.
cd /d "%~dp0"
title KarokNow helper
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing the helper for the first time...
  call npm install
)
node server.mjs
pause
