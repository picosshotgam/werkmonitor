# WerkMonitor: Project Documentation

**Monitoring hospital equipment by translating each machine's own data interface**

Portfolio project · structured like a German IHK project report · December 2026

![Overview with a live alarm](images/overview.png)

---

## Contents

1. [Introduction](#1-introduction)
2. [Project planning](#2-project-planning)
3. [Analysis](#3-analysis)
4. [Design](#4-design)
5. [Implementation: the translation layer](#5-implementation-the-translation-layer)
6. [Quality assurance](#6-quality-assurance)
7. [Result and outlook](#7-result-and-outlook)

---

## 1. Introduction

### 1.1 Starting point

Hospitals keep blood, vaccines and newborn babies in machines that must stay within a narrow temperature range. Each machine has its own alarm, but only **on the device itself**. If nobody is standing next to it, a warm blood fridge can go unnoticed for hours.

The machines *can* report their data, but every manufacturer does it differently: registers, serial frames, text lines. There is no common format.

### 1.2 Goal

Build one system that:

- **reads every machine through its own real interface** and translates it into one common format,
- checks the values against the **alarm limits from the manufacturers' manuals**,
- shows everything live on one dashboard and alerts staff when a limit is broken.

### 1.3 Scope

| Machine | ID | Real interface used |
|---|---|---|
| Blood bank refrigerator (Thermo Scientific TSX) | `BBR-001` | Modbus TCP *(own design: the real device only has alarm contacts)* |
| Ultra-low temperature freezer (Thermo Scientific TSX) | `ULT-001` | **Modbus ASCII** over its serial port, from the manual's register table |
| Neonatal incubator (GE Giraffe OmniBed) | `NICU-001` | **RS-232 text line**, from the service manual |

The machines are **simulated**, but their simulators speak exactly the formats described in the real manuals. **No patient data** is stored.

---

## 2. Project planning

### 2.1 Phases

| Phase | Result |
|---|---|
| Analysis | Requirements, machines chosen, manuals collected |
| Design | Architecture, database, alarm logic, translation per machine |
| Implementation | Simulators and gateways (Python), backend (Java), dashboard (React) |
| Quality assurance | 98 automated tests, end-to-end alarm tests |
| Documentation | This document, README, architecture and decision records |

### 2.2 Tools and technologies

| Area | Technology |
|---|---|
| Translation (gateways, simulators) | Python 3.14, pymodbus, hand-written Modbus ASCII and RS-232 parsers |
| Backend | Java 17, Spring Boot 4.2, Spring Security, Flyway |
| Database | PostgreSQL 18 |
| Dashboard | React 19, TypeScript, Vite, Server-Sent Events |
| Tests | JUnit 5, Mockito, Spring MockMvc, Vitest, Python unittest |

---

## 3. Analysis

### 3.1 The core problem

```mermaid
flowchart LR
    A["Fridge<br/>registers + coils"] -.-> X{{"Three different<br/>languages"}}
    B["Freezer<br/>hex frames"] -.-> X
    C["Incubator<br/>text line"] -.-> X
    X -.-> D["One system that<br/>understands all of them"]
```

Each machine speaks a different "language". The backend must not need to know any of them, so a **translation layer** sits in between.

### 3.2 Requirements

**Must have**
- Read each machine through its real interface and translate it into named values with units
- Alarm limits taken from the manufacturer manuals (every number with its page)
- Live dashboard; alarms that open, notify, escalate and close on their own
- Login with roles; every action recorded

**Must not**
- Store patient data (the incubator line contains SpO2 and pulse rate: they are dropped)
- Invent values the real interface does not deliver

### 3.3 Who uses the system

Each role can do everything the role before it can, plus more:

```mermaid
flowchart LR
    V["👁 <b>Viewer</b><br/>ward display<br/><br/>sees machines,<br/>values and alarms"]
    N["👩‍⚕️ <b>Nurse</b>"]
    T["🔧 <b>Technician</b>"]
    A["🔑 <b>Admin</b>"]
    V -- "+ acknowledge alarms" --> N
    N -- "+ maintenance mode<br/>+ reset counters" --> T
    T -- "+ manage users<br/>and roles" --> A
```

---

## 4. Design

### 4.1 Architecture

```mermaid
flowchart LR
    subgraph M["Machines (simulated)"]
        F["🧊 Blood fridge"]
        Z["❄️ Freezer"]
        I["👶 Incubator"]
    end

    subgraph G["Translation layer (Python)"]
        GF["Fridge gateway"]
        GZ["Freezer gateway"]
        GI["Incubator gateway"]
    end

    F -- "Modbus TCP" --> GF
    Z -- "Modbus ASCII" --> GZ
    I -- "RS-232 text" --> GI

    GF & GZ & GI -- "one JSON format<br/>+ API key" --> B["Backend<br/>Spring Boot"]
    B <--> DB[("PostgreSQL")]
    B -- "live stream" --> D["Dashboard<br/>React"]
    B -- "alerts" --> P["Staff on duty"]
```

**Key idea:** every machine keeps its own interface. A small gateway per interface translates it into **one JSON format** with names and units. The backend never sees a register or a frame. Adding a new machine type only means writing a new gateway.

### 4.2 The common format

Whatever the machine sends, the backend receives the same shape:

```json
{
  "sequenceNumber": 1765836000123,
  "measurements": {
    "chamberTemperature": { "value": -80, "unit": "°C" },
    "doorOpen":           { "value": false },
    "powerSource":        { "value": "MAINS" }
  }
}
```

### 4.3 The path of one reading

```mermaid
sequenceDiagram
    participant M as Machine
    participant G as Gateway
    participant B as Backend
    participant DB as Database
    participant D as Dashboard

    G->>M: ask for data (or listen)
    M-->>G: raw data (registers / frame / text line)
    G->>G: check and translate
    G->>B: POST JSON + API key
    B->>B: check every alarm rule
    B->>DB: store reading (+ open or close alarm)
    B-->>D: live update
    D->>D: card turns orange / red
```

### 4.4 The life of an alarm

Real alarm systems avoid "alarm fatigue": an alarm must not flicker on and off for one bad value. Each rule therefore has an **alarm delay**, a **dead band** and a **clear delay**.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Normal
    Normal --> Waiting: value outside limit
    Waiting --> Normal: back in time
    Waiting --> Active: still outside<br/>after alarm delay
    Active --> Clearing: back inside,<br/>past dead band
    Clearing --> Active: outside again
    Clearing --> Resolved: normal for<br/>the clear delay
    Resolved --> [*]

    note right of Active
        Staff are notified.
        Not acknowledged in time:
        escalated to the next level.
    end note
```

### 4.5 Database

```mermaid
erDiagram
    EQUIPMENT ||--o{ MEASUREMENT_BATCHES : "sends"
    EQUIPMENT ||--o{ INCIDENT_RULES : "has"
    EQUIPMENT ||--o{ MAINTENANCE_WINDOWS : "can be in"
    INCIDENT_RULES ||--o{ INCIDENTS : "opens"
    INCIDENTS ||--o{ INCIDENT_EVENTS : "history"

    EQUIPMENT {
        text machine_id PK
        text display_name
        text equipment_type
    }
    MEASUREMENT_BATCHES {
        uuid id PK
        text machine_id FK
        bigint sequence_number
        jsonb measurements
    }
    INCIDENT_RULES {
        uuid id PK
        text machine_id FK
        text metric_key
        text comparison_operator
        numeric threshold_value
        int alarm_delay_seconds
        numeric deadband
    }
    INCIDENTS {
        uuid id PK
        uuid rule_id FK
        text status
        numeric peak_value
        timestamp acknowledged_at
    }
    INCIDENT_EVENTS {
        uuid id PK
        uuid incident_id FK
        text event_type
        text actor
    }
    MAINTENANCE_WINDOWS {
        uuid id PK
        text machine_id FK
        text reason
        timestamp ends_at
    }
```

Users, the audit log and notification contacts are separate tables, not linked to machines. Readings are stored as **JSONB**, so a new machine with new values needs no database change. The incident history is **append-only**: nothing is overwritten.

---

## 5. Implementation: the translation layer

This is the heart of the project. Each gateway turns raw machine data into named values.

### 5.1 Blood fridge: Modbus TCP

The fridge keeps its values in numbered **registers** (numbers) and **coils** (on/off switches). The gateway reads them every few seconds.

| Raw data | Meaning | Translated to |
|---|---|---|
| register 0 = `41` | temperature in tenths of a degree | `internalTemperature: 4.1 °C` |
| coil 0 = `1` | door switch | `doorStatus: OPEN` |
| coil 2 = `0` | no mains power | `powerSource: BATTERY` |

### 5.2 Freezer: Modbus ASCII (real interface)

The freezer manual (Thermo Scientific TSX, Appendix D) describes a serial protocol where every message is **hex text with a checksum**:

```
request :  : 19 03 0530 0002 AD  ⏎      "device 0x19, read 2 registers from 0x0530"
answer  :  : 19 03 04 FFFFFCE0 06 ⏎
                       └──┬───┘ └ checksum (LRC)
                  -800 tenths = -80.0 °C
```

The gateway:
1. builds the request and its checksum (**LRC** = minus the sum of all bytes),
2. **refuses** any answer with a wrong checksum, wrong device or broken hex,
3. decodes signed 32-bit numbers, tenths of a degree and single **alarm bits** into names.

| Register (manual page) | Translated to |
|---|---|
| `0x500` chamber temperature (p. 70) | `chamberTemperature` |
| `0x530 / 0x538 / 0x53C` setpoints (p. 63–64) | `setpointTemperature`, `warmAlarmSetpoint`, `coldAlarmSetpoint` |
| `0x514` alarm bits (p. 71) | `batteryStatus`, `filterStatus`, `compressorHealth`, `deviceFault` |
| `0x670` bit 9 (p. 73) | `doorOpen` |

![Freezer page: values read over Modbus ASCII](images/freezer.png)

### 5.3 Incubator: RS-232 text line (real interface)

The incubator's service manual (GE Giraffe OmniBed, Appendix C) shows one text line sent **every 2 seconds**:

```
HYB_1.42,36.4,OPEN,36.8,36.8,36.5,050,N,N,C,70,070,D,L,02043,0000,30,30,000,000,00
```

```mermaid
flowchart LR
    L["HYB_1.42, 36.4, OPEN, 36.8, …"]
    L --> A["36.4 (probe 1) → skinTemperature"]
    L --> C["36.8 (air) → airTemperature"]
    L --> D["N (mode) → controlMode: AIR"]
    L --> E["30, 30 → oxygenSetpoint,<br/>oxygenConcentration"]
    L --> Y["alarm codes → incubatorAlarms"]
    L --> X["000, 000 → SpO2 and pulse<br/>❌ patient data, dropped"]
```

The gateway splits the line at the commas, checks every field (letters, numbers, the closing `00`), picks the right setpoint for the current mode, and **never forwards patient data**.

![Incubator page: values read from the RS-232 line](images/incubator.png)

### 5.4 Being honest about what the interface does **not** give

Values that a real interface does not deliver were **removed, not invented**:

| Machine | Not in the real interface | What the system does instead |
|---|---|---|
| Freezer | room temperature, battery %, door timer | times the door itself (alarm after 180 s) |
| Incubator | door, power source, names of alarm codes | power loss = data stops → "No data received" alarm |

### 5.5 Backend and dashboard

- **Alarm engine:** compares each value with its rule (greater than, less than, deviates from setpoint, equals, no data), only in the right mode (e.g. air vs. skin control), with delay and dead band.
- **Background jobs:** notification and escalation every 2 s, "no data" check every 5 s.
- **Security:** Argon2id passwords, roles checked on every request, CSRF protection, account lock after 5 wrong passwords, audit log.
- **Dashboard:** live updates without reloading, a pop-up for every new alarm, trend charts with the alarm limits drawn in.

![Fridge with an active high-temperature alarm](images/fridge.png)

---

## 6. Quality assurance

### 6.1 Automated tests: 98, all passing

| Area | Tests | Example of what is checked |
|---|---:|---|
| Alarm engine | 16 | 5.6 °C opens the fridge alarm, 5.5 °C does not |
| Login and roles | 16 | a nurse cannot open the Users page |
| Passwords, activation links | 13 | common passwords are refused |
| Dashboard calculations | 14 | the normal range shown on each card |
| **Freezer Modbus ASCII** | **21** | the manual's own example frames, rebuilt byte for byte |
| **Incubator RS-232** | **18** | every field of the manual's example line; SpO2 is never sent |

### 6.2 Do the tests catch real bugs?

Each area was checked by **breaking the code on purpose**:

| Bug put in on purpose | Tests that failed |
|---|---:|
| Alarm at **≥** 5.5 °C instead of **>** 5.5 °C | 2 |
| Freezer checksum calculated wrongly | 9 |
| Incubator gateway forwards SpO2 | 1 |
| Nurse allowed on the admin page | 2 |

### 6.3 Mistakes found in the manufacturer manuals

Building the translation strictly from the manuals revealed errors in them:

- **Freezer manual:** the printed 2-register answers have a wrong checksum; a 1-register answer is one byte short; one alarm bit is missing from the list.
- **Incubator manual:** it says the oxygen fields exist only from software 1.42, but its own example (software 1.40) contains them.

The gateways follow the specification and refuse invalid data instead of guessing.

### 6.4 End-to-end tests

Every alarm was also tested with the whole system running, for example:

| Scenario | Expected | Seen |
|---|---|---|
| Freezer door left open | alarm after 180 s | opened after 181 s |
| Incubator sends alarm code 03 | alarm at once | opened at once, closed afterwards |
| Incubator loses power | data stops → "No data" | opened after about 12 s |

---

## 7. Result and outlook

### 7.1 Result

All requirements are met. Three machines with **three different real interfaces** are translated into one format, checked against the manufacturers' limits, and shown live.

![Alerts page with the full history](images/alerts.png)

![Users page with roles](images/users.png)

### 7.2 What I learned

- Reading technical manuals closely, and spotting where they are wrong
- Industrial protocols (Modbus TCP, Modbus ASCII, RS-232) and checksums
- How alarm systems prevent alarm fatigue (delays, dead bands, escalation)
- Secure login and role-based access following OWASP
- Writing tests that prove they catch real bugs

### 7.3 Outlook

- Connect a real device through a serial-to-network adapter
- Real SMS or push alerts (currently simulated)
- HTTPS and a separate key for each gateway
- Names for the incubator's alarm codes (not in the manual)

---

**Sources:** every limit and register is listed with its manual page in [sources.md](sources.md). More detail: [architecture.md](architecture.md), [decisions.md](decisions.md), [tests.md](tests.md).
