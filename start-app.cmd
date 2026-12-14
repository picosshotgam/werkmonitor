@echo off
setlocal

set "PROJECT_ROOT=%~dp0"

if not exist "%JAVA_HOME%\bin\java.exe" set "JAVA_HOME=%ProgramFiles%\Java\jdk-19"
if not exist "%JAVA_HOME%\bin\java.exe" (
    echo ERROR: Java was not found. Set JAVA_HOME to a JDK 17 or newer and try again.
    exit /b 1
)
set "PATH=%JAVA_HOME%\bin;%PATH%"

where.exe npm >nul 2>&1
if errorlevel 1 (
    echo ERROR: npm was not found on PATH. Install Node.js, then reopen this window.
    exit /b 1
)

if not exist "%PROJECT_ROOT%frontend\node_modules\.bin\vite.cmd" (
    echo ERROR: Dashboard dependencies are missing. Run npm install in the frontend folder first.
    exit /b 1
)

echo Starting the local PostgreSQL database...
powershell -NoProfile -ExecutionPolicy Bypass -File "%PROJECT_ROOT%.local-tools\local-db.ps1" start
if errorlevel 1 exit /b 1

echo Starting the backend and dashboard in separate windows...
start "WerkMonitor Backend" /D "%PROJECT_ROOT%backend" cmd.exe /k "mvnw.cmd spring-boot:run"
start "WerkMonitor Dashboard" /D "%PROJECT_ROOT%frontend" cmd.exe /k "npm run dev -- --port 5180"

echo.
echo When Vite is ready, open http://localhost:5180
echo Keep the backend and dashboard windows open while using WerkMonitor.
endlocal
