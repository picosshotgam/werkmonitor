# Local equipment monitoring demo

This demo uses three simulated hospital-equipment categories and synthetic data only. The blood refrigerator uses Modbus TCP through the Python edge gateway. The ultra-low temperature freezer and neonatal incubator post equipment-only values to the same Spring Boot measurement API over local HTTP. No hospital equipment or patient data is used.

Migration V3 seeds `BBR-001` (blood refrigerator), `ULT-001` (ultra-low temperature freezer), and `NICU-001` (neonatal incubator). Their alarm rules now use the limits from the manufacturer manuals (migrations V22–V29, see [docs/machines/README.md](../docs/machines/README.md) and [docs/sources.md](../docs/sources.md)). The early demo battery rule (below 30 %, V4) is switched off: the manuals give no percentage, so the machines report *battery low* themselves (V29).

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
| Coil `00004` | `3` | Battery low indicator | `1` means the fridge reports its alarm battery low | `batteryStatus` (`LOW`/`OK`) |

The simulator listens on `127.0.0.1:15020` and uses device ID `1`. It changes temperature gradually, cycles the compressor, and opens the door for 10 seconds once per minute.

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

The scenarios are listed in [Scenarios](#scenarios) below. The backend checks every reading against the machine's rules and publishes each stored reading over its SSE endpoint, so the dashboard updates without polling.

The Modbus simulator and gateway bind/use loopback for local development. The two REST simulators send over local HTTP. A real deployment needs device-specific register maps or protocol adapters, authenticated HTTPS to the backend, and an offline queue before it is used beyond this demo.

## Scenarios

Start a simulator with `--scenario <name>` to show an alarm. Each event repeats: most last 45 s of every 120 s; the door scenario leaves the door open 200 s of every 300 s, longer than the 3-minute door alarm of the TSX manuals.

| Scenario | Simulator | What happens | Alarm |
|---|---|---|---|
| `normal` | both | normal readings (default) | none |
| `warm-excursion` | Modbus fridge | the fridge warms to about 6 °C | *High temperature* (> 5.5 °C) |
| `temperature-excursion` | REST | the freezer warms, the incubator air or skin temperature leaves the setpoint | freezer warm alarm, incubator high/low air or baby hot/cold |
| `door-left-open` | both | doors stay open 200 s of every 300 s | *Door open too long* after 180 s |
| `power-failure` | both | mains power lost, the machines run on battery | *Mains power lost* (critical) at once |
| `device-fault` | both | fridge probe fault, freezer compressor fault, incubator fan fault | *Device fault* (critical) |
| `battery-low` | both | the fridge and freezer report their alarm battery low | *Battery low* (warning) at once |
| `humidifier-empty` | REST | the incubator humidifier runs out of water | humidifier alarm |
| `air-probe-failure` | REST | the incubator air probe is disconnected | *Device fault* |
| `oxygen-drop` | REST | incubator oxygen falls below its setpoint | *Oxygen off setpoint* (more than 3 %) |
| `dirty-filter` | REST | the freezer reports a dirty condenser filter | *Clean filter* (warning) |
| `compressor-hot` | REST | the freezer compressor runs above 94 °C | *Compressor temperature high* (warning) |

Example:

```powershell
.\network\.venv\Scripts\python.exe network\simulator\modbus_machine_simulator.py --scenario warm-excursion
```

The backend opens an alarm once the value has stayed outside the limit for the rule's alarm delay, and closes it once the value has stayed back in range, past the dead band, for the clear delay. The events are compressed in time: a real power cut takes tens of minutes to warm a fridge.

## API key

The backend only accepts readings with its device API key in the `X-Api-Key` header (gateways
cannot log in like people). The gateway and the REST simulator read it from the environment
variable `WERKMONITOR_API_KEY`; without it they use the local development key
`local-dev-only-intake-key`, which matches the backend default (`INTAKE_API_KEY`). Set both to a
long random value outside local development. See [docs/security/README.md](../docs/security/README.md).
