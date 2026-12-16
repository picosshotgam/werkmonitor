# WerkMonitor: Project Documentation

**Monitoring hospital equipment by translating each machine's own data interface**

![Screenshot 1: overview with a live alarm](images/overview.png)

*Screenshot 1: overview with a live alarm*

---

## Contents

1. [Introduction](#1-introduction)
2. [Project planning](#2-project-planning)
3. [Analysis](#3-analysis)
4. [Design](#4-design)
5. [Implementation: the translation layer](#5-implementation-the-translation-layer)
6. [Quality assurance](#6-quality-assurance)
7. [Result and outlook](#7-result-and-outlook)
8. [Sources: manufacturer documentation](#8-sources-manufacturer-documentation)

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

![Figure 1: Context diagram](diagrams/1-context.png)

*Figure 1: Context diagram: three machines, three data formats*

Each machine speaks a different data format. The backend must not need to know any of them, so a **translation layer** sits in between.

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

Each role can do everything the role above it can, plus more (the hollow arrows mean "is a kind of").

![Figure 2: UML use case diagram](diagrams/2-use-case.png)

*Figure 2: UML use case diagram*

---

## 4. Design

### 4.1 Architecture

![Figure 3: Component diagram](diagrams/3-architecture.png)

*Figure 3: Component diagram (system architecture)*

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

![Figure 4: UML sequence diagram](diagrams/4-sequence.png)

*Figure 4: UML sequence diagram: the path of one reading*

### 4.4 Live data: how often and how fast

The system watches the machines **live**, around the clock. A new reading arrives every few seconds:

| Machine | New reading every | Who starts it |
|---|---|---|
| Blood fridge | **5 s** | the gateway asks the machine |
| Freezer | **2 s** | the gateway asks the machine |
| Incubator | **2 s** | the machine sends its line on its own |

Each reading goes through the same steps, right away:

1. The gateway translates it and sends it to the backend.
2. The backend stores it and checks every alarm rule at once.
3. The backend **pushes** it to every open dashboard over one live connection (Server-Sent Events). Nobody has to press reload.
4. The card, the trend chart and the alarm list update. A new alarm shows a pop-up.

**When data stops:** every 5 seconds the backend checks when each machine last sent data. If nothing came for too long, it opens a **"No data received"** alarm: after **30 s** for the fridge, **12 s** for the freezer and the incubator. A silent machine is treated as a problem, never as "all fine".

**When the connection drops:** the dashboard reconnects on its own and reloads the latest state.

### 4.5 The life of an alarm

Real alarm systems avoid "alarm fatigue": an alarm must not flicker on and off for one bad value. Each rule therefore has an **alarm delay**, a **dead band** and a **clear delay**.

![Figure 5: UML state diagram](diagrams/5-alarm-states.png)

*Figure 5: UML state diagram: the life cycle of an alarm*

### 4.6 Database

![Figure 6: Entity-relationship diagram](diagrams/6-database.png)

*Figure 6: Entity-relationship diagram (main tables)*

Users, the audit log and notification contacts are separate tables, not linked to machines. Readings are stored as **JSONB**, so a new machine with new values needs no database change. The incident history is **append-only**: nothing is overwritten.

---

## 5. Implementation: the translation layer

This is the heart of the project. Each gateway turns raw machine data into named values.

![Animation: raw machine data translated into named values](images/translation.gif)

*Animation: the real example data of each machine and what the gateway makes of it*

### 5.1 Blood fridge: Modbus TCP

The fridge keeps its values in numbered **registers** (numbers) and **coils** (on/off switches). The gateway reads them every few seconds.

| Raw data | Meaning | Translated to |
|---|---|---|
| register 0 = `41` | temperature in tenths of a degree | `internalTemperature: 4.1 °C` |
| coil 0 = `1` | door switch | `doorStatus: OPEN` |
| coil 2 = `0` | no mains power | `powerSource: BATTERY` |

![Screenshot 2: blood fridge with an active high-temperature alarm](images/fridge.png)

*Screenshot 2: blood fridge with an active high-temperature alarm*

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

![Screenshot 3: freezer page, values read over Modbus ASCII](images/freezer.png)

*Screenshot 3: freezer page, values read over Modbus ASCII*

### 5.3 Incubator: RS-232 text line (real interface)

The incubator's service manual (GE Giraffe OmniBed, Appendix C) shows one text line sent **every 2 seconds**:

```
HYB_1.42,36.4,OPEN,36.8,36.8,36.5,050,N,N,C,70,070,D,L,02043,0000,30,30,000,000,00
```

![Figure 7: Data flow diagram](diagrams/7-incubator-data-flow.png)

*Figure 7: Data flow diagram: how the incubator line is translated*

The gateway splits the line at the commas, checks every field (letters, numbers, the closing `00`), picks the right setpoint for the current mode, and **never forwards patient data**.

![Screenshot 4: incubator page, values read from the RS-232 line](images/incubator.png)

*Screenshot 4: incubator page, values read from the RS-232 line*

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

![Screenshot 5: alerts page with the full history](images/alerts.png)

*Screenshot 5: alerts page with the full history*

![Screenshot 6: users page with roles](images/users.png)

*Screenshot 6: users page with roles*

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

## 8. Sources: manufacturer documentation

Every register, field and alarm limit comes from these public manuals. Click to read them.

| Machine | Document | Used for |
|---|---|---|
| Blood fridge | [Thermo Scientific TSX Blood Bank Refrigerators, Installation and Operation (327930H01 Rev. J)](https://documents.thermofisher.com/TFS-Assets/LPD/manuals/327930H01_RevJ_English.pdf) | alarm limits, alarm types |
| Freezer | [Thermo Scientific TSX Ultra-Low Freezers, Installation and Operation (328442H01 Rev. L)](https://documents.thermofisher.com/TFS-Assets/LPD/manuals/TSX%20User%20Manual%20EN_revL%20(current).pdf) | Modbus ASCII protocol and registers (Appendix D), alarm limits |
| Incubator | [GE Giraffe OmniBed Service Manual (6600-0343-000)](https://usme.com/wp-content/uploads/2022/06/GE_Giraffe_OmniBed_Technical_Manual.pdf) | RS-232 data line (Appendix C, pp. 249–251) |
| Incubator | [GE Giraffe OmniBed Operator's Manual (6600-0342-011)](https://www.1usedmedicalequipment.com/wp-content/uploads/2019/02/GE-Ohmeda-Giraffe-Infant-Incubator-Operator-Manual.pdf) | alarm limits (pp. 1-11 to 1-16) |
| Incubator | [Dräger Isolette 8000 plus, Instructions for use (MU25944)](https://www.draeger.com/Content/Documents/Content/isolette-8000-plus-sw-5n-ifu-mu25944-en.pdf) | oxygen alarm limit |

The manuals belong to their manufacturers, so they are linked here, not copied into the repository. Every number used, with its page, is listed in [sources.md](sources.md), together with the standards and guidelines (alarm management, OWASP, blood storage rules).
