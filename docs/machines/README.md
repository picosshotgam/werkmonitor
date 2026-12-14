# The three monitored machines

This guide explains, for each machine WerkMonitor monitors:

- what the machine is for and how it works,
- what should be measured, and why,
- what the simulators send today, and what is still missing.

It ends with how alerts work and the result of an incident test.

> **Scope.** WerkMonitor is a prototype. Every limit below is an example taken from guidelines or from one manufacturer's model. It is not an approved hospital alarm limit. Real limits come from the hospital's SOPs, the exact model's instructions, and the responsible transfusion, laboratory or neonatal team. The machine's own built-in alarm always stays the primary safety system. Sources are listed in [`../research/equipment-research-profiles.md`](../research/equipment-research-profiles.md).

Each section has a photo of a real machine of that type, and a simplified diagram drawn for this project. The fridge photo is the manufacturer's own; the freezer and incubator photos are from Wikimedia Commons under Creative Commons licences, credited under each photo. The models shown are examples only, not necessarily the ones a hospital uses.

---

## 1. Blood bank refrigerator (`BBR-001`)

<a href="https://www.bmedicalsystems.com/en/product/b501/"><img src="https://www.bmedicalsystems.com/en/wp-content/uploads/sites/2/2020/11/B501-side-close.png" alt="Photo: B Medical Systems B501 blood bank refrigerator" width="320"></a>

*Example model: B Medical Systems B501 blood bank refrigerator. Photo: B Medical Systems ([manufacturer page](https://www.bmedicalsystems.com/en/product/b501/)).*

### What it is for
It stores blood products for transfusion, mainly red cell concentrates. The German Hämotherapie guideline (Richtlinie Hämotherapie) requires red cell concentrates to be kept at **+2 to +6 °C**, with the temperature monitored and documented. A typical setpoint is **+4 °C**. Too warm, and bacteria can grow in the bags. Too cold, and red cells can freeze and burst, which makes the blood unusable and dangerous to transfuse. Platelets (+20 to +24 °C) and frozen plasma (−25 °C or colder) are kept in other equipment.

### How it works
![How a blood bank refrigerator works](images/blood-refrigerator.svg)

It uses the same vapour-compression cycle as a household fridge, built for much tighter control:

1. A **compressor** squeezes refrigerant gas.
2. The **condenser** at the back releases that heat into the room.
3. The refrigerant expands and evaporates in the **evaporator** inside the cabinet, absorbing heat.
4. A **fan** spreads the cold air evenly over all shelves.

The controller switches the compressor on and off to hold the setpoint. Opening the door lets warm air in, and some models briefly warm up during automatic defrost.

### What should be monitored, and why

| Signal | Why it matters | Example values | Simulated today |
|---|---|---|---|
| **Product temperature** (probe in a bottle of fluid that behaves like a blood bag) | This is the temperature the blood actually has. An air probe jumps every time the door opens and causes false alarms. | Thermo Scientific TSX blood bank refrigerator: alarm below **2 °C** or above **5.5 °C** (defaults), setpoint 4 °C | ✅ `internalTemperature` (probe type not modelled); these limits at once (`V27`) |
| Setpoint | Detects a wrong or tampered setting | 4 °C | ✅ `setpointTemperature` |
| Door open / closed **and how long** | A door left open is the most common cause of warming | TSX manual: door ajar alarm after about **3 min** (default) | ✅ state (`doorStatus`); the dashboard derives the open time and counts openings from the stored readings; alarm *Door open too long* after 180 s (`V27`) |
| Compressor running / idle | Running non-stop while still warm means a cooling fault or leak | — | ✅ `compressorState` |
| Mains power / alarm battery | A power cut stops the cooling; the battery keeps the alarm and monitoring alive | TSX manual: alarm on power failure; a *Battery low* indicator decided by the fridge, no percentage; replace the alarm battery at least every 12 months | ✅ `powerSource`, `backupBatteryLevel`, `batteryStatus` (the *Battery low* indicator, Modbus coil 3); critical alarm *Mains power lost* at once (`V27`); no battery-percentage alarm (switched off in `V27`); *Battery low* WARNING at once when the fridge reports it (`V29`) |
| Room temperature | A hot room makes the fridge work harder | 15–32 °C typical | ✅ `ambientTemperature` |
| Device alarm / fault code, probe fault | The fridge's own alarm should reach the central screen too | — | ✅ `deviceFault` (demo codes); critical alarm *Device fault* (migration `V13`); `PROBE_FAULT` in the simulator |
| Min/max since last check | Required for documentation of each storage period | — | ✅ derived from stored readings, with an audited reset (see [Counters](#counters-and-the-live-door-indicator)) |

---

## 2. Ultra-low temperature freezer (`ULT-001`)

<a href="https://commons.wikimedia.org/wiki/File:Revco_-80_freezer_pl.jpg"><img src="https://upload.wikimedia.org/wikipedia/commons/thumb/6/6b/Revco_-80_freezer_pl.jpg/500px-Revco_-80_freezer_pl.jpg" alt="Photo: upright Revco −80 °C ultra-low temperature freezer in a laboratory" width="250"></a>

*An upright Revco −80 °C freezer in a laboratory. Revco is Thermo Fisher Scientific's ULT freezer brand. Photo: [Pleple2000](https://commons.wikimedia.org/wiki/File:Revco_-80_freezer_pl.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), via Wikimedia Commons. Current example model: Thermo Scientific TSX Core Series ([manufacturer page](https://www.thermofisher.com/us/en/home/life-science/lab-equipment/cold-storage/ult-freezers/models/tsx-core-series.html)).*

### What it is for
It keeps biological material at about **−80 °C** for months or years. Examples are patient samples, cell and tissue samples, research material, and some medicines and vaccines (some mRNA vaccines needed −90 to −60 °C). DIN 13277 covers ULT freezers for −90 to −20 °C; one example product family (TSX Core) is specified for −50 to −86 °C. A warm excursion can destroy irreplaceable samples, and a single freezer can hold thousands of them.

### How it works
![How a ULT freezer works](images/ult-freezer.svg)

One compressor stage cannot reach −80 °C, so most ULT freezers use a **cascade** of two refrigeration circuits:

1. **Stage 1** cools to about −30 °C and dumps its heat into the room through the condenser.
2. In the **cascade heat exchanger**, stage 1 cools **stage 2**.
3. Stage 2's refrigerant can then evaporate at about −90 °C in coils built into the cabinet walls.

Thick insulation and several inner doors keep the cold in. A hot room or a dusty condenser filter makes both stages work harder; this is a common cause of slow failure. Some models instead use a Stirling cooler, or have a CO₂ or liquid-nitrogen backup that injects cold gas during a power cut.

### What should be monitored, and why

| Signal | Why it matters | Example values | Simulated today |
|---|---|---|---|
| **Chamber temperature** | The samples' storage temperature | Setpoint −80 °C, warm alarm about −70 °C (site-specific) | ✅ `chamberTemperature`, whole °C (register `0x500`); the freezer's own alarm settings `warmAlarmSetpoint`, `coldAlarmSetpoint` (`0x538`, `0x53C`) |
| Setpoint | Detects a wrong setting | −80 °C | ✅ `setpointTemperature` |
| Room temperature | ULT performance drops sharply in hot rooms | Below about 32 °C | ❌ not in the freezer's register table (only an *Extreme Ambient* alarm bit) |
| Mains voltage | Low or wrong voltage stresses the compressor | — | ✅ `lineVoltage` (register `0x4F8`) |
| Door open / closed **and how long** | Each opening lets warm, moist air in, which also forms ice | Thermo Scientific TSX: door open alarm after **3 min**, high priority | ✅ `doorOpen` (register `0x670` b9); alarm *Door open too long* after 180 s (`V28`, on the door state since `V30`). The register table has no door timer. |
| Compressor states (stage 1 and 2) | A failing stage shows as constant running or no running | Thermo Scientific TSX: "compressors run continuously" is a troubleshooting symptom (low setpoint, frost, dirty condenser, damaged gasket), not an alarm | ❌ not in the register table; no run-time alarm |
| Compressor temperature (2nd stage sump) | A hot compressor wears out and fails; often a dirty condenser | Thermo Scientific TSX: notification above **94 °C** (default, adjustable 70–98 °C) | ✅ the freezer's own verdict `compressorHealth` (alarm bit b7 *Health of compressor (sump temp)*); warning *Compressor health* at once (`V30`, replaces the `V26` temperature rule: the register table has no sump temperature). Scenario `compressor-hot` |
| Condenser filter warning | A dirty filter lets the condenser run hot; an early warning, days before the chamber warms | Thermo Scientific TSX: *Clean Filter* notification; clean the filters every 2–3 months, the condenser every 6 months | ✅ `filterStatus` (`OK` / `CLEAN_FILTER`); warning *Clean filter* at once (`V25`). Scenario `dirty-filter` |
| Mains power / alarm battery | Power cut means warming starts | TSX: *Power Failure Alarm*, high priority; *System Battery Low* is a notification the freezer decides itself (no percentage) | ✅ `powerSource` (`0x66F` b1), `batteryStatus` (`0x514` b5); *Mains power lost* at once (`V28`); *Battery low* WARNING at once (`V29`) |
| Alarm battery voltage and replacement date | The display shows e.g. 13.2 VDC and "replace in 12 months"; a worn battery fails exactly when it is needed | Replace every 2–3 years | ❌ not in the register table |
| Min/max since reset and over 24 h, door-opening count | The "Excursions" and "Door openings" counters on the freezer's own status screen | — | ✅ derived from stored readings (see [Counters](#counters-and-the-live-door-indicator)) |
| Backup cooling (CO₂ / LN₂) status and level | Only if fitted; it decides how long samples survive an outage | — | ❌ |
| Device alarm / fault code, probe fault | The freezer's own alarms | — | ✅ `deviceFault`: `CONTROL_PROBE_FAIL` (b4) or `REFRIGERATION_SYSTEM_FAILURE` (b15); critical alarm *Device fault* (migration `V13`) |

---

## 3. Neonatal incubator (`NICU-001`)

<a href="https://commons.wikimedia.org/wiki/File:Incubator_04.jpg"><img src="https://upload.wikimedia.org/wikipedia/commons/thumb/8/80/Incubator_04.jpg/500px-Incubator_04.jpg" alt="Photo: empty closed neonatal incubator with a clear hood on a wheeled stand" width="360"></a>

*A closed neonatal incubator with a clear hood, on a wheeled stand. Photo: [Amuzujoe](https://commons.wikimedia.org/wiki/File:Incubator_04.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), via Wikimedia Commons. Example model with the same design: Dräger Isolette C2000 ([manufacturer page](https://www.draeger.com/en_in/Products/Isolette-C2000-with-Cabinet-Stand)).*

### What it is for
It keeps premature or sick newborns warm. A small baby loses heat very quickly and cannot keep its own temperature stable, and cold stress is dangerous. The incubator holds warm (about **32–37 °C**, depending on the baby) and often humid air around the baby inside a closed hood. Safety requirements are set by **DIN EN IEC 60601-2-19**. This project only looks at the **machine**: no patient data is collected (see below).

### How it works
![How a neonatal incubator works](images/neonatal-incubator.svg)

1. A **fan** in the base draws air over an electric **heater** and a heated **water reservoir**.
2. It blows the warm, humid air up along the sides of the hood, forming a warm air curtain.
3. The controller adjusts the **heater output** to keep the hood air at the set temperature. In *skin mode*, it follows a probe on the baby's skin instead.
4. Staff reach the baby through **access ports** in the hood. Each opening lets heat escape, which the heater then has to make up.

### What should be monitored, and why

| Signal | Why it matters | Example values | Simulated today |
|---|---|---|---|
| **Air temperature** | The baby's environment | GE Giraffe OmniBed manual: more than 1.5 °C over / 3.0 °C under the set air temperature; > 38 °C (set < 37 °C) or > 40 °C (set > 37 °C) | ✅ `airTemperature`; these limits (migration `V23`) |
| Set temperature and control mode (air / skin) | Alarm limits should follow the setpoint, not be fixed values | e.g. 36.8 °C | ✅ `setpointTemperature`, `controlMode` (`AIR` / `SKIN`) |
| Relative humidity and its setpoint | Very premature babies lose water through their skin | Guidelines: about 60–85 % in the first week, then lower | ✅ `relativeHumidity`, `humiditySetpoint` (70 %RH, demo). No humidity alarm: the incubator controls humidity itself and alarms on the humidifier (row below) |
| Heater output % | Constantly at 100 % means the incubator cannot keep up (open port, cold room, fault) | GE Giraffe OmniBed: *Check Baby* after 12 min at 100 % **only with the canopy open** (radiant warmer); none for the closed incubator | ✅ `heaterOutputPercent`, shown live; no alarm (our incubator is the closed hood) |
| Access ports / front panel open | Explains temperature drops and avoids false alarms | — | ✅ `accessDoorOpen`, shown live; no alarm (the manual has none; switched off in `V23`) |
| Fan / airflow fault | Without airflow, heat spreads unevenly; this is a serious device alarm | *Fan Failure*, high priority, at once (GE manual) | ✅ `deviceFault`; critical alarm *Device fault* at once (`V13`, delay 0 since `V23`); `FAN_FAULT` in the simulator |
| Air probe failure / disconnected | Without the air probe the incubator cannot control the heat | *Air Probe Failure* / *Air Probe Disconnect*, high priority, heater off (GE manual) | ✅ `deviceFault` codes `AIR_PROBE_FAILURE`, `AIR_PROBE_DISCONNECTED`; the critical *Device fault* alarm, at once. Scenario `air-probe-failure` |
| Oxygen concentration and its setpoint | Only if an O₂ module is fitted; the doctor prescribes the setpoint | Dräger Isolette 8000 plus / C2000: alarm more than ± 3 % from the oxygen setpoint (8000 plus: adjustable 3–5 %) | ✅ `oxygenConcentration`, `oxygenSetpoint` (30 %, example only); warning *Oxygen off setpoint* at once (`V24`). Scenario `oxygen-drop` |
| Mains power / power-failure alarm battery | The battery powers the alarm, not the heater | *Power Failure*, high priority, at once (GE manual); no battery-level alarm in the manual | ✅ `powerSource`, `backupBatteryLevel`; critical alarm *Mains power lost* at once (`V23`); battery-low alarm switched off for the incubator |
| Room temperature | Affects how hard the heater must work | — | ✅ `ambientTemperature` |
| Humidifier status (water reservoir) | An empty reservoir means humidity drops | *Add Water*, *Check Water Reservoir*, *Humidity Probe Failure*, *Humidifier Failure* (GE Giraffe OmniBed manual) | ✅ `humidifierStatus`; alarms from the manual (migration `V22`, replaces the demo humidity alarm of `V21`); simulator scenario `humidifier-empty` |
| Skin temperature (skin-probe) | In skin mode the incubator controls on this value, so it decides the alarm | GE manual: *Baby Hot / Baby Cold* at 1.0 °C over / under the skin set temperature (adjustable to 0.5 °C) | ✅ `skinTemperature`, **synthetic only** (see the note below); these limits (`V23`) |
| *Weight and other patient data* | *Patient measurements* | — | ⛔ deliberately **not** collected (patient data) |

> **Note on skin temperature.** It is measured on the baby, so in a real hospital it is patient data, and alarming on it is a clinical function. The demo only simulates it. Before collecting a real skin probe value, the hospital needs a data-protection review (health data under the GDPR) and a check of whether this makes the software a medical device under the EU MDR.

---

## Are the current measurements correct?

**Mostly yes.** For each machine, the simulators send the value that matters most (the storage or air temperature), the setpoint, door and power state, the backup battery, and the room temperature. These are the signals real monitoring systems collect for these machines. What needs improving, most important first:

1. ~~**The incubator's alarm limits should follow its setpoint.**~~ *Done; since migration `V23` with the real limits of the GE Giraffe OmniBed manual (+1.5 / −3.0 °C air, ± 1.0 °C skin, > 38 / > 40 °C), see the alarm table below. History (`V10`):* a new rule type, *deviation from setpoint*, alarms when the air temperature is more than 1.0 °C from the setpoint in air mode, or the skin temperature more than 0.5 °C in skin mode. A rule can be limited to one control mode, so only the right one applies. The fixed low limit (35.5 °C) is retired; the fixed 38 °C overtemperature alarm stays. The dashboard draws the limits as setpoint ± deviation. Real incubator alarm limits are set by IEC 60601-2-19 and the manufacturer; the demo values are tighter so that the simulator's short excursions trigger them.
2. ~~**Alarm delays.**~~ *Done:* rules now have an alarm delay, a clear delay and a dead band, and alerts must be acknowledged (see [How alerts work](#how-alerts-work)). The demo delays are seconds because the simulators compress time; real ones are minutes.
3. ~~**Door-open duration.**~~ *Done:* the dashboard shows a live "Door open 0:42" timer for every machine, and all three machines have a door alarm (demo limit 60 s; real limits are 1–3 minutes): the freezer on its own door timer (`V9`), the fridge and the incubator on the door staying open longer than the alarm delay (`V11`).
4. ~~**The machines' own alarm and fault codes.**~~ *Done (migration `V13`):* every machine reports `deviceFault` (`NONE`, or a code such as `PROBE_FAULT`), and any code other than `NONE` opens a critical *Device fault* alarm after 5 s. This matters because a broken probe can still show a normal temperature. The codes are demo codes; a real installation maps each manufacturer's own codes (read through a dry contact or the device interface).
5. **Freezer:** condenser/filter warning and the two compressor stages.
6. **Blood fridge:** say that the main value is a *product-simulating probe*.
7. ~~**Power failure.**~~ *Done (migration `V11`):* a *Mains power lost* alarm (critical) opens 5 s after a machine switches to battery, long before the battery runs low. It uses a new rule type for text values (*equals*, e.g. `powerSource` = `BATTERY`).
8. **Simulation speed.** In the power-failure scenario, temperatures change in seconds, so a demo doesn't take hours. A real ULT freezer warms over hours, and a fridge over tens of minutes.

---

## Counters and the live door indicator

The freezer's own status screen shows door openings, temperature excursions and the alarm battery. The dashboard shows the same, for every machine that reports the values:

- **Live door indicator.** When a door opens, the Overview shows an orange *Open now* strip with a timer that counts up every second, the machine's tile and its entry in the sidebar's machine list get a *Door open* mark, and the machine view shows the timer next to the machine name. The badge turns red (*Door open too long*) once the machine's door rule limit is passed. The freezer reports its own door timer (`doorOpenSeconds`); for the fridge and incubator the start of the opening is taken from the stored readings. A machine that stops sending data shows no door timer, so a stale "open" never keeps counting.
- **Counters** (machine view, `GET /api/v1/equipment/{id}/statistics?metric=…`): door openings since the reset with the last, average and longest opening; the highest and lowest temperature since the reset and over the last 24 hours, marked when outside the alarm limits; the battery voltage, level and replacement date.
- **Reset.** *Reset counters* asks for a name and an optional reason. The reset is stored in `statistics_resets`, which cannot be changed or deleted (like the incident audit trail). The readings themselves are kept; only the counting period restarts.

Openings are counted from the stored readings. A gap of more than 60 seconds in the data ends an opening, so a simulator that was stopped overnight does not count as one long opening.

---

## How alerts work

![How a reading becomes an alert](images/incident-flow.svg)

1. Every 2–5 seconds, each machine's reading reaches the backend (each through its gateway: fridge Modbus TCP, freezer Modbus ASCII, incubator RS-232 data line).
2. The backend checks the reading against that machine's enabled **rules**, e.g. "internal temperature > 5.5 °C" or "backup battery < 30 %".
3. **Alarm delay.** A reading outside the limit starts a timer. The incident (`ACTIVE`) opens only if the value is *still* outside the limit when the rule's alarm delay has passed. A short door opening or a single noisy reading therefore causes no alarm. The incident records both times: *outside limit since* and *alarm opened*.
4. While the incident is open, later readings update its latest and **worst** value. There is only one open incident per rule.
5. **Dead band and clear delay.** The incident resolves (`RESOLVED`) only when the value is back inside the limit *by the dead band* (e.g. ≤ 5.3 °C for a "> 5.5 °C" rule) and stays there for the clear delay. A value hovering around 5.5 °C therefore keeps one incident open instead of opening and closing many.
6. **Acknowledgement.** A person acknowledges each alert with their name and what they checked or did. This can happen while the alarm is still active or after it is back to normal. An alert stays in *Open alerts* until it is **both** back to normal **and** acknowledged, so an excursion that recovered on its own (e.g. blood that was warm for 20 minutes) is still reviewed.
7. **Audit trail.** Opening, notification, escalation, acknowledgement and resolution are written to an append-only table (`incident_events`); database triggers reject `UPDATE`, `DELETE` and `TRUNCATE` on it. (A database administrator can still drop the triggers; real systems also restrict database rights.) The *Alerts* page shows each incident's trail.
8. Every stored reading is pushed to the dashboard live. The sidebar and bell show how many alerts are not acknowledged yet.

The alert states follow ISA-18.2 / IEC 62682:

| State | Meaning | Shown as |
|---|---|---|
| Active, not acknowledged | Outside the limit, nobody has reacted | Orange, *Acknowledge* button |
| Active, acknowledged | Outside the limit, someone is on it | Orange, name of the person |
| Back to normal, not acknowledged | Recovered, but nobody has reviewed it | Orange, *Acknowledge* button |
| Closed | Back to normal and acknowledged | Grey, in the history only |

Demo delay settings (migration `V7`). The simulators compress time, so these are seconds; real values are minutes:

| Rule | Alarm delay | Clear delay | Dead band | Typical real alarm delay |
|---|---|---|---|---|
| Fridge temperature (2.0 / 5.5 °C, TSX blood bank manual, `V27`) | 0 s | 10 s | 0.2 °C | at once (manual gives no delay) |
| Freezer temperature (−90 / −70 °C) | 10 s | 10 s | 1.0 °C | 15 min |
| Incubator air temperature: more than 1.5 °C above / 3.0 °C below the setpoint (air mode, warning); > 38 °C when setpoint < 37 °C, > 40 °C when setpoint ≥ 37 °C (critical), `V23` | 0 s | 10 s | 0.2 °C | at once (GE Giraffe OmniBed manual) |
| Incubator skin temperature: more than 1.0 °C above / below the setpoint (skin mode, warning), `V23` | 0 s | 10 s | 0.1 °C | at once (GE Giraffe OmniBed manual) |
| Incubator humidifier: Add water / Check water reservoir (warning), Humidity probe failure / Humidifier failure (critical), `V22` | 0 s | 0 s | — | shown when detected (GE Giraffe OmniBed manual) |
| Backup battery (< 30 %) | 5 s | 10 s | 5 % | immediate to a few minutes |
| Freezer door open too long (> 180 s, TSX manual, `V28`; was 60 s in `V9`) | 0 s | 0 s | — | 3 min open (TSX manual) |
| Fridge door open too long (open for 180 s, TSX manual, `V27`; was 60 s in `V11`); switched off for the incubator in `V23` (the manual has no door alarm; an open door shows as low air temperature) | 60 s | 0 s | — | 1–3 min open |
| Mains power lost (on battery, all machines, critical, `V11`) | 5 s | 10 s | — | immediate to 1 min |
| Device fault (fault code other than `NONE`, all machines, critical, `V13`) | 5 s | 10 s | — | immediate |

**State rules.** Besides "greater than", "less than" and "deviates from setpoint", a rule can check a text or yes/no value: *equals* (e.g. `powerSource` = `BATTERY`, `doorStatus` = `OPEN`) or *not equals* (e.g. `deviceFault` is not `NONE`). The alarm delay then means "in this state for longer than", so the door rules alarm after the door has been open for 60 s. If no reading arrives for more than 60 s, the pending alarm and clear timers start again, so a gap in the data is never counted as time in the state.

Acknowledging needs a personal login; the name in the audit trail is taken from the login, not typed in.

## Notifications and escalation

An alarm on screen only helps if someone is looking at it. So every new alarm is also sent to the people on duty, and it escalates if nobody acknowledges it (migration `V12`):

1. **Level 1.** Within about 2 seconds of an alarm opening, the backend notifies every enabled level-1 contact (demo: *Ward staff on duty*).
2. **Level 2.** If the alarm is still active and nobody has acknowledged it after the escalation delay, it is marked *Escalated* and the level-2 contacts are notified (demo: *Technician on call*). Acknowledging in time stops the escalation.
3. Each message and each escalation is written to the audit trail (*Notified*, *Escalated*), including failed deliveries. The *Alerts* page shows an *Escalated* tag.

Contacts are stored in the table `notification_contacts`, each with a level and a channel:

| Channel | What it does |
|---|---|
| `LOG` | Writes a `[NOTIFY ...]` line to the backend log. This stands in for a pager, SMS or phone call in the demo. |
| `WEBHOOK` | Sends the alarm as JSON (`POST`) to a URL, e.g. a hospital paging or messaging system. The demo contact points to `http://127.0.0.1:9099/` and is disabled by default. |

How it works: the alarm check only marks the incident as "not notified yet". A separate background job (every 2 s, `werkmonitor.notifications.poll-interval`) picks these up and sends the messages. A slow or unreachable receiver therefore never delays storing readings or opening alarms. Failed deliveries are recorded but not retried.

The escalation delay (`werkmonitor.notifications.escalation-delay`) is 20 s in the demo, because the simulated alarms only last about 40 s. Hospitals typically escalate after 5–15 minutes, depending on the alarm.

**Pop-ups in the dashboard.** When a new alarm opens while the dashboard is open, a pop-up appears in the bottom-right corner with the rule, the machine, the value or fault code, and *Acknowledge* and *View machine* buttons. Critical pop-ups stay until someone reacts; warnings close by themselves after 15 s. At most three are shown at once, with a count of the rest. Acknowledging the alarm closes its pop-up. Alarms that were already open when the page loaded get no pop-up.

**Alarm sound in the dashboard.** The *Alarm sound* button in the top bar makes the dashboard beep (three tones for critical alarms) and show a desktop notification when a new alarm opens while the page is open. Browsers only allow sound after a click, so it is off until switched on; after a page reload it asks for one click again. Alarms that were already open when the page loaded stay quiet.

## No data, maintenance mode and login

- **No data received:** an alarm opens when a machine sends nothing for its send interval × 6
  missed readings (demo value; the hospital sets it).
- **Maintenance mode:** technicians mute new alarms for a limited time with a reason; it ends by
  itself and is logged.
- **Login and roles:** acknowledging, resetting and maintenance need a personal login; the name in
  the audit trail comes from the login.

Details, design reasons and demo accounts: [docs/security/README.md](../security/README.md).
Sources: [docs/sources.md](../sources.md).

## Incident test

### How to run it

1. Start PostgreSQL, the backend and the frontend as usual (`start-app.cmd`).
2. Stop the normal simulators, then start them with a fault scenario. Run each command in its own terminal, from the project folder:

   ```powershell
   cd network
   .\.venv\Scripts\python.exe simulator\modbus_machine_simulator.py --scenario power-failure
   .\.venv\Scripts\python.exe gateway\modbus_edge_gateway.py
   .\.venv\Scripts\python.exe simulator\incubator_serial_simulator.py --scenario power-failure
   .\.venv\Scripts\python.exe gateway\incubator_serial_gateway.py
   ```

   Other scenarios: `warm-excursion` (fridge only) and `temperature-excursion` (freezer and incubator); incubator only: `oxygen-drop`, `skin-probe-off`, `device-alarm`.
3. Watch the Overview page, or call `GET /api/v1/incidents?status=ALL&limit=50`.
4. To go back to normal, restart the simulators without `--scenario`.

The power-failure scenario repeats every 120 seconds: 45 seconds without mains power, then 75 seconds of recovery. (Before the alarm delays were added it was 30 s out of 90 s; the outage was made longer so the delayed alarms still open.)

To test acknowledgement, click *Acknowledge* on an alert in *Open alerts*, enter a name and a comment, then open *Alerts → Audit trail* on that incident.

### Test 1: without alarm delays (3 cycles over 4 minutes)

The test recorded 80 samples of `/api/v1/incidents` and the latest readings, with no request errors.

| Machine | Rule | Opened? | Value that opened it | Resolved after mains returned |
|---|---|---|---|---|
| Blood refrigerator | High temperature (> 5.5 °C) | ✅ every cycle | 5.9 / 5.7 / 5.8 °C | ✅ within about 5–15 s |
| Ultra-low temperature freezer | Warm chamber | ❌ no | warmed only to about −76 °C | — |
| Neonatal incubator | Low air temperature (< 35.5 °C) | ✅ every cycle | 35.37 / 35.47 / 35.42 °C | ✅ within about 5–15 s |
| All three | Backup battery low (< 30 %) | ✅ every cycle | 25–28 % | ✅ once the battery recharged |

- 14 incidents were opened in total. All of them were `RESOLVED` at the end.
- Each machine reported `powerSource = BATTERY` during the outage and `MAINS` afterwards.
- The dashboard showed each alarm live: the tile turned orange and moved to the front, the alert appeared under *Active alerts*, and the bell counter went up.
- The freezer not alarming is correct. A ULT freezer stays cold for hours without power, so a 30-second outage should not trigger a temperature alarm.

### What the test shows

- **The alert chain works end to end:** simulator → gateway → rule check → incident → live dashboard → history.
- **Alerts flapped without an alarm delay.** An incident opens on the first reading outside the limit and closes on the first reading back inside. Incidents were very short: one closed after only about 5 seconds, so a value hovering at the limit would open and close an incident with every reading. This led to the alarm delays, dead band and acknowledgement described in [How alerts work](#how-alerts-work); see test 2.
- **There is no separate power-failure alarm.** The outage is only noticed indirectly, through temperature or battery rules. A rule on `powerSource = BATTERY` would alarm immediately. It needs a new rule type for text values; today's rules only compare numbers.

### Test 2: with alarm delays, dead band and acknowledgement (2 cycles)

Same scenario after migration `V7`, with the 45-second outage. Times are local (CET) on 5 Dec 2026.

| Machine | Rule | Outside limit since | Alarm opened | Delay | Back to normal | First value / worst value |
|---|---|---|---|---|---|---|
| Blood refrigerator | High temperature (> 5.5 °C) | 19:29:37 | 19:29:47 | 10 s | 19:30:12 | 5.7 / 6.7 °C |
| Neonatal incubator | Low air temperature (< 35.5 °C) | 19:29:40 | 19:29:50 | 10 s | 19:30:13 | 35.47 / 34.8 °C |
| All three | Backup battery low (< 30 %) | 19:29:50–52 | 19:29:56–57 | 5–6 s | 19:30:27 | 20–28 / 12–13 % |
| Blood refrigerator | High temperature | 19:31:38 | 19:31:48 | 10 s | 19:32:13 | 5.9 / 6.9 °C |
| Neonatal incubator | Low air temperature | 19:31:43 | 19:31:54 | 11 s | 19:32:14 | 35.41 / 34.7 °C |
| All three | Backup battery low | 19:31:52–53 | 19:31:58 | 5–6 s | 19:32:28 | 20–28 / 12–13 % |

- **Exactly one incident per rule per outage:** 10 incidents in 2 cycles, no duplicates. Each stayed open 20–31 s, compared with as little as about 5 s in test 1.
- Every alarm opened only after its delay (10 s for temperature, 5 s for the battery, plus up to one reading interval).
- Every alarm closed only after the value had been past the dead band for the clear delay (10 s).
- The freezer again warmed only to about −74.5 °C, so it correctly raised no temperature alarm.
- **Acknowledgement:** the first fridge alert was acknowledged in the dashboard as "Test operator" with a comment. It then left *Open alerts*, the counter dropped from 5 to 4, and its audit trail showed *Alarm opened → Back to normal → Acknowledged* with the name and comment.
- **Acknowledged while still active:** a fridge high-temperature alert was acknowledged 3 s after it opened. It stayed in *Open alerts* as *Active · acknowledged* and closed by itself when the fridge was back to normal 28 s later. Its trail: *Alarm opened → Acknowledged → Back to normal*.
- The API refused a second acknowledgement (`409`), a blank comment (`400`) and an unknown incident (`404`). The audit table has database triggers that reject `UPDATE`, `DELETE` and `TRUNCATE`. Their presence was checked, but this test did not try to change the table.
- The other alerts from this test are still waiting for acknowledgement, which is the intended behaviour: someone has to review them.

