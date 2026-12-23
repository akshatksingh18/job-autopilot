@echo off
rem Double-click: start Job Autopilot and open it in the browser. Closing this window stops the app.
title Job Autopilot
cd /d "%~dp0"
node src\cli.ts serve --open
rem A failed start is run again in a window that stays open, so the reason can be read.
if errorlevel 1 start "Job Autopilot" cmd /k node src\cli.ts serve --open
