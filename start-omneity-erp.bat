@echo off
title Omneity ERP - Powered by AI7 Control Intelligence
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found on PATH. Please install Node.js 22+ and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing workspace dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

echo.
echo ============================================================
echo   OMNEITY ERP - Powered by AI7 Control Intelligence
echo   Web UI : http://localhost:5173
echo   API    : http://localhost:4000/api/health
echo   Press Ctrl+C to stop both servers.
echo ============================================================
echo.

start "" /b cmd /c "timeout /t 4 /nobreak >nul && start "" http://localhost:5173"
call npm.cmd run dev
pause
