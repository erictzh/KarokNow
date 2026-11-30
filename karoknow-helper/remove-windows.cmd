@echo off
rem Undoes setup-windows.cmd: the "Start the helper" button stops working.
reg delete "HKCU\Software\Classes\karoknow-helper" /f >nul 2>nul
echo Removed.
pause
