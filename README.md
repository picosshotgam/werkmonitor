# WerkMonitor

**Monitoring hospital equipment by translating each machine's own data interface.**

Hospitals keep blood, vaccines and newborn babies in machines that must stay in a narrow temperature range. Each machine has an alarm, but only on the device itself. WerkMonitor reads every machine through **its real data interface**, translates it into one common format, and alerts staff when a limit from the manufacturer's manual is broken.

![Live alarm on the dashboard](docs/images/alarm.gif)

*The blood fridge warms up: the card turns orange, an alarm opens and a pop-up appears, live, without reloading.*

## The strong point: translating three machine languages

| Machine | ID | Real interface | What the gateway does |
|---|---|---|---|
| Blood bank refrigerator (Thermo Scientific TSX) | `BBR-001` | Modbus TCP *(own design: the real device only has alarm contacts)* | reads registers and coils |
| Ultra-low temperature freezer (Thermo Scientific TSX) | `ULT-001` | **Modbus ASCII**, from the manual's register table | builds hex frames, checks the LRC checksum, decodes signed numbers and alarm bits |
| Neonatal incubator (GE Giraffe OmniBed) | `NICU-001` | **RS-232 text line**, from the service manual | splits the line, checks every field, drops patient data |

![Raw machine data translated into named values](docs/images/translation.gif)

The machines are **simulated**, but the simulators speak exactly the formats described in the real manuals. **No patient data** is stored: the incubator line contains SpO2 and pulse, and the gateway never forwards them.

## Architecture

![Component diagram](docs/diagrams/3-architecture.png)

Every machine keeps its own interface. A small gateway per interface translates it into **one JSON format** with names and units, so the backend never sees a register or a frame. A new machine type only needs a new gateway.

## What it does

- Stores every reading and shows it live (cards, trend charts with the alarm limits drawn in).
- Checks each reading against alarm rules from the manuals: limits, distance from the setpoint, states like *door open*, and *no data*.
- Avoids false alarms with an alarm delay, a dead band and a clear delay.
- Notifies the staff on duty and escalates when nobody acknowledges in time.
- Login with roles (viewer, nurse, technician, admin), maintenance mode, and an audit log that can't be changed.

| Overview | Freezer (Modbus ASCII) |
|---|---|
| ![Overview](docs/images/overview.png) | ![Freezer](docs/images/freezer.png) |
| **Incubator (RS-232)** | **Alerts** |
| ![Incubator](docs/images/incubator.png) | ![Alerts](docs/images/alerts.png) |

## Tech stack

| Area | Technology |
|---|---|
| Translation | Python 3.14, pymodbus, hand-written Modbus ASCII and RS-232 parsers |
| Backend | Java 17, Spring Boot 4.2, Spring Security, Flyway |
| Database | PostgreSQL 18 |
| Dashboard | React 19, TypeScript, Vite, Server-Sent Events |
| Tests | 98 automated tests: JUnit 5, Mockito, MockMvc, Vitest, Python unittest |

## Documentation

**→ [Project documentation](docs/project-documentation.md)** ([PDF](docs/project-documentation.pdf)): analysis, UML diagrams, the translation step by step, tests, result.

**→ [Projektdokumentation auf Deutsch](docs/projektdokumentation.md)** ([PDF](docs/projektdokumentation.pdf))

| Document | Content |
|---|---|
| [docs/architecture.md](docs/architecture.md) | How the parts fit together |
| [docs/decisions.md](docs/decisions.md) | The important technical decisions and why |
| [docs/machines/README.md](docs/machines/README.md) | The three machines: values, alarm limits, test runs |
| [docs/security/README.md](docs/security/README.md) | Login, roles, no-data alarm, maintenance mode |
| [docs/tests.md](docs/tests.md) | Automated tests and results |
| [docs/sources.md](docs/sources.md) | Every source, with page numbers |
| [network/README.md](network/README.md) | Simulators, scenarios and the register map |

### Manufacturer manuals

| Machine | Manual |
|---|---|
| Blood fridge | [Thermo Scientific TSX Blood Bank Refrigerators (327930H01 Rev. J)](https://documents.thermofisher.com/TFS-Assets/LPD/manuals/327930H01_RevJ_English.pdf) |
| Freezer | [Thermo Scientific TSX Ultra-Low Freezers (328442H01 Rev. L)](https://documents.thermofisher.com/TFS-Assets/LPD/manuals/TSX%20User%20Manual%20EN_revL%20(current).pdf) |
| Incubator | [GE Giraffe OmniBed Service Manual (6600-0343-000)](https://usme.com/wp-content/uploads/2022/06/GE_Giraffe_OmniBed_Technical_Manual.pdf), [Operator's Manual (6600-0342-011)](https://www.1usedmedicalequipment.com/wp-content/uploads/2019/02/GE-Ohmeda-Giraffe-Infant-Incubator-Operator-Manual.pdf) |
| Incubator oxygen | [Dräger Isolette 8000 plus (MU25944)](https://www.draeger.com/Content/Documents/Content/isolette-8000-plus-sw-5n-ifu-mu25944-en.pdf) |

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
