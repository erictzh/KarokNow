@echo off
rem Gets the newest KarokNow (the helper and the pages it serves) without starting the helper.
cd /d "%~dp0"
title KarokNow update
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
node update.mjs
if exist node_modules call npm install --silent --no-audit --no-fund >nul 2>nul
echo.
echo Done. Start the helper with start-helper.cmd.
pause
