# Local equipment monitoring demo

This demo uses three simulated hospital-equipment categories and synthetic data only. The blood refrigerator uses Modbus TCP through the Python edge gateway. The ultra-low temperature freezer and neonatal incubator post equipment-only values to the same Spring Boot measurement API over local HTTP. No hospital equipment or patient data is used.

Migration V3 seeds `BBR-001` (blood refrigerator), `ULT-001` (ultra-low temperature freezer), and `NICU-001` (neonatal incubator) with clearly labeled demo-only incident rules.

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

The gateway window prints each refrigerator reading and backend response. The Spring Boot response reports `STORED`, and each accepted batch is saved in PostgreSQL. Stop either Python process with Ctrl+C.

For the other two categories, open a third PowerShell window and start the REST simulator:

```powershell
.\network\.venv\Scripts\python.exe network\simulator\rest_equipment_simulator.py
```

It sends synthetic freezer and incubator readings every two seconds. To create a repeating demo excursion for both machines, use:

```powershell
.\network\.venv\Scripts\python.exe network\simulator\rest_equipment_simulator.py --scenario temperature-excursion
```

The excursion runs for 30 seconds of each 90-second cycle. The backend evaluates the seeded demo rules and publishes each stored reading over its SSE endpoint, so the dashboard updates without periodic polling.

The Modbus simulator and gateway bind/use loopback for local development. The two REST simulators send over local HTTP. A real deployment needs device-specific register maps or protocol adapters, authenticated HTTPS to the backend, and an offline queue before it is used beyond this demo.

## Demonstrate incident detection

The backend has demo-only temperature rules for all three machines. These values are simulation configuration, not approved hospital alarm limits.

To create and resolve a warm-temperature incident, start the simulator with this option instead of the default command above:

```powershell
.\network\.venv\Scripts\python.exe network\simulator\modbus_machine_simulator.py --scenario warm-excursion
```

The scenario repeats a 90-second cycle: a 30-second warm excursion followed by 60 seconds of normal readings. The gateway forwards each reading; the backend opens an incident on the first reading above the configured limit and resolves it when a later reading returns in range. The dashboard receives measurement and incident count updates over SSE. The default `normal` scenario is unchanged.
