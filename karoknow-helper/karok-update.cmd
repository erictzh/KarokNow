@echo off
rem Windows command line: type  karok-update  in this folder. Only gets the newest KarokNow.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  exit /b 1
)
node update.mjs
if exist node_modules call npm install --silent --no-audit --no-fund >nul 2>nul
