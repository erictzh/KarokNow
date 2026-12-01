@echo off
rem One test search, to find out why searching fails. Close the helper first.
cd /d "%~dp0"
title KarokNow search check
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist node_modules call npm install
node check-search.mjs
pause
