@echo off
rem Starts the studio (if it is already running, only opens the page)
cd /d "%~dp0"
curl -s -m 2 http://127.0.0.1:4870/api/status >nul 2>&1 && (start "" http://localhost:4870 & exit /b)
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:4870"
title Kilden - close this window to stop
node server\main.ts
if errorlevel 1 pause
