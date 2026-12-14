# Technical decisions

Each decision: the problem, the options, what was chosen, and why.

## 1. Simulated machines, no real equipment

- **Problem:** No access to real hospital machines, and no patient data may be used.
- **Options:** buy or borrow a device; use recorded data; simulate.
- **Choice:** Python simulators that behave like the real machines and can play fault scenarios.
- **Why:** Free, safe, and every alarm can be shown on demand (door left open, power failure…). The alarm limits still come from the real manuals (decision 7), so the behaviour is realistic.

## 2. Translation: every machine keeps its own interface

- **Problem:** Real machines don't send clean JSON. Each has its own interface: registers, serial frames, alarm contacts.
- **Options:** let every machine post JSON (unrealistic); teach the backend every protocol; put a gateway in between.
- **Choice:** A gateway per interface translates into **one** JSON format with names and units:
  - fridge: Modbus TCP (our example design);
  - freezer: **Modbus ASCII**, its real *Remote Serial* port, from the register table in its manual (Appendix D);
  - incubator: its real **RS-232 data line**, one ASCII text line every 2 s, from the GE Giraffe OmniBed service manual (Appendix C).
- **Why:** This translation is the core of the project. The backend stays simple and never needs to know a protocol. A new machine type only needs a new gateway.
- **Freezer details:** only what the register table has is used. Values the table does not offer (room temperature, battery %, compressor temperature, door timer) were dropped rather than invented; two rules were adapted in `V30`.
- **Incubator details:** the data line has temperatures, setpoints, mode, heater, humidity, oxygen and the incubator's own alarm codes, but no door, no power source, no humidifier status and no names for the alarm codes. Those rules were retired in `V31`; a power failure is seen because the data stops (*No data received*). SpO2, pulse rate and weight are in the line but are patient data, so the gateway never forwards them.

## 3. PostgreSQL, with readings as JSONB

- **Problem:** Each machine sends different values (the incubator has oxygen and humidity, the freezer has its line voltage and alarm settings).
- **Options:** one column per value; one row per value; one JSON document per reading.
- **Choice:** One row per reading, the values in a `JSONB` column. Alarms, users and audit data are normal tables.
- **Why:** A new value needs no database change, and the reading arrives as one unit, as the machine sent it. PostgreSQL can still query inside JSONB.

## 4. Alarm rules in the database, changed by Flyway migrations

- **Problem:** Alarm limits must be traceable: who set which limit, when, and from which source.
- **Choice:** Rules are rows in `incident_rules`. Every change is a numbered migration file (`V22`…`V29`) with the manual and page in a comment.
- **Why:** The git history shows every limit change with its source. Rules can be changed without changing Java code, and the same rules exist in every installation.

## 5. Alarm delay, clear delay and dead band

- **Problem:** A value close to the limit jumps over and under it. Without protection an alarm would open and close every few seconds ("flapping"), and staff would start to ignore alarms.
- **Choice:** Each rule has an **alarm delay** (how long it must be outside), a **clear delay** (how long back inside) and a **dead band** (how far back inside, e.g. 0.2 °C).
- **Why:** This is how real monitoring systems avoid alarm fatigue. Where a manual says "alarm at once" (e.g. power failure), the delay is 0.

## 6. Check alarms in the same transaction as the reading

- **Problem:** A reading could be stored but its alarm missed if the server stops in between.
- **Choice:** Store the reading and check the rules in **one** database transaction. Rows of the rules are locked while they are checked.
- **Why:** Either both happen or neither. Two readings at the same time can't open the same alarm twice.

## 7. Limits only from manuals and standards, never invented

- **Problem:** Wrong limits are dangerous: too wide and a problem is missed, too narrow and staff get false alarms.
- **Choice:** Every limit comes from the manufacturer manual (Thermo Scientific TSX, GE Giraffe OmniBed) or German rules (Richtlinie Hämotherapie). [sources.md](sources.md) lists each one with its page.
- **Why:** Traceable and defensible. Where a manual has **no** limit, there is no alarm: the 30 % battery rule was switched off, because the machines decide *battery low* themselves (`V27`, `V28`, `V29`).

## 8. Time from the machine, not the server

- **Problem:** Readings can arrive late or in bursts (network delay, gateway restart).
- **Choice:** Delays are measured with the reading's `measuredAt`. A gap of more than 60 s starts the delay again.
- **Why:** "Door open for 3 minutes" must mean 3 minutes at the machine, not 3 minutes of arriving data.

## 9. Live updates with Server-Sent Events

- **Options:** the dashboard asks every few seconds (polling); WebSockets; Server-Sent Events (SSE).
- **Choice:** SSE.
- **Why:** Data only flows from server to dashboard, which is exactly what SSE is for. It is plain HTTP, works through the normal login, and the browser reconnects by itself.

## 10. Notifications in a separate background job

- **Problem:** A slow or offline pager system must not delay storing readings or opening alarms.
- **Choice:** The alarm engine only marks an alarm "not notified yet". A worker every 2 s sends the messages and escalates.
- **Why:** Reading intake stays fast. Every message, and every failed one, is written to the audit trail.

## 11. Session cookie login instead of tokens

- **Options:** JWT tokens in the browser; a server session with a cookie.
- **Choice:** Server session, HttpOnly + SameSite=Strict cookie, CSRF token for actions, Argon2id password hashes, lock after 5 wrong passwords.
- **Why:** The dashboard and the API are on the same site. A server session can be ended at once (logout, disabled account), and JavaScript can't read the cookie. These are the OWASP recommendations (see [security/README.md](security/README.md)).

## 12. Check the role on every request

- **Problem:** If an admin removes a person's rights, the person should lose them at once, not at the next login.
- **Choice:** A filter loads the account from the database on each request. Disabled → logged out; temporary password → may only change the password.
- **Why:** OWASP: "permission should be validated on every request". It costs one small database query per request.

## 13. Compressed times in the demo

- **Problem:** A real power cut takes tens of minutes to warm a fridge; nobody watches a demo that long.
- **Choice:** Simulated events last about 45 s and the escalation delay is 20 s (`werkmonitor.notifications.escalation-delay`).
- **Why:** The alarms can be shown live. The manual limits themselves are **not** shortened (e.g. door alarm 180 s). A hospital would set escalation to 5–15 minutes.
