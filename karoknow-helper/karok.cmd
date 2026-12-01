@echo off
rem Windows command line: type  karok  in this folder. Gets the newest KarokNow, then starts the helper.
rem (In PowerShell type  .\karok .)  Stop the helper with CTRL+C.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  exit /b 1
)
node update.mjs
if not exist node_modules (
  call npm install
) else (
  call npm install --silent --no-audit --no-fund >nul 2>nul
)
node server.mjs
