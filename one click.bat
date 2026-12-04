@echo off
title AI Career - Launcher
cd /d "%~dp0"

echo ==============================================
echo   AI Career - starting backend and frontend
echo ==============================================
echo.

rem --- Check PostgreSQL service and start it if it is stopped ---
sc query postgresql-x64-18 | find "RUNNING" >nul
if errorlevel 1 (
    echo [!] PostgreSQL is not running, trying to start it...
    net start postgresql-x64-18 >nul 2>&1
    if errorlevel 1 echo [!] Could not start PostgreSQL. Run this file as Administrator or start it manually.
) else (
    echo [OK] PostgreSQL is running
)

rem --- Check backend virtual environment ---
if not exist "backend\.venv\Scripts\uvicorn.exe" (
    echo [!] backend\.venv not found. Create it first:
    echo     cd backend ^&^& python -m venv .venv ^&^& .venv\Scripts\pip install -r requirements-dev.txt
    pause
    exit /b 1
)

rem --- Install frontend packages if missing ---
if not exist "frontend\node_modules" (
    echo [..] Installing frontend packages, please wait...
    pushd frontend
    call npm install
    popd
)

rem --- Start backend (FastAPI on port 8010) in its own window ---
echo [..] Starting backend on http://localhost:8010
start "AI Career - Backend" /D "%~dp0backend" cmd /k ".venv\Scripts\uvicorn.exe app.main:app --reload --port 8010"

rem --- Start frontend (Vite on port 5180) in its own window ---
echo [..] Starting frontend on http://localhost:5180
start "AI Career - Frontend" /D "%~dp0frontend" cmd /k "npm run dev"

rem --- Wait until the site responds, then open the browser ---
echo [..] Waiting for the site to come up...
set /a tries=0
:wait
timeout /t 1 /nobreak >nul
set /a tries+=1
curl -s -o nul http://localhost:5180 >nul 2>&1
if not errorlevel 1 goto open
if %tries% lss 60 goto wait
echo [!] The site did not respond in 60 seconds. Check the Backend and Frontend windows for errors.
pause
exit /b 1

:open
echo [OK] Opening http://localhost:5180
start "" http://localhost:5180
echo.
echo To stop the project, close the "AI Career - Backend" and "AI Career - Frontend" windows.
timeout /t 5 >nul
exit /b 0
