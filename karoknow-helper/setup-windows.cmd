@echo off
rem One-time setup (Windows): lets the "Start the helper" button in KarokNow's
rem Settings open start-helper.cmd. Only changes settings for your own Windows account.
rem To undo it, run remove-windows.cmd.
cd /d "%~dp0"
reg add "HKCU\Software\Classes\karoknow-helper" /ve /d "URL:KarokNow helper" /f >nul
reg add "HKCU\Software\Classes\karoknow-helper" /v "URL Protocol" /d "" /f >nul
reg add "HKCU\Software\Classes\karoknow-helper\shell\open\command" /ve /d "\"%~dp0start-helper.cmd\"" /f >nul
if errorlevel 1 (
  echo Something went wrong. The button won't work, but you can still double-click start-helper.cmd.
) else (
  echo Done. The "Start the helper" button in KarokNow's Settings now opens the helper.
  echo If you move this folder, run this file again.
)
pause
