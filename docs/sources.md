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

## Incubator humidity

| Topic | What we took from it | Source |
|---|---|---|
| Humidity is prescribed for very premature babies | Practice ranges from about 60 to 85 % in the first week, then lower; above 75 % after 14 days may slow skin maturation | [RCH – Environmental humidity evidence table](https://www.rch.org.au/uploadedFiles/Main/Content/rchcpg/hospital_clinical_guideline_index/Environmental%20humidity_Evidence%20table.pdf); [RCH guideline](https://www.rch.org.au/rchcpg/hospital_clinical_guideline_index/Environmental_humidity_for_premature_neonates/) |
| Water loss through immature skin | Dehydration, electrolyte imbalance, weight loss | [Worcestershire NHS guideline](https://apps.worcsacute.nhs.uk/KeyDocumentPortal/Home/DownloadFile/3628) |
| Alarm limit | No free source gives a fixed humidity alarm limit; IEC 60601-2-19 is not freely available. ± 10 %RH is a demo value | [IEC 60601-2-19](https://webstore.iec.ch/en/publication/64023) |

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
