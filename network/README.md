# Local Modbus TCP monitoring demo

This demo simulates one blood refrigerator, polls its Modbus TCP values through a Python edge gateway, and sends normalized readings to the Spring Boot API. It uses synthetic data and does not connect to hospital equipment.

## Simulated register map

Addresses are zero-based, as used by the Modbus client:

| Modbus area | Address | Meaning | Encoding |
| --- | ---: | --- | --- |
| Input register `30001` | `0` | Internal temperature | Signed integer in tenths of °C (`41` means `4.1 °C`) |
| Coil `00001` | `0` | Door open | `1` means open, `0` means closed |

The simulator listens on `127.0.0.1:15020` and uses device ID `1`. It changes temperature gradually and opens the door briefly once per minute.

## Run it

1. Start the local PostgreSQL database and Spring Boot backend. The backend must be reachable at `http://127.0.0.1:8080`, and machine `BBR-001` must be registered.
2. From the repository root, create the Python environment and install its dependency once:

   ```powershell
   $python = Join-Path $env:LOCALAPPDATA 'Programs\WerkMonitor\Python\3.14.10\python.exe'
   & $python -m venv network\.venv
   $networkPython = Join-Path (Get-Location) 'network\.venv\Scripts\python.exe'
   & $networkPython -m pip install -r network\requirements.txt
   ```

3. In one PowerShell window, start the simulator:

   ```powershell
   .\network\.venv\Scripts\python.exe network\simulator\modbus_machine_simulator.py
   ```

4. In a second PowerShell window, start the gateway:

   ```powershell
   .\network\.venv\Scripts\python.exe network\gateway\modbus_edge_gateway.py
   ```

The gateway window prints each reading and the backend response. The Spring Boot response reports `STORED`, and each accepted batch is saved in PostgreSQL. Stop either Python process with Ctrl+C.

The simulator and gateway bind/use loopback for local development. A real deployment needs device-specific register maps, authenticated HTTPS to the backend, and an offline queue before it is used beyond this demo.
