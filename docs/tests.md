# Tests

## Run them

```powershell
cd backend; .\mvnw.cmd test
```

```powershell
cd frontend; npm test
```

```powershell
.\network\.venv\Scripts\python.exe -m unittest discover -s network\tests
```

No database or running server is needed: the tests replace the database with stand-ins (Mockito mocks).

## Result

**98 tests, all passing** (14 December 2026).

| Test file | Tests | What it checks |
|---|---:|---|
| `backend/…/security/PasswordPolicyTest.java` | 8 | Password rules |
| `backend/…/security/ActivationCodesTest.java` | 5 | One-time activation links |
| `backend/…/incident/application/IncidentDetectionServiceTest.java` | 16 | Alarm engine |
| `backend/…/security/LoginAndRolesTest.java` | 16 | Login and roles |
| `frontend/src/utils/metrics.test.ts` | 14 | Dashboard calculations and texts |
| `network/tests/test_modbus_ascii.py` | 13 | Freezer Modbus ASCII frames |
| `network/tests/test_freezer_gateway.py` | 8 | Freezer translation and simulated port |
| `network/tests/test_giraffe_serial.py` | 9 | Incubator RS-232 data line |
| `network/tests/test_incubator_gateway.py` | 9 | Incubator translation, no patient data |
| **Total** | **98** | |

Tools: JUnit 5, AssertJ, Mockito and Spring MockMvc in the backend; Vitest in the dashboard; Python `unittest` for the gateways.

## What each test file checks

### Password rules (8)

At least 8 and at most 128 characters; characters are counted, not bytes (an emoji counts as one); long passphrases with spaces are allowed; common passwords such as `password` or `Krankenhaus` are refused in any case; a password that contains the username is refused. Source: OWASP Authentication Cheat Sheet.

### Activation links (5)

The code is 256 random bits (43 link-safe characters); 1,000 codes are all different; only the SHA-256 hash is stored, never the code; the hash matches the official SHA-256 test value for `abc` (FIPS 180-2).

### Alarm engine (16)

With the real limits from the manuals:

- **Opening:** the fridge alarm opens at 5.6 °C but not at 5.5 °C; the low alarm opens below 2 °C; the alarm delay waits, then opens with the first and the worst value; a reading with the wrong unit (°F) is ignored; maintenance mode opens no alarm.
- **Resolving:** 5.4 °C is still inside the dead band (limit 5.5, dead band 0.2), so the alarm stays open; it resolves only after the clear delay.
- **States:** *on battery* opens an alarm; *device fault* opens for any code except `NONE`.
- **Setpoint and mode:** the incubator air alarm opens at +1.6 °C over the setpoint but not at exactly +1.5 °C; it does not apply in skin mode; the 38 °C rule applies only while the setpoint is below 37 °C.

### Login and roles (16)

With the real security configuration, without a database:

- **Login:** right password → logged in and recorded; wrong password → refused and counted; an unknown user gets the **same** message (nobody can find out which usernames exist); the 5th wrong password locks the account; a locked or disabled account can't log in even with the right password; a login without CSRF token is refused.
- **Roles:** without login nothing can be seen; every role can see the machines; only the admin can open the Users page; a viewer can't acknowledge an alarm, a nurse can; only a technician or admin can start maintenance.
- **Checked on every request:** a role changed by the admin works at once; a disabled account is logged out at once; a temporary password must be changed first.
- **Machines:** readings need the device API key; a wrong key or a person's login is refused.

### Dashboard calculations (14)

- **Normal range on the cards:** fridge 2–5.5 °C; incubator at setpoint 36.8 °C → 33.8–38.0 °C (the 38 °C limit is tighter than 36.8 + 1.5 = 38.3); at setpoint 35.0 °C → 32.0–36.5 °C; air limits are hidden in skin mode.
- **Outside the limit:** 5.6 °C is out, 5.5 °C is in; 1.9 °C is too cold; a missing reading is never an alarm; *battery* is an alarm, *mains* is not.
- **Texts the nurse reads:** `> 5,5 °C`, `> 1,5 °C above setpoint`, `air mode only`, `+1,6 °C from setpoint`, `Power Source: Battery`.

### Freezer Modbus ASCII frames (13)

Built from the examples printed in the freezer manual (Appendix D):

- **Requests:** six request frames from the manual are rebuilt exactly, check sum included (e.g. `:190305300002AD`).
- **Data:** the setpoints `FFFFFCE0` → −80.0 °C, `FFFFFD44` → −70.0 °C, `FFFFFC7C` → −90.0 °C; the display temperature in whole degrees (−78 °C); product ID 123456; line voltage 228 V.
- **Mistakes in the manual:** its 2-register answers have a wrong check sum, and its 1-register answer is one byte short. The tests prove both, and that the gateway refuses such frames.
- **Broken frames:** a changed character, a missing `:`, bad hex, an answer from another device, an error answer — all refused.

### Freezer translation and simulated port (8)

Each register becomes the right named value: −80.0 °C setpoint, 228 V, door from `0x670` b9, power from `0x66F` b1, battery low b5, clean filter b12, compressor health b7, device faults b4 and b15. The freezer's own 3-minute door alarm bit (b3) is **not** taken as "door open". The simulated port answers every register the gateway reads, refuses unknown addresses with error code 2, ignores other devices, and reports 0 V during a power failure.

### Incubator RS-232 data line (9)

Built from the example line printed in the incubator's service manual (Appendix C): every field is read (product, temperatures, `OPEN` = no probe, modes, heater, humidity, fan, weight, oxygen, alarm codes, the closing `00`). No alarm, one alarm and several alarms. Broken lines (unknown product, no `00` at the end, too short, bad temperature, mode or fan letter, bad version) are refused. **Mistake found in the manual:** it says the oxygen fields come only from software 1.42, but its own example says 1.40 and has them; read strictly, the extra fields look like alarm codes. The simulator sends 1.42.

### Incubator translation (9)

Air mode compares with the set temperature (DET), skin mode with the skin set temperature; `OPEN` sends no skin temperature; humidifier off (`00`) sends no humidity setpoint; oxygen `0`/`0` (no oxygen module) sends no oxygen; several alarm codes are joined. **SpO2, pulse rate and weight are never forwarded** (patient data).

## Do the tests really find bugs?

A test that never fails is worthless. So each test file was checked by breaking the code on purpose:

| Bug put in on purpose | Tests that failed |
|---|---:|
| Alarm engine: alarm at **≥** 5.5 °C instead of **>** 5.5 °C | 2 |
| Dashboard: low limit calculated as base **−** limit instead of **+** | 3 |
| Security: a nurse allowed to open the Users page | 2 |
| Freezer: check sum calculated as sum instead of minus sum | 9 |
| Incubator: gateway forwards SpO2 | 1 |

After each check the code was restored and all tests passed again.

## Tests with the running system

Besides the automated tests, every alarm was tested end to end with the simulators: database, backend, gateway and dashboard running, a scenario started, and the alarm checked in the database and on screen. The test runs with times are in [machines/README.md](machines/README.md#incident-test). Examples:

| Scenario | Expected | Seen |
|---|---|---|
| `door-left-open` (fridge) | *Door open too long* after 180 s | opened after 181 s |
| `door-left-open` (freezer, Modbus ASCII) | after 180 s | opened after 181 s |
| `oxygen-drop` (incubator) | more than 3 % below setpoint | opened at −3.1 %, resolved afterwards |
| `compressor-hot` (freezer, Modbus ASCII) | *Compressor health* at once | opened at once, resolved after 45 s |
| `battery-low` (fridge and freezer) | *Battery low* at once | both opened at once and resolved after 45 s |
| `device-alarm` (incubator, RS-232) | *Incubator alarm* at once (code 03) | opened at once, resolved after the event |
| `power-failure` (incubator, RS-232) | data stops → *No data received* | opened after about 12 s, resolved when data came back |

## Not tested automatically

| Part | Why not |
|---|---|
| Database migrations and SQL | Needs a real PostgreSQL in the test (e.g. Testcontainers with Docker). Checked by starting the backend, which runs every migration. |
| Notification worker and no-data monitor | Time-based background jobs; checked in the test runs above. |
| Simulators | Test tools themselves (the freezer's simulated port is tested, see above). |
| Dashboard screens | Checked by hand in the browser. |
