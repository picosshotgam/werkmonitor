@echo off
setlocal

set "PROJECT_ROOT=%~dp0"
set "PYTHON=%PROJECT_ROOT%network\.venv\Scripts\python.exe"

if not exist "%PYTHON%" (
    echo ERROR: The project Python environment was not found at:
    echo %PYTHON%
    exit /b 1
)

"%PYTHON%" -c "import pymodbus" >nul 2>&1
if errorlevel 1 (
    echo ERROR: pymodbus is missing from the project environment.
    echo Run: "%PYTHON%" -m pip install -r "%PROJECT_ROOT%network\requirements.txt"
    exit /b 1
)

echo Starting the fridge (Modbus TCP) and freezer (Modbus ASCII) simulators with their gateways, and the incubator (REST)...
start "WerkMonitor Modbus Simulator" /D "%PROJECT_ROOT%" cmd.exe /k ""%PYTHON%" "%PROJECT_ROOT%network\simulator\modbus_machine_simulator.py""
timeout /t 2 /nobreak >nul
start "WerkMonitor Modbus Gateway" /D "%PROJECT_ROOT%" cmd.exe /k ""%PYTHON%" "%PROJECT_ROOT%network\gateway\modbus_edge_gateway.py""
start "WerkMonitor Freezer Simulator" /D "%PROJECT_ROOT%" cmd.exe /k ""%PYTHON%" "%PROJECT_ROOT%network\simulator\freezer_modbus_ascii_simulator.py""
timeout /t 2 /nobreak >nul
start "WerkMonitor Freezer Gateway" /D "%PROJECT_ROOT%" cmd.exe /k ""%PYTHON%" "%PROJECT_ROOT%network\gateway\freezer_modbus_ascii_gateway.py""
start "WerkMonitor REST Simulator" /D "%PROJECT_ROOT%" cmd.exe /k ""%PYTHON%" "%PROJECT_ROOT%network\simulator\rest_equipment_simulator.py""

echo Five simulator windows were opened. Start the database and backend first.
endlocal
