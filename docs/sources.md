# Sources

The OWASP quotes were checked against the original cheat-sheet text on 2026-12-08.

Every design decision that is based on an outside source is listed here, so the project
documentation can cite it. Where no source gives a fixed number, the value is a **setting**, and
the demo value is marked as such: a hospital sets it in its own risk assessment.

## Alarm management (general)

| Topic | What we took from it | Source |
|---|---|---|
| Alarm states (active / acknowledged / back to normal) | The four alert states and "acknowledge" | ANSI/ISA-18.2 and IEC 62682 (alarm management standards); overview: [ISA – Alarm management life cycle](https://www.isa.org/intech-home/2018/march-april/features/alarm-management-life-cycle) |
| Shelving and out-of-service alarms | Suppressed alarms must be tracked (time shelved, time out of service) and checked before they return to service | [ISA InTech – Alarm management life cycle](https://www.isa.org/intech-home/2018/march-april/features/alarm-management-life-cycle); [ISA-TR18.2.5 preview](https://www.isa.org/getmedia/3b68ebbf-eff7-476a-ad57-7b60072c7e8a/TR_18-2-5_Preview.pdf) |
| Timed pause vs. switching an alarm off | Medical alarm systems separate a *paused* state (time-limited) from *off* (indefinite) | IEC 60601-1-8, clause 6.8 "Alarm signal inactivation states" ([VDE preview](https://vde-verlag.de/iec-normen/preview-pdf/info_iec60601-1-8{ed2.2}en.pdf)) |
| Incubator alarm limits | Limits follow the setpoint | IEC 60601-2-19 (see [docs/machines/README.md](machines/README.md)) |

## Blood storage in Germany

| Topic | What we took from it | Source |
|---|---|---|
| Temperature **and function** monitoring with alarms | Blood storage units need measuring, recording and alarm devices for temperature and function monitoring → the *no data* alarm is part of function monitoring | [Richtlinie Hämotherapie, Gesamtnovelle 2023 (Bundesärztekammer)](https://www.bundesaerztekammer.de/fileadmin/user_upload/BAEK/Themen/Medizin_und_Ethik/Richtlinie-Haemotherapie-2023_neu2.pdf) |
| Continuous recording | Temperature recording of a blood refrigerator must be continuous | [KH-CIRS case report (January 2026)](https://www.kh-cirs.de/faelle/januar26.pdf) |

## No-data ("communication lost") alarm

| Topic | What we took from it | Source |
|---|---|---|
| Sensor failure raises an alarm | Commercial systems alarm when a sensor fails, not only on temperature | [Telekom – IoT vaccine fridge monitoring](https://www.telekom.com/de/newsroom/aktuelles/medieninformationen/2021/07/keine-impfdosen-verlieren) |
| "Not reporting" / "offline" states | Systems separate a sensor that stopped reporting from other states; readings are buffered and synced later | [Kontakt.io – Monitor statuses](https://support.kontakt.io/hc/en-gb/articles/29140706037276-Monitor-statuses) |
| Timeout is configurable | Offline alerts fire when a sensor stops transmitting; the timing is set per installation. **No standard gives a fixed time.** | [Telsen – Alerts](https://telsen.freshdesk.com/support/solutions/articles/202000102213); [Digi – default alert settings](https://digi.com/support/knowledge-base/the-factory-default-settings-for-alerts-in-the-col) |

## Maintenance mode

| Topic | What we took from it | Source |
|---|---|---|
| Pause a monitor for planned work | Readings keep being logged, alarms are suppressed, the pause is recorded in the history, and alarms stay quiet for an arming delay after the pause | [Kontakt.io – Pause a Monitor](https://support.kontakt.io/hc/en-gb/articles/29140720621340-Pause-a-Monitor) |
| Defrost and restocking exceptions | Vendors offer scheduled exceptions or defrost handling to avoid false alarms | [Monnit – Commercial refrigeration](https://monnit.com/applications/commercial-refrigeration/); [Cognosos](https://cognosos.com/?p=25095) |
| Must be time-limited and audited | See ISA-18.2 shelving and IEC 60601-1-8 above | — |

## Login, roles and audit trail

| Topic | What we took from it | Source |
|---|---|---|
| One person per signature | Each electronic signature is unique to one person; audit trails record who did what | 21 CFR Part 11 ([overview](https://Www.Wikipedia.org/wiki/21_CFR_11)) |
| Shared logins break compliance | A system run with a shared login is not compliant, whatever the product claims | [CASRAI – 21 CFR Part 11 temperature monitoring](https://casrai.org/dictionary/term/21-cfr-part-11-temperature-monitoring) |
| Password hashing | Argon2id first choice, minimum 19 MiB memory, 2 iterations, parallelism 1 | [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) |
| Sessions | Cookie-based session IDs; Secure, HttpOnly, SameSite=Strict; new session ID after login; server-side invalidation on logout; idle timeout 2–5 min for high-value and 15–30 min for low-risk applications; example absolute timeout 4–8 h for an office worker | [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) |
| Login errors and lockout | One generic error message ("invalid user or password"); lock the account after repeated failures (fixed example: ten minutes, or exponential); the threshold is left open; lockout must not become a denial of service | [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) |
| Password rules | We use 8 (project decision; OWASP: 15 without MFA, 8 with MFA); allow at least 64; no composition rules; block common/breached passwords; current password needed to change it | [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) |
| Roles and permissions | Least privilege; deny by default; validate permissions on every request; never rely on client-side checks | [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) |
| German hospital IT security | Roles and access rights are part of the hospital security standard (B3S) | [DKG – B3S Krankenhaus V1.3.1 (2026)](https://www.dkgev.de/fileadmin/Mediapool/2_Themen/2.1_Digitalisierung_Daten/2.1.4._IT-Sicherheit_und_technischer_Datenschutz/2.1.4.1._IT-Sicherheit_im_Krankenhaus/B3S_V1.3.1_Reinfassung._2026-01-14.pdf) |

## Incubator alarm limits (real device)

GE/Ohmeda **Giraffe OmniBed Operator's Manual**, doc. 6600-0342-011 (2001), pages 1-11 to 1-16 and alarm table p. 1-16 (20 of the PDF). Copy: [1usedmedicalequipment.com PDF](https://www.1usedmedicalequipment.com/wp-content/uploads/2019/02/GE-Ohmeda-Giraffe-Infant-Incubator-Operator-Manual.pdf). One manufacturer, older model; other incubators may differ.

| Alarm | Limit in the manual | Mode |
|---|---|---|
| High Air Temp | more than 1.5 °C over the air set temperature | air mode, canopy closed |
| Low Air Temp | more than 3.0 °C under the air set temperature; suspended 60 min after power on, 30 min after closing the canopy, 15 min after raising the setpoint | air mode, canopy closed |
| Baby Hot / Baby Cold | 1.0 °C over / under the skin set temperature (adjustable to 0.5 °C) | baby (skin) mode |
| Air Temp >38 °C | > 38 °C when the set temperature is below 37 °C; heater off, not self-resetting | all modes |
| Air Temp >40 °C | > 40 °C when the set temperature is above 37 °C | all modes |
| Humidifier | "Add Water" (reservoir low), probe failure, humidifier failure; no humidity deviation alarm listed | — |
| Power Failure / Fan Failure | at once, high priority | all modes |
| Check Baby (heater) | radiant heater at 100 % for more than 12 min; after 15 min dual tone and heater off (p. 1-14) | **canopy open only** (radiant warmer) |
| Air Probe Failure / Air Probe Disconnect | at once, high priority, heater off (p. 1-13) | canopy closed |

Settings and performance from the same manual (pp. 1-2, A-1, A-2): air set temperature 20–37 °C (37–39 °C only with the >37 °C button); skin (baby) set temperature 35–37 °C (37–37.5 °C with the button); humidity setting 30–95 %RH in 5 % steps; operating room temperature 20–30 °C; control accuracy ± 1.0 °C; variability ± 0.5 °C; warm-up < 50 min.

**Data interface:** GE/Datex-Ohmeda **Giraffe OmniBed Service Manual**, doc. 6600-0343-000 (2001), Appendix C "RS-232 Serial Data", pp. 249–251 (PDF pp. 278–280). Copy: [usme.com PDF](https://usme.com/wp-content/uploads/2022/06/GE_Giraffe_OmniBed_Technical_Manual.pdf).

| Fact | Value | Page |
|---|---|---|
| Port | female 9-pin D connector, shared with Nurse Call: pin 2 receive, pin 3 transmit, pin 5 ground | 249 |
| Settings | 19200 bps, no parity, 8 data bits, 1 stop bit; ASCII; repeated every 2 s | 249 |
| Power failure | "all serial communication will cease until power is restored" | 249 |
| Line | `HYB_1.40,36.1,OPEN,28.3,33.0,36.5,100,N,N,C,00,063,D,L,02043,0000,00,43,000,000,03,00`: product + software, probe 1, probe 2 (`OPEN` = none), air, DET, patient control temperature, heater power, patient / open bed / closed bed mode, humidity set point (`00` = off), humidity, air curtain LED, fan speed, heat sink resistance, weight (g), O2 set point, O2, SpO2, pulse rate (these four from software 1.42), alarm codes, `00` | 249–250 |
| Nurse Call contact | pins 1–6 closed when normal, open on alarm or power off | 250–251 |

Not in the manual: what each alarm code means, its priority, the line ending. Used in migration `V31`: humidifier, mains power and device-fault rules retired (the line has none of these values); *Incubator alarm* (any code, CRITICAL, our choice) replaces *Device fault*. SpO2, pulse rate and weight are not forwarded (patient data).

Used in migrations `V22` (humidifier) and `V23` (temperature, power, fan). **Not modelled yet:** the 60 / 30 / 15 min pause of *Low Air Temp* after power-on, closing the canopy or raising the setpoint, and the escalation of Baby Hot/Cold to high priority after 5 min at more than 2 °C. The manual has no door-open and no battery-level alarm, so ours are switched off for the incubator. *Check Baby* (heater at 100 % for 12 min) applies only with the canopy open, so there is no heater alarm for our closed incubator; `heaterOutputPercent` is shown for information.

## Blood fridge alarms (real device)

Thermo Scientific, *Blood Bank Refrigerators TSX Series, Installation and Operation*, 327930H01, Rev. J, February 2021. https://documents.thermofisher.com/TFS-Assets/LPD/manuals/327930H01_RevJ_English.pdf

| Item | What the manual says | Page |
|---|---|---|
| Temperature alarms | "Default cold and warm alarm values are 2°C and 5.5°C"; setpoint 4 °C default | 31 (9.7 Alarms), 23 |
| Door | alarm "when the door is ajar for approximately 3 minutes with default door alarm setting" | 31 |
| Power failure | audible alarm on power failure, no delay given | 31 |
| Battery | a "Battery low" indicator decided by the fridge (no percentage): "illuminates when the backup battery is low"; troubleshooting "Low battery icon is lit: 12V backup battery needs to be replaced"; replace the alarm battery every twelve months at most | 26, 32, 38, 39 |

Used in migration `V27`: low 2.0 °C, high 5.5 °C, power at once, door 180 s; the 30 % battery rule is switched off. Migration `V29`: *Battery low* (`batteryStatus` = `LOW`), WARNING, at once. Both temperature limits lie inside the +2 to +6 °C of the Richtlinie Hämotherapie (see *Blood storage in Germany*).

## Freezer alarms (real device)

Thermo Scientific, *Ultra Low Temperature Freezers TSX Series, Installation and Operation*, 328442H01, Revision L, 01/2021. https://documents.thermofisher.com/TFS-Assets/LPD/manuals/TSX%20User%20Manual%20EN_revL%20(current).pdf

| Item | What the manual says | Page |
|---|---|---|
| Clean Filter | "Clean Filter Active": notification, no tone, yellow; "Recommend to clean the filter and condenser" | 50 (Appendix A) |
| Filter / condenser cleaning | Condenser filters every two or three months; condenser at least every six months | 36 |
| Compressor Temperature | Alarm setpoint for the second-stage compressor sump temperature, range 70–98 °C, default 94 °C | 18 |
| Compressor Temperature notification | no tone, yellow, "Contact customer service" | 50 |
| Compressors run continuously | Troubleshooting symptom only: low setpoint, frost, dirty condenser, damaged gasket | 40 |
| Door Open Ajar | "Door open for greater than 3 minutes will cause door open alarm", high priority | 46 |
| System Battery Low | notification decided by the freezer ("System battery is XX.XV. Recommend replacing battery"), no percentage | 47 |
| Warm / cold alarm | set by the user: warm from −40 °C to within 5 °C of the setpoint, cold from −99 °C to within 5 °C; warm alarm off for 12 h after a warm start | 18 |
| Remote Serial | "The remote serial tab allows for a MODBUS ASCII protocol to interface to the unit" | 23 |
| Modbus ASCII register table | MODBUS ASCII, 2400 bps–57.6 kbps, 7 data bits, 1 stop bit, even parity, address 0–255; registers: display temperature `0x500` (whole °C), alarms `0x514`, setpoints `0x530`/`0x538`/`0x53C` (tenths), line voltage `0x4F8`, system status `0x66F`, relay enclosure status `0x670` | 63–74 (Appendix D) |

Used in migrations `V25` (*Clean filter*, WARNING, at once) and `V26` (*Compressor temperature high*, > 94 °C, WARNING, at once). No compressor run-time alarm: the manual has none. Migration `V28`: door 180 s, power and device fault at once, 30 % battery rule switched off. Migration `V29`: *Battery low* (`batteryStatus` = `LOW`, the freezer's *System Battery Low*), WARNING, at once; priority *None* in the manual, so our lowest level. The warm/cold limits (−70 / −90 °C) stay hospital settings inside the manual's ranges; their 10 s delay is ours, the manual gives none. The normal compressor temperatures in the simulator are synthetic; the manual gives only the limit. The manual does not say what makes the freezer report a dirty filter; the freezer decides that itself. Migration `V30`: the freezer reports through Modbus ASCII; the door rule now times `doorOpen` (180 s), and *Compressor health* (alarm bit b7, WARNING, at once) replaces the `V26` temperature rule, because the register table has no sump temperature. Mistakes in Appendix D's examples (wrong LRC in the 2-register answers, a 1-register answer one byte short, bit b1 missing from the alarm list, `0xFFFFFB2` for −78) are listed in `network/README.md`.

## Incubator oxygen

The GE Giraffe OmniBed has no oxygen control of its own (manual p. 3-7: free-flow oxygen only with an external servo-controlled system), so the oxygen limit comes from Dräger:

- Dräger, *Instructions for use Isolette 8000 plus* (MU25944): oxygen alarm limit default ± 3 % from the set point, adjustable 3–5 %; separate alarms above and below the set point. https://www.draeger.com/Content/Documents/Content/isolette-8000-plus-sw-5n-ifu-mu25944-en.pdf
- Dräger Air-Shields, *Isolette C2000 user manual*: "Low Oxygen%" / "High Oxygen%" when the oxygen leaves the ± 3 % limit.
- Older Dräger Incubator 8000 IC: ± 5 vol.% (not used).

The wording above was taken from search-result excerpts of these manuals; the PDFs could not be read in full here (download blocked), so page numbers are missing. Not found: the alarm priority and any alarm delay. Used in migration `V24`: ± 3 %, WARNING, no delay. The 30 % setpoint in the simulator is an example only; room air is about 21 %.

## Incubator humidity

| Topic | What we took from it | Source |
|---|---|---|
| Humidity is prescribed for very premature babies | Practice ranges from about 60 to 85 % in the first week, then lower; above 75 % after 14 days may slow skin maturation | [RCH – Environmental humidity evidence table](https://www.rch.org.au/uploadedFiles/Main/Content/rchcpg/hospital_clinical_guideline_index/Environmental%20humidity_Evidence%20table.pdf); [RCH guideline](https://www.rch.org.au/rchcpg/hospital_clinical_guideline_index/Environmental_humidity_for_premature_neonates/) |
| Water loss through immature skin | Dehydration, electrolyte imbalance, weight loss | [Worcestershire NHS guideline](https://apps.worcsacute.nhs.uk/KeyDocumentPortal/Home/DownloadFile/3628) |
| Alarms | A real incubator (GE Giraffe OmniBed) has no humidity-off-setpoint alarm; it alarms on the humidifier: Add Water and Check Water Reservoir (informational), Humidity Probe Failure and Humidifier Failure (high priority). Implemented in V22; the demo ± 10 %RH alarm (V21) is retired | GE Giraffe OmniBed Operator's Manual 6600-0342-011, pp. 1-15, 1-17 (see *Incubator alarm limits* above) |

## New accounts: first password

| Topic | What we took from it | Source |
|---|---|---|
| Temporary password must be changed at first use and stop working after that | Common practice (control IA-5 in NIST SP 800-53); exact SP 800-63B-4 wording still to be checked in the PDF | [NIST SP 800-63B-4](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-63B-4.pdf); [nhimg.org](https://nhimg.org/?p=249761); [Fluid Attacks – req. 136](https://db.fluidattacks.com/req/136/) |
| Short validity for first-login passwords | Vendor guidance: 24–48 h maximum (vendor opinion, not a standard) | [Avatier – temporary password best practices](https://www.avatier.com/blog/temporary-password-best-practices) |
| Reset/activation tokens: random (CSPRNG), long, single use, expire, stored securely; no-referrer | Implemented for activation links (V20, ActivationCodes, ActivationController) | [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html); [nhimg.org – forgot password flow](https://nhimg.org/forgot-password-flow-guide) |
| One-time activation link instead of a temporary password | Single-use, expiring link; the admin never knows the password | [Auth0 – invite-only applications](https://auth0.com/docs/tutorials/creating-invite-only-applications); [Logto – one-time token](https://docs.logto.io/end-user-flows/one-time-token); [WSO2 – invited user registration](https://is.docs.wso2.com/en/next/guides/flows/invited-user-registration/) |

## Alerts by phone (research for a later step)

| Topic | What we took from it | Source |
|---|---|---|
| Escalation plan | Define who gets the first alarm, the backup, and the time between escalation steps | [HFM Magazine](https://www.hfmmagazine.com/node/696087); [AAMI – Secondary alarm notification](https://www.aami.org/docs/default-source/foundation/alarms/bit/2017horizons_secondary_notification.pdf) |
| SMS is not enough on its own | SMS gives no proof the nurse received the alarm; hospitals move to smartphones/DECT with acknowledgement | [ALE – caregiver notification](https://www.al-enterprise.com/en/blog/efficient-caregiver-notification); [J Hosp Med – secure texting threats](https://mdedge.com/jhospmed/article/208022/hospital-medicine/secure-text-messaging-healthcare-latent-threats-and) |
| WhatsApp not recommended | German data protection authorities (DSK) set strict rules for messengers in hospitals (work devices, verified users); state authorities advise against WhatsApp for work use | [DSK – Messenger in hospitals (whitepaper)](https://www.datenschutz-mv.de/static/DS/Dateien/Entschliessungen/Datenschutz/20191106_WP_%20Messenger_in_KrankenHaeusern.pdf); [LfD Niedersachsen – WhatsApp note](https://www.lfd.niedersachsen.de/download/138075/Merkblatt_fuer_Verantwortliche_von_Behoerden_und_sonstigen_oeffentlichen_Stellen_in_Niedersachsen_zur_Nutzung_von_WhatsApp_.pdf) |
| WhatsApp Business API | Automatic messages need Meta business verification, pre-approved templates, and cost per message | [Meta – WhatsApp Business Platform pricing](https://developers.facebook.com/docs/whatsapp/pricing) |
| DECT in German hospitals | Alarm systems connected to the phone system with DECT handsets for nursing staff | [Auerswald](https://www.auerswald.de/en/alarming-the-safe-way) |

## Market overview (features of real systems)

[Sonicu](https://www.sonicu.com/hospital-refrigerator-monitoring) ·
[Sensaphone](https://sensaphone.com/blogs/news/prevent-medical-cold-storage-failures-with-sensaphone-remote-monitoring-systems) ·
[CenTrak – Blood bank](https://centrak.com/solutions/environment/blood-bank) ·
[Envigilance – Blood bank compliance](https://envigilance.com/blog/blood-bank-temperature/)
