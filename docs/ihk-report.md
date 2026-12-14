# WerkMonitor: monitoring and alarm system for hospital equipment

**Project report** (structure of an IHK *Projektdokumentation*)

| | |
|---|---|
| Author | Faycal Laghrib |
| Training / company | **[TO FILL: company or school, place]** |
| Profession | **[TO FILL: e.g. Fachinformatiker für Anwendungsentwicklung]** |
| Project period | 30 November – 14 December 2026 (first to last commit) |
| Supervisor | **[TO FILL]** |

> Parts marked **[TO FILL]** need information only the author has. No number in this report is invented: every limit comes from the sources in [sources.md](sources.md).

---

## 1. Introduction (Einleitung)

### 1.1 Project environment (Projektumfeld)

**[TO FILL: who the project is for — company, department, or a training project.]**

Hospitals store blood, vaccines and samples in fridges and freezers, and care for premature babies in incubators. If such a machine fails at night (a door left open, a power cut, a broken compressor), blood bags may become unusable, or a baby may get too cold or too hot. The machines have their own alarms, but often only on the device itself, where nobody may hear them.

### 1.2 Goal (Projektziel)

Build a system that:

1. collects readings from different machines in one place,
2. checks them against alarm limits taken from the manufacturer manuals,
3. shows everything live on one screen, and
4. notifies the people on duty, and escalates when nobody reacts.

### 1.3 Scope (Projektabgrenzung)

- Three example machines, **simulated**: blood bank fridge, ultra-low temperature freezer, neonatal incubator. No real device is connected.
- **No patient data.** The incubator's skin temperature is a device value; it is never linked to a patient.
- No approval as a medical device (MDR). WerkMonitor is a secondary monitoring system and does not replace the machines' own alarms.

---

## 2. Planning (Projektplanung)

### 2.1 Phases and time (Projektphasen)

The real order of the work, from the git history:

| Phase | Dates | Work | Hours |
|---|---|---|---:|
| Analysis | 30 Nov – 1 Dec | Machines, signals, protocols; backend skeleton, Modbus simulator | **[TO FILL]** |
| Design and first version | 1 – 3 Dec | Reading intake, dashboard, charts, first alarms | **[TO FILL]** |
| Alarm management | 5 – 8 Dec | Delays, dead band, setpoint alarms, door/power/fault alarms, notifications, escalation | **[TO FILL]** |
| Security | 9 Dec | Login, roles, activation links, no-data alarm, maintenance mode | **[TO FILL]** |
| Real limits from manuals | 10 – 12 Dec | Incubator, freezer, fridge limits from the manuals | **[TO FILL]** |
| Tests, translation and documentation | 14 Dec | 98 automated tests, battery-low signal, freezer on its real Modbus ASCII interface, incubator on its real RS-232 data line, documentation | **[TO FILL]** |
| **Total** | | | **[TO FILL]** |

### 2.2 Process (Entwicklungsprozess)

Step by step (iterative): each feature was built, tested with the simulators, then committed and pushed on its own. Work happened on feature branches, which reached `master` through a pull request.

### 2.3 Resources (Ressourcen)

- **Hardware:** one Windows 10 PC.
- **Software (all free):** Java (JDK 19), Spring Boot 4, PostgreSQL 18, Node.js 24, React 19, TypeScript, Vite, Python 3 with pymodbus, Git and GitHub.
- **Sources:** manufacturer manuals, German guidelines, OWASP cheat sheets (see [sources.md](sources.md)).

### 2.4 Costs (Kostenplanung)

**[TO FILL if your IHK requires it: hours × hourly rate, plus hardware and software. All software used is free.]**

---

## 3. Analysis (Analysephase)

### 3.1 Current state (Ist-Zustand)

The machines alarm only on the device. Nobody sees all machines at once. There is no central record of when a limit was crossed, who reacted, and when.

### 3.2 Target state (Soll-Zustand) and requirements

| Requirement | Kind |
|---|---|
| Collect readings over each machine's own interface (Modbus TCP, Modbus ASCII, HTTP/JSON) and translate them into one format | functional |
| Alarm rules per machine: high/low limit, distance from setpoint, states (door, power, fault), no data | functional |
| Alarm limits from the manufacturer manuals | functional |
| Live dashboard, alarm list, acknowledgement with a comment | functional |
| Notify staff on duty, escalate after a delay | functional |
| Maintenance mode without alarms | functional |
| Login with roles, audit trail that can't be changed | functional / security |
| No false alarms from short disturbances | quality |
| A slow notification receiver must not slow down reading intake | quality |
| No patient data | legal |

### 3.3 The three machines

Details for each machine, what is measured and why: [machines/README.md](machines/README.md).

| Machine | Main limits (source) |
|---|---|
| Blood fridge `BBR-001` | below 2.0 °C or above 5.5 °C; door 3 min; power failure at once (Thermo Scientific TSX Blood Bank manual) |
| Freezer `ULT-001` | door 3 min; compressor health, clean filter, battery low as the freezer reports them; power failure at once (Thermo Scientific TSX manual); warm/cold −70/−90 °C as hospital settings |
| Incubator `NICU-001` | air +1.5 / −3.0 °C from the setpoint; skin ±1.0 °C; above 38 °C / 40 °C; oxygen ±3 % (GE Giraffe OmniBed manual, Dräger) |

---

## 4. Design (Entwurfsphase)

### 4.1 Architecture

See [architecture.md](architecture.md) (with diagram). In short: machines → gateway (translation) → backend → PostgreSQL, and dashboard ↔ backend over REST and a live stream.

### 4.2 Important decisions

The 13 decisions with their alternatives are in [decisions.md](decisions.md). The most important:

- Readings as **JSONB**, so a new value needs no database change.
- Alarm rules as **database rows**, changed only through numbered **Flyway migrations**, each with its manual and page.
- **Alarm delay, clear delay, dead band** against flapping alarms.
- **Server-Sent Events** for live updates instead of polling.
- **Server session + CSRF** instead of JWT, **Argon2id** passwords.

### 4.3 Data model

Main tables: `equipment`, `measurement_batches`, `incident_rules`, `incidents`, `incident_events`, `notification_contacts`, `app_users`, `audit_log`. Description in [architecture.md](architecture.md#database-tables).

### 4.4 User interface

One screen with a sidebar: *Overview* (all machines, problems first), *Machines* (cards with the normal range, trend chart with the limits as lines, status, counters), *Alerts* (history with audit trail), *Users* (admin only). Pop-ups and an optional alarm sound for new alarms.

**[TO FILL: insert screenshots of the Overview, a machine and the Alerts page.]**

---

## 5. Implementation (Implementierungsphase)

### 5.1 Simulators and gateway (Python)

- The **Modbus simulator** behaves like the fridge: temperatures in tenths of a degree in input registers, door/compressor/power/battery-low as coils.
- The **gateway** reads them every few seconds, converts them (`41` → `4.1 °C`) and sends JSON with the device API key.
- The **freezer** is connected through its **real** interface: Modbus ASCII on its *Remote Serial* port, exactly as the register table in its manual describes (Appendix D). The frame code (`network/modbus_ascii.py`) is written by hand: `:` + hex + LRC check sum + CR LF. The freezer gateway decodes signed 32-bit values, tenths of a degree and alarm bits into named values.
- The **incubator** is connected through its **real** interface too: the RS-232 data line of the GE Giraffe OmniBed, one ASCII text line every 2 seconds, as its service manual describes (Appendix C). The gateway splits the line into fields and translates them; it never forwards SpO2, pulse rate or weight (patient data).
- **Scenarios** (door left open, power failure, battery low, oxygen drop…) make each alarm visible on demand.

### 5.2 Backend (Java, Spring Boot)

- **Reading intake:** checks the API key and the data, refuses a sequence number that already arrived, stores the reading and checks the rules **in one transaction**.
- **Alarm engine** (`IncidentDetectionService`): for each rule, the value (or value minus setpoint), whether the rule applies in the current mode, then alarm delay → open, dead band + clear delay → resolve. Every step goes into the append-only `incident_events`.
- **Background jobs:** notification and escalation (every 2 s), no-data check (every 5 s), end of maintenance.
- **Security:** Spring Security with roles, CSRF, lock after 5 wrong passwords, role checked on every request.

### 5.3 Database

29 Flyway migrations. Example, the battery-low signal (`V29`):

```sql
-- Freezer: Thermo Scientific TSX Series 328442H01, Appendix A p. 47:
-- "System Battery Low", priority None, yellow, no tone.
INSERT INTO incident_rules (..., name, metric_key, comparison_operator, match_value, severity, alarm_delay_seconds, ...)
VALUES (..., 'Battery low', 'batteryStatus', 'EQUALS', 'LOW', 'WARNING', 0, ...);
```

### 5.4 Dashboard (React, TypeScript)

One live stream for the whole screen; REST for the first load. The normal range on each card is calculated from the rules and the current setpoint (e.g. incubator 33.8–38.0 °C at 36.8 °C).

---

## 6. Quality assurance (Qualitätssicherung)

- **98 automated tests** (JUnit, Mockito, MockMvc, Vitest, Python unittest), all passing. Details: [tests.md](tests.md).
- **The tests catch bugs:** bugs were put in on purpose (e.g. `≥` instead of `>` at 5.5 °C, or a nurse allowed on the Users page); the tests failed, and passed again after the fix.
- **End-to-end runs** with every scenario: e.g. fridge door alarm after 181 s (limit 180 s), oxygen alarm at −3.1 %, battery-low alarm at once on both machines.
- **Static checks:** TypeScript compiler and oxlint without errors before each push.

---

## 7. Problems and solutions

| Problem | Solution |
|---|---|
| Alarms opened and closed every few seconds when the value was near the limit | Alarm delay, clear delay and dead band per rule |
| Fixed incubator limits were wrong when the nurse changed the setpoint | Rules relative to the setpoint (`+1.5 °C above setpoint`) |
| Door openings counted wrongly across a night without data | A gap of more than 60 s starts the time again |
| JDBC used `?` as a placeholder, but `?` is also a PostgreSQL JSONB operator | Read the value with the `->` / `->>` operators and compare it, instead of using `?` |
| First limits were guesses | Replaced by the values from the manuals, each with its page (`V22`–`V29`) |
| The manuals give no battery percentage | The 30 % rule was switched off; the machines now report *battery low* themselves (`V29`) |
| The Dräger PDF could not be downloaded | Used the published excerpts and documented that in sources.md |
| The pymodbus library changed its API between versions | Version fixed in `requirements.txt` (3.16.2) |
| Port 5173 was already used by another project | Dashboard on port 5180 |
| The freezer manual's example answers have wrong check sums, one is a byte short, and the alarm list skips bit 1 | Found by tests built from the manual; the gateway checks every frame and refuses broken ones |
| The freezer's register table has no room temperature, battery %, compressor temperature or door timer | Not invented: those values were dropped, the door rule now times the door state and the compressor rule uses the freezer's own *compressor health* bit (`V30`) |
| No serial cable on the development PC | The same Modbus ASCII frames over local TCP, like a serial device server |

---

## 8. Conclusion (Fazit)

### 8.1 Target vs. result (Soll-Ist-Vergleich)

| Requirement | Result |
|---|---|
| Translation of each machine's interface | ✅ fridge Modbus TCP, freezer Modbus ASCII (real register table), incubator RS-232 data line (real format) |
| Alarm rules from the manuals | ✅ all three machines |
| Live dashboard, acknowledgement | ✅ |
| Notification and escalation | ✅ log and webhook (SMS/push only simulated) |
| Maintenance mode, login, roles, audit trail | ✅ |
| Automated tests | ✅ 98 tests |
| Time plan kept | **[TO FILL]** |

### 8.2 What I learned (Lessons learned)

**[TO FILL in your own words.]** Points to consider: Modbus registers and coils; how alarm management avoids alarm fatigue; reading manufacturer manuals; database transactions; secure login (OWASP); writing tests that really find bugs.

### 8.3 Outlook (Ausblick)

- Real push or SMS alerts to phones
- A separate API key for each gateway; HTTPS
- Database tests with a real PostgreSQL (Testcontainers)
- Connect a real device instead of a simulator (the freezer gateway already follows the real register table)
- Incubator: names for its alarm codes (not in the service manual), and a real serial cable instead of local TCP

---

## Appendix (Anhang)

- [README.md](../README.md): installation and start
- [architecture.md](architecture.md), [decisions.md](decisions.md), [tests.md](tests.md)
- [machines/README.md](machines/README.md), [security/README.md](security/README.md)
- [sources.md](sources.md): every source with pages
