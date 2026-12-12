# Local equipment monitoring demo

This demo uses three simulated hospital-equipment categories and synthetic data only. The blood refrigerator uses Modbus TCP through the Python edge gateway. The ultra-low temperature freezer and neonatal incubator post equipment-only values to the same Spring Boot measurement API over local HTTP. No hospital equipment or patient data is used.

Migration V3 seeds `BBR-001` (blood refrigerator), `ULT-001` (ultra-low temperature freezer), and `NICU-001` (neonatal incubator) with clearly labeled demo-only temperature rules. Migration V4 adds a demo backup-battery rule (below 30 %) for each machine.

## Simulated register map

Addresses are zero-based, as used by the Modbus client:

| Modbus area | Address | Meaning | Encoding | Sent to the backend as |
| --- | ---: | --- | --- | --- |
| Input register `30001` | `0` | Internal temperature | Signed integer in tenths of °C (`41` means `4.1 °C`) | `internalTemperature` (°C) |
| Input register `30002` | `1` | Temperature setpoint | Signed integer in tenths of °C | `setpointTemperature` (°C) |
| Input register `30003` | `2` | Ambient (room) temperature | Signed integer in tenths of °C | `ambientTemperature` (°C) |
| Input register `30004` | `3` | Backup battery level | Integer percent | `backupBatteryLevel` (%) |
| Input register `30005` | `4` | Device fault code | `0` none, `1` probe fault, `2` compressor fault | `deviceFault` (`NONE`/`PROBE_FAULT`/`COMPRESSOR_FAULT`) |
| Coil `00001` | `0` | Door open | `1` means open | `doorStatus` (`OPEN`/`CLOSED`) |
| Coil `00002` | `1` | Compressor running | `1` means running | `compressorState` (`RUNNING`/`IDLE`) |
| Coil `00003` | `2` | Mains power present | `0` means running on the backup battery | `powerSource` (`MAINS`/`BATTERY`) |

The simulator listens on `127.0.0.1:15020` and uses device ID `1`. It changes temperature gradually, cycles the compressor, and opens the door briefly once per minute.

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

It sends synthetic freezer and incubator readings every two seconds. Both report their main temperature, setpoint, ambient temperature, backup battery level, door state and power source; the freezer adds its compressor state, its door timer (`doorOpenSeconds`), the alarm battery voltage (`backupBatteryVoltage`) and the battery replacement date (`batteryReplaceDue`), and the incubator adds relative humidity, heater output, its control mode (`controlMode`, `AIR` or `SKIN`) and a synthetic skin-probe temperature (`skinTemperature`). Start it with `--incubator-mode skin` to simulate skin control: the set temperature then means the skin target (36.5 °C), and in the temperature-excursion scenario the skin probe reads low, as if it had come loose. The freezer door opens for 5 seconds once a minute. To create a repeating demo excursion for both machines, use:

```powershell
.\network\.venv\Scripts\python.exe network\simulator\rest_equipment_simulator.py --scenario temperature-excursion
```

The excursion runs for 45 seconds of each 120-second cycle. `--scenario door-left-open` changes only the doors: it leaves the freezer door and the incubator access door open for 75 seconds of each 120-second cycle; the chamber warms slightly and the demo *Door open too long* rules (more than 60 s, migrations V9 and V11) open an alarm. `--scenario device-fault` reports a compressor fault on the freezer (it stops cooling) and a fan fault on the incubator for 45 seconds of each 120-second cycle; the *Device fault* rules (migration V13) open critical alarms. `--scenario power-failure` instead cuts mains power for 45 seconds of each 120-second cycle: the units switch to their backup battery, which drains below the 30 % demo limit, and the temperatures drift toward room temperature. The backend evaluates the seeded demo rules and publishes each stored reading over its SSE endpoint, so the dashboard updates without periodic polling.

The Modbus simulator and gateway bind/use loopback for local development. The two REST simulators send over local HTTP. A real deployment needs device-specific register maps or protocol adapters, authenticated HTTPS to the backend, and an offline queue before it is used beyond this demo.

## Demonstrate incident detection

The backend has demo-only temperature rules for all three machines. These values are simulation configuration, not approved hospital alarm limits.

To create and resolve a warm-temperature incident, start the simulator with this option instead of the default command above:

```powershell
.\network\.venv\Scripts\python.exe network\simulator\modbus_machine_simulator.py --scenario warm-excursion
```

The scenario repeats a 120-second cycle: a 45-second warm excursion followed by 75 seconds of normal readings. `--scenario door-left-open` leaves the fridge door open for the first 75 seconds of each 120-second cycle; the compressor keeps running but the cabinet warms, and the *Door open too long* rule (60 s, migration V11) opens an alarm. `--scenario device-fault` reports a temperature probe fault for 45 seconds of each 120-second cycle: the temperature value freezes at its last reading and looks normal, and only the fault code shows the problem; the *Device fault* rule (migration V13) opens a critical alarm. `--scenario power-failure` simulates a mains outage on the same cycle: the compressor stops, the cabinet warms above the demo limit, and the backup battery drains below 30 % before recovering. The gateway forwards each reading; the backend opens an incident once the reading has stayed above the configured limit for the rule's alarm delay (10 s in the demo), and resolves it once readings have stayed back in range, past the rule's dead band, for the clear delay. The outage lasts 45 seconds so that the delayed alarms still open; the times are compressed (a real outage would take tens of minutes to warm a fridge). The dashboard receives measurement and incident count updates over SSE. The default `normal` scenario is unchanged.

## API key

The backend only accepts readings with its device API key in the `X-Api-Key` header (gateways
cannot log in like people). The gateway and the REST simulator read it from the environment
variable `WERKMONITOR_API_KEY`; without it they use the local development key
`local-dev-only-intake-key`, which matches the backend default (`INTAKE_API_KEY`). Set both to a
long random value outside local development. See [docs/security/README.md](../docs/security/README.md).
