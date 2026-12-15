# WerkMonitor

WerkMonitor watches three kinds of hospital equipment and raises an alarm when something goes wrong:

| Machine | ID | Connected by | Main value |
|---|---|---|---|
| Blood bank refrigerator | `BBR-001` | Modbus TCP, through a Python gateway | storage temperature, 2–5.5 °C |
| Ultra-low temperature freezer | `ULT-001` | **Modbus ASCII**, its real serial interface from the manual, through a Python gateway | chamber temperature, −90 to −70 °C |
| Neonatal incubator | `NICU-001` | **RS-232 data line**, its real serial output from the service manual, through a Python gateway | air temperature, ± setpoint |

Each machine speaks its own interface; the gateways **translate** it into one clean JSON format for the backend. The machines are **simulated**. All alarm limits come from the real manufacturer manuals (Thermo Scientific TSX, GE Giraffe OmniBed); every number and page is listed in [docs/sources.md](docs/sources.md). No patient data is stored.

**→ Read the [project documentation](docs/project-documentation.md)** (diagrams, screenshots and how the translation works).

## What it does

- Stores every reading and shows it live on a dashboard (cards, trend chart, machine status).
- Checks each reading against the machine's alarm rules: high/low limits, distance from the setpoint, states such as *door open* or *on battery*, and *no data*.
- Opens an alarm only after its delay and closes it only after the value is back past a dead band, so short disturbances don't cause false alarms.
- Notifies the people on duty, and escalates when nobody acknowledges the alarm in time.
- Login with roles (viewer, nurse, technician, admin), maintenance mode, and an audit log that can't be changed.

## Project structure

```
backend/    Spring Boot 4 (Java 17+): REST API, alarm engine, login, database migrations
frontend/   React 19 + TypeScript dashboard (Vite)
network/    Python simulators for the three machines and the Modbus gateway
docs/       Documentation (see below)
```

## Requirements

- Java 17 or newer (developed with JDK 19)
- Node.js 24
- Python 3 with `pymodbus` (see `network/requirements.txt`)
- PostgreSQL 18: either the portable copy started by `.local-tools/local-db.ps1`, or Docker with `compose.yaml`

## Start it

1. **Database**

   ```powershell
   docker compose up -d
   ```

   or, with the portable copy:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\.local-tools\local-db.ps1 start
   ```

2. **Backend** on port 8080. Flyway creates and updates the tables on start.

   ```powershell
   cd backend; .\mvnw.cmd spring-boot:run
   ```

3. **Dashboard**

   ```powershell
   cd frontend; npm install; npm run dev -- --port 5180
   ```

   Open http://localhost:5180.

4. **Simulators**: the Modbus TCP fridge, the Modbus ASCII freezer and the RS-232 incubator, each with its gateway.

   ```powershell
   .\start-simulators.cmd
   ```

   To show a fault, start a simulator with a scenario, for example `--scenario door-left-open`, `power-failure` or `battery-low`. The full list is in [network/README.md](network/README.md).

`start-app.cmd` starts steps 1 to 3 in separate windows.

**Login:** the demo accounts and their test passwords are in [docs/security/README.md](docs/security/README.md#demo-accounts-test-values-only).

## Run the tests

```powershell
cd backend; .\mvnw.cmd test
```

```powershell
cd frontend; npm test
```

```powershell
.\network\.venv\Scripts\python.exe -m unittest discover -s network\tests
```

98 automated tests check the password rules, the activation links, the alarm engine, login and roles, the dashboard calculations, and the freezer's Modbus ASCII and the incubator's RS-232 translation. See [docs/tests.md](docs/tests.md).

## Documentation

| Document | Content |
|---|---|
| [docs/architecture.md](docs/architecture.md) | How the parts fit together, with a diagram |
| [docs/decisions.md](docs/decisions.md) | The important technical decisions and why |
| [docs/machines/README.md](docs/machines/README.md) | The three machines: what is measured, the alarm limits, test runs |
| [docs/security/README.md](docs/security/README.md) | Login, roles, no-data alarm, maintenance mode |
| [docs/tests.md](docs/tests.md) | Automated tests and results |
| [docs/sources.md](docs/sources.md) | Every source, with page numbers |
| [docs/project-documentation.md](docs/project-documentation.md) | **Project documentation** with diagrams and screenshots |
| [network/README.md](network/README.md) | Simulators, scenarios and the Modbus register map |
