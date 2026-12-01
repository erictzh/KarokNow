@echo off
rem Windows command line: type  karok-check  in this folder. One test search, to find out why searching fails.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  exit /b 1
)
if not exist node_modules call npm install
node check-search.mjs
