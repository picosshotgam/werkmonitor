# Local equipment monitoring demo

This demo uses three simulated machines and synthetic data only. Each machine speaks its own interface, and a gateway translates it into the one JSON format the backend understands. No hospital equipment or patient data is used.

| Machine | Interface | Simulator | Gateway |
| --- | --- | --- | --- |
| Blood fridge `BBR-001` | Modbus TCP (our example design: the real TSX blood bank fridge has only alarm contacts) | `simulator/modbus_machine_simulator.py`, port 15020 | `gateway/modbus_edge_gateway.py` |
| Freezer `ULT-001` | **Modbus ASCII**, its real "Remote Serial" port (TSX manual, Appendix D) | `simulator/freezer_modbus_ascii_simulator.py`, port 15021 | `gateway/freezer_modbus_ascii_gateway.py` |
| Incubator `NICU-001` | **RS-232 data line**, its real serial output (GE Giraffe OmniBed service manual, Appendix C) | `simulator/incubator_serial_simulator.py`, port 15022 | `gateway/incubator_serial_gateway.py` |

Migration V3 seeds `BBR-001` (blood refrigerator), `ULT-001` (ultra-low temperature freezer), and `NICU-001` (neonatal incubator). Their alarm rules now use the limits from the manufacturer manuals (migrations V22–V31, see [docs/machines/README.md](../docs/machines/README.md) and [docs/sources.md](../docs/sources.md)). The early demo battery rule (below 30 %, V4) is switched off: the manuals give no percentage, so the machines report *battery low* themselves (V29).

## Blood fridge: Modbus TCP register map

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

## Freezer: Modbus ASCII (its real interface)

The Thermo Scientific TSX freezer has a *Remote Serial* port that speaks **Modbus ASCII**: RS-232, 2400–57600 baud, 7 data bits, even parity, 1 stop bit, address 0–255, function code `0x03` (manual 328442H01, Appendix D, p. 63–74). The simulator offers exactly the registers of that table; any other address answers with error code 2. Without a serial cable, the same ASCII frames travel over local TCP, as through a serial device server. The device address is 25 (`0x19`), as in the manual's examples.

A frame is `:` + the bytes as hex text + LRC check sum + CR LF. Example from the manual, reading the setpoint: `:190305300002AD`.

| Address | Meaning (manual page) | Encoding | Sent to the backend as |
| --- | --- | --- | --- |
| `0x500` | Display Managed RTD Temperature (p. 70) | signed 32-bit, whole °C | `chamberTemperature` |
| `0x530` | Cabinet setpoint (p. 63) | signed 32-bit, tenths of °C | `setpointTemperature` |
| `0x538` | Warm alarm setpoint (p. 63) | signed 32-bit, tenths of °C | `warmAlarmSetpoint` |
| `0x53C` | Cold alarm setpoint (p. 64) | signed 32-bit, tenths of °C | `coldAlarmSetpoint` |
| `0x4F8` | Line voltage (p. 74) | unsigned 32-bit, volts | `lineVoltage` |
| `0x514` | Alarms (p. 71): b0 power failure, b2 cold, b3 door (after 3 min), b4 control probe fail, b5 system battery low, b7 compressor health, b12 clean filter, b15 refrigeration system failure | 32 bits | `batteryStatus` (b5), `filterStatus` (b12), `compressorHealth` (b7), `deviceFault` (b4, b15) |
| `0x66F` | System status (p. 72): b1 power failure | 1 register | `powerSource` |
| `0x670` | Relay enclosure status (p. 73): b9 Door1 open | 32 bits | `doorOpen` |

The door comes from `0x670` b9 (the door itself), not from the alarm bit `0x514` b3, which the freezer sets only after 3 minutes. Our door rule times the opening itself.

**Not in the register table**, so no longer reported: room temperature, battery % and voltage, battery replacement date, compressor running/idle, the door timer and the compressor sump temperature (only the freezer's own *compressor health* verdict, b7).

**Mistakes found in the manual's examples:**
- the printed 2-register answers end in a wrong LRC (always 4 too low, e.g. `…FCE002` instead of `…FCE006`);
- the 1-register answer `:19030204DE` says 2 bytes but contains only 1;
- the alarm bit list skips b1;
- the temperature example prints `0xFFFFFB2` (one F missing) for −78 °C.

The gateway checks every LRC and refuses broken frames instead of guessing. Tests: `network/tests/` (see [docs/tests.md](../docs/tests.md)).

```powershell
.\network\.venv\Scripts\python.exe network\simulator\freezer_modbus_ascii_simulator.py
```

```powershell
.\network\.venv\Scripts\python.exe network\gateway\freezer_modbus_ascii_gateway.py
```

## Incubator: RS-232 data line

The real GE Giraffe OmniBed sends one ASCII text line every 2 seconds on its serial port (19200 bps, 8 data bits, no parity, 1 stop bit; service manual 6600-0343-000, Appendix C, p. 249–251). Example from the manual:

```
HYB_1.40,36.1,OPEN,28.3,33.0,36.5,100,N,N,C,00,063,D,L,02043,0000,00,43,000,000,03,00
```

| Field | Meaning | Sent to the backend as |
| --- | --- | --- |
| `HYB_1.40` | product (`HYB` OmniBed, `INC` incubator) + software | — |
| `36.1` / `OPEN` | patient probe 1 / 2 (`OPEN` = no probe) | `skinTemperature`, `skinProbe` |
| `28.3` | air temperature | `airTemperature` |
| `33.0` / `36.5` | set temperature (DET) / patient control temperature | `setpointTemperature` (DET in air mode, patient in skin mode) |
| `100` | heater power % | `heaterOutputPercent` |
| `N`,`N`,`C` | patient mode (`P`), open bed (`O`), closed bed (`C`) | `controlMode` (`SKIN`/`AIR`), `bedMode` |
| `00` / `063` | humidity set point (`00` = humidifier off) / humidity | `humiditySetpoint`, `relativeHumidity` |
| `D`,`L` | air curtain LED, fan speed | `fanSpeed` |
| `02043` | heat sink sensor resistance | — |
| `0000` | last weight in grams | **never sent** (patient data) |
| `00`,`43` | oxygen set point / oxygen (from software 1.42) | `oxygenSetpoint`, `oxygenConcentration` |
| `000`,`000` | SpO2 / pulse rate (from software 1.42) | **never sent** (patient data) |
| `03` | alarm codes, all active ones | `incubatorAlarms` (`NONE` if none) |
| `00` | end of the line | — |

**Not in the line**, so no longer reported: door, power source, battery, humidifier status, fault names. A power failure stops the line ("all serial communication will cease"), so *No data received* opens. **What the alarm codes mean is not in the manual**: the dashboard shows the code, not a name.

**Mistake found in the manual:** it says the four oxygen/SpO2/pulse fields exist only from software 1.42, but its own example says 1.40 and has them. The parser follows the text; the simulator sends 1.42.

```powershell
.\network\.venv\Scripts\python.exe network\simulator\incubator_serial_simulator.py
```

```powershell
.\network\.venv\Scripts\python.exe network\gateway\incubator_serial_gateway.py
```

Start the simulator with `--incubator-mode skin` for skin control. The incubator model (temperatures, humidity, oxygen) is shared with `simulator/rest_equipment_simulator.py`, which is no longer started.

The scenarios are listed in [Scenarios](#scenarios) below. The backend checks every reading against the machine's rules and publishes each stored reading over its SSE endpoint, so the dashboard updates without polling.

All simulators and gateways use loopback for local development. A real deployment needs device-specific register maps or protocol adapters, authenticated HTTPS to the backend, and an offline queue before it is used beyond this demo.

## Scenarios

Start a simulator with `--scenario <name>` to show an alarm. Each event repeats: most last 45 s of every 120 s; the door scenario leaves the door open 200 s of every 300 s, longer than the 3-minute door alarm of the TSX manuals.

| Scenario | Fridge (Modbus TCP) | Freezer (Modbus ASCII) | Incubator (RS-232) | Alarm |
|---|:-:|:-:|:-:|---|
| `normal` | ✅ | ✅ | ✅ | none (default) |
| `warm-excursion` | ✅ | | | *High temperature* (> 5.5 °C) |
| `temperature-excursion` | | ✅ | ✅ | freezer warm alarm; incubator high/low air or baby hot/cold |
| `door-left-open` | ✅ | ✅ | | *Door open too long* after 180 s |
| `power-failure` | ✅ | ✅ | ✅ | *Mains power lost* (critical) at once; incubator: the line stops → *No data received* |
| `device-fault` | ✅ probe fault | ✅ refrigeration system failure | | *Device fault* (critical) |
| `device-alarm` | | | ✅ alarm code 03 | *Incubator alarm* (critical) |
| `probe-failure` | | ✅ control probe fail | | *Device fault* (critical) |
| `battery-low` | ✅ | ✅ | | *Battery low* (warning) at once |
| `dirty-filter` | | ✅ | | *Clean filter* (warning) |
| `compressor-hot` | | ✅ | | *Compressor health* (warning) |
| `skin-probe-off` | | | ✅ | probe 1 `OPEN`, no skin temperature (no rule) |
| `oxygen-drop` | | | ✅ | *Oxygen off setpoint* (more than 3 %) |

Example:

```powershell
.\network\.venv\Scripts\python.exe network\simulator\modbus_machine_simulator.py --scenario warm-excursion
```

The backend opens an alarm once the value has stayed outside the limit for the rule's alarm delay, and closes it once the value has stayed back in range, past the dead band, for the clear delay. The events are compressed in time: a real power cut takes tens of minutes to warm a fridge.

## API key

The backend only accepts readings with its device API key in the `X-Api-Key` header (gateways
cannot log in like people). The gateways read it from the environment
variable `WERKMONITOR_API_KEY`; without it they use the local development key
`local-dev-only-intake-key`, which matches the backend default (`INTAKE_API_KEY`). Set both to a
long random value outside local development. See [docs/security/README.md](../docs/security/README.md).
