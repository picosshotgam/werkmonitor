# Architecture

## Overview

```mermaid
flowchart LR
    subgraph Machines["Machines (simulated)"]
        BBR["Blood fridge BBR-001<br/>Modbus TCP"]
        ULT["Freezer ULT-001<br/>Modbus ASCII (serial)"]
        NICU["Incubator NICU-001<br/>RS-232 data line (serial)"]
    end

    GW["Fridge gateway<br/>(Python)"]
    GW2["Freezer gateway<br/>(Python)"]
    GW3["Incubator gateway<br/>(Python)"]

    subgraph Backend["Backend: Spring Boot, port 8080"]
        IN["Reading intake<br/>POST /api/v1/machines/{id}/measurements"]
        AE["Alarm engine<br/>(rules, delays, dead band)"]
        ND["No-data monitor<br/>(every 5 s)"]
        NW["Notification worker<br/>(every 2 s)"]
        API["REST API + live stream (SSE)"]
        SEC["Login, roles, CSRF<br/>(Spring Security)"]
    end

    DB[("PostgreSQL<br/>Flyway V1–V31")]
    UI["Dashboard<br/>React + TypeScript"]
    PEOPLE["Staff on duty<br/>(log / webhook)"]

    BBR -- "Modbus registers + coils" --> GW
    GW -- "HTTP JSON + API key" --> IN
    ULT -- "ASCII frames :19 03 0530…" --> GW2
    GW2 -- "HTTP JSON + API key" --> IN
    NICU -- "ASCII line HYB_1.42,36.5,…,00" --> GW3
    GW3 -- "HTTP JSON + API key" --> IN
    IN --> AE
    AE --> DB
    IN --> DB
    ND --> DB
    NW --> DB
    NW --> PEOPLE
    API --> DB
    UI -- "login, REST, SSE" --> SEC --> API
```

Each machine speaks its own interface. The gateways **translate** raw registers into named values with units, so the backend only knows one format. The machines only send data in. People only read and act through the dashboard. The database is the single place where readings, alarms and the audit trail live.

## The parts

| Part | Technology | Job |
|---|---|---|
| Simulators | Python 3, `pymodbus` | Behave like the three machines. They send realistic values and can play fault scenarios (door left open, power failure, battery low…). |
| Fridge gateway | Python 3, `pymodbus` | Reads the fridge's Modbus TCP registers every few seconds, turns them into named values with units, and sends them to the backend. |
| Freezer gateway | Python 3, own Modbus ASCII code (`network/modbus_ascii.py`) | Reads the freezer's registers as listed in its manual (Appendix D), checks each frame's LRC, decodes signed values, tenths and alarm bits, and sends named values. |
| Backend | Java 17+, Spring Boot 4, Spring Security, JDBC | Receives readings, checks the alarm rules, stores everything, notifies people, serves the dashboard. |
| Database | PostgreSQL 18, Flyway | Tables and alarm rules, created and updated by numbered migrations (`V1`–`V29`). |
| Dashboard | React 19, TypeScript, Vite, ECharts | Live cards, trend chart, alarm list, acknowledgement, maintenance mode, users page. |

## Backend packages

The backend is split by feature. Most features have three layers: `api` (HTTP controllers), `application` (logic), `persistence` (SQL).

| Package | Content |
|---|---|
| `measurement` | Reading intake, readings history, the live stream (SSE) |
| `incident` | Alarm rules, the alarm engine, the no-data monitor, acknowledgement, incident history |
| `notification` | Notifies contacts and escalates unacknowledged alarms |
| `equipment` | Machine list and overview |
| `statistics` | Counters: door openings, highest/lowest temperature, battery |
| `maintenance` | Maintenance mode (no new alarms while a technician works on a machine) |
| `security` | Login, roles, passwords, activation links, device API key, users page |
| `audit` | Audit log of who did what |

## What happens with one reading

1. A machine (or the gateway) sends `POST /api/v1/machines/{id}/measurements` with the `X-Api-Key` header. The JSON holds a sequence number, the time it was measured, and the values, e.g. `"internalTemperature": {"value": 4.1, "unit": "°C"}`.
2. The backend checks the key and the data, then stores the reading in `measurement_batches`. A sequence number that already arrived is refused, so a resent reading is never counted twice.
3. In the **same database transaction** the alarm engine checks every enabled rule of that machine:
   - Is the value outside the limit? Does the rule apply in the current mode (e.g. *air mode only*)?
   - Has it been outside for the **alarm delay**? Then it opens an incident.
   - Is an open incident back in range, past the **dead band**, for the **clear delay**? Then it resolves it.
   - Every step is written to `incident_events`, which can only be added to, never changed.
4. After the transaction commits, the reading and the number of open alarms go out over the live stream (`GET /api/v1/measurements/stream`, Server-Sent Events). Every open dashboard updates at once.
5. Separately, the **notification worker** (every 2 s) sends new alarms to level-1 contacts and escalates to level 2 when nobody acknowledged in time. The **no-data monitor** (every 5 s) opens an alarm when a machine stops sending.

This flow is also drawn in [machines/images/incident-flow.svg](machines/images/incident-flow.svg).

## Database tables

| Table | Content |
|---|---|
| `equipment` | The three machines |
| `measurement_batches` | Every reading (values stored as JSONB) |
| `incident_rules` | Alarm rules: metric, operator, limit, delays, dead band, condition, severity |
| `incidents` | Alarms: opened, peak value, acknowledged, resolved |
| `incident_events` | Audit trail of each alarm (append-only, protected by database triggers) |
| `notification_contacts` | Who is notified, at which level, by which channel |
| `maintenance_windows` | Maintenance periods |
| `statistics_resets` | When a counter was reset, and by whom |
| `app_users` | Staff accounts: role, password hash (Argon2id), lock and activation state |
| `audit_log` | Logins, logouts, user changes, maintenance |

## Security in short

- **People** log in with a session cookie (HttpOnly, SameSite=Strict). Actions need a CSRF token.
- **Machines** can't log in: they send an API key, which is compared in constant time.
- The role is checked again on **every request** from the database, so a change by an admin works at once.
- Anything not allowed in the rules is refused (deny by default).

Details: [security/README.md](security/README.md).
