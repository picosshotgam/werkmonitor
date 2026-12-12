# Login, roles, no-data alarm and maintenance mode

Every outside source named here is listed with its link in [docs/sources.md](../sources.md).

## 1. Login and roles

**Why:** before, anyone could type any name when acknowledging an alarm. A real audit trail needs
to know *who* did something, so every person needs their own account, and shared logins are not
allowed (21 CFR Part 11; CASRAI). The German hospital IT security standard (B3S) asks for a role
and permission concept.

**Who may do what** (least privilege: each role gets only what the job needs):

| Action | Viewer (display) | Nurse | Technician | Admin |
|---|---|---|---|---|
| See machines, readings, alarms (live) | ✔ | ✔ | ✔ | ✔ |
| Acknowledge an alarm | | ✔ | ✔ | ✔ |
| Reset counters | | | ✔ | ✔ |
| Start / end maintenance mode | | | ✔ | ✔ |
| Register equipment (API) | | | | ✔ |
| Manage users and roles (Users page) | | | | ✔ |

**Everything needs a login.** The app opens on a full-screen login page; without a login the
backend returns no data at all (not even the live stream). A ward screen that should always show
alarms gets its own **Viewer** account: it can see everything but change nothing (least privilege).

**Trade-off to know:** if the display's session ends (backend restart, or logging out), the screen
shows the login page and no alarms until someone logs in again. Notifications to staff are not
affected; they come from the backend.

**How it is built (Spring Security, best practice from OWASP):**

- **Passwords** are stored only as **Argon2id** hashes with the OWASP minimum settings: 19 MiB
  memory, 2 iterations, parallelism 1 (OWASP Password Storage Cheat Sheet). The hash starts with
  `{argon2}`, so stronger settings can be introduced later.
- **Session cookie** is `HttpOnly` (JavaScript cannot read it) and `SameSite=Strict`; `Secure` is
  switched on with `COOKIE_SECURE=true` when the site runs on HTTPS. The session ID is **replaced at
  login** (no session fixation) and **deleted on the server at logout** (OWASP Session Management).
- **Server session timeout 15 min** (OWASP gives 15–30 min idle timeout for low-risk
  applications). Note: an open dashboard keeps loading live data, which keeps the session alive,
  so staff must log out themselves when they leave the PC. An automatic logout after inactivity
  was left out on purpose for this project.
- **CSRF protection:** every action sends the token from the `XSRF-TOKEN` cookie in the
  `X-XSRF-TOKEN` header, so another web site cannot trigger actions in a logged-in browser.
- **One error message** for every failed login ("Invalid username or password"), so nobody can find
  out which usernames exist (OWASP Authentication Cheat Sheet).
- **Lockout:** after 5 wrong passwords in a row the account is locked for 10 minutes. OWASP gives
  no fixed count; ten minutes is its example of a fixed lockout (it also describes a lockout that
  doubles with each failure). Both are settings (`werkmonitor.security.max-failed-logins`,
  `werkmonitor.security.lock-duration`). **Trade-off:** OWASP warns that lockout can be misused to
  lock other people out (denial of service): someone could lock the nurse's account at night. A
  hospital weighs this, e.g. with a longer threshold, a shorter lock, or admin unlock.
- **The server takes the person from the session.** A name sent in the request is ignored, so
  nobody can acknowledge "as someone else".
- **Audit log** (readable only by logged-in staff): logins, failed logins, lockouts, logouts and maintenance are written to
  `audit_log`, which (like the incident trail) can only be added to: the database refuses
  UPDATE, DELETE and TRUNCATE.
- **Gateways** are not people: they send readings with an **API key** (`X-Api-Key` header,
  compared in constant time). Set `INTAKE_API_KEY` (backend) and `WERKMONITOR_API_KEY` (gateway
  and simulator) outside local development.

### Users page (administrators)

The administrator manages accounts on the **Users** page (only visible to admins):

- **Create an account** with username, full name and role. The app shows a **one-time activation
  link** (once only). The administrator gives it to the person in person; the person opens it and
  chooses their own password. **Nobody else ever knows the password**, not even the administrator.
  Status on the Users page: *Waiting for activation* → *Active* (or *Link expired*).
- **Reset password**: the old password stops working at once, the account is unlocked, and the
  administrator gets a new activation link. Any older link stops working.
- **How the link is protected** (OWASP Forgot Password Cheat Sheet):
  - the code is 256 bits from a cryptographically secure random generator, so it cannot be guessed;
  - only its SHA-256 hash is stored, so a copy of the database contains no working links;
  - it works **once** and expires after `werkmonitor.security.activation-validity` (demo value
    24 h; no standard gives a fixed time);
  - the code is after `#` in the link, so the browser never sends it to a server or into a log,
    and it is removed from the address bar after use; the app also sends `Referrer-Policy: no-referrer`;
  - a wrong, used or expired link always gets the same message;
  - audit log: `ACTIVATION_LINK_CREATED` (by the admin), `ACCOUNT_ACTIVATED` (by the person).
- **Change the role**, **disable / enable** an account and **unlock** a locked account.
- **Edit** an account's full name and role.
- **Delete** only an account that has **never logged in** (e.g. created by mistake). An account
  that was used appears in the audit trail, so it can only be **disabled**; deleting it would leave
  audit entries that point to nobody.
- **Safety rules:** an administrator cannot disable or demote their own account, and the last
  active administrator cannot be removed, so the system can never be left without an admin.
- **Changes work at once:** the backend checks the person against the database on every request
  (OWASP Authorization: "validate permissions on every request"). A disabled person is logged out
  immediately; a new role applies to the next action.
- **Deny by default:** any request the security rules do not list is refused (OWASP Authorization).
- Every change is written to the audit log (USER_CREATED, USER_UPDATED, PASSWORD_RESET,
  USER_UNLOCKED, PASSWORD_CHANGED).

**Password rules** (OWASP Authentication Cheat Sheet):

- At least **8 characters** (project decision). **Trade-off:** OWASP allows 8 only together with a
  second factor (MFA); without MFA it recommends 15. A real installation should either add MFA or
  raise `PasswordPolicy.MIN_LENGTH` to 15.
- Up to 128 characters (OWASP: allow at least 64, so passphrases fit).
- **No** "one capital, one digit" rules; every character is allowed. A short sentence is a good password.
- Common passwords and passwords containing the username are refused. Only a small built-in list
  is used here; a real installation checks a breached-password list (e.g. Pwned Passwords).
- Changing your own password needs the current password (**Change password** in the sidebar).
- While typing, the form shows how many characters are still missing and whether the two
  passwords match.
- An administrator cannot reset their own password (that would lock them out); they use
  **Change password**.

**Log out** asks for confirmation first, so nobody is logged out by a misclick.

### Demo accounts (test values only)

These accounts exist only for the demo (migration V15). A real installation deletes them and gives
every person their own account.

| Username | Role | Demo password |
|---|---|---|
| nurse | Nurse | `qDK7O-wt6Pc-lV5jp` |
| technician | Technician | `C6he0-aXBkk-BNDGb` |
| display | Viewer (ward display) | `sKdSB-Gddv4-b2sfA` |
| admin | Admin | `cfZZx-qM8Mt-TGqfr` |

## 2. "No data" alarm

**Why:** if a machine or its gateway stops sending, the dashboard only showed "No recent data" and
nobody was told. The Richtlinie Hämotherapie asks for temperature **and function** monitoring with
alarms; a monitor that has gone silent is a function failure. Commercial systems also raise an
alarm when a sensor stops reporting (Telekom, Kontakt.io, Telsen).

**How it works:**

- Each machine has a rule "No data received" (operator `NO_DATA`, migration V14).
- A timer in the backend (`NoDataMonitor`, every 5 s) checks when the last reading **arrived**
  (server clock, because a silent machine sends no time).
- If nothing arrived for longer than the limit, an alarm opens and is notified/escalated like any
  other alarm. It closes by itself as soon as readings arrive again.
- **The limit** = the machine's send interval × the number of missed readings allowed.
  No standard gives a fixed time; vendors make it a setting. Demo: 6 missed readings
  (fridge 6 × 5 s = 30 s, freezer and incubator 6 × 2 s = 12 s). **The hospital sets the number in
  its risk assessment.**
- **Warning**, not critical: the monitoring has failed, not the machine; the machine's own local
  alarm still works.
- After the backend starts, each machine first gets one full limit before it can alarm, so a restart
  does not cause false alarms.
- **Limit:** if the backend itself is down, it cannot raise this alarm. A real installation needs
  an outside watchdog (e.g. the hospital's server monitoring) for the backend.

**Tested:** stopping the fridge gateway opened "No data received" after 34 s (limit 30 s) and
notified the ward contact; restarting the gateway closed it ("Readings are arriving again").

## 3. Maintenance mode

**Why:** cleaning, defrosting or repairing a fridge warms it up or unplugs it. Without a
maintenance mode this causes false alarms, and many false alarms teach staff to ignore alarms
("alarm fatigue"). Monitoring systems offer a "pause" for planned work (Kontakt.io, Monnit,
Cognosos).

**Rules (from ISA-18.2 "shelving" and the IEC 60601-1-8 timed "alarm paused" state):** muting
alarms is dangerous, so it must be **time-limited, have a reason, name the person and be logged**.

- Only **technicians and admins** can start it, with a **reason** and a **duration**.
- It **ends by itself** at the planned end; it can never be forgotten "on". Longest duration:
  8 h, a setting (`werkmonitor.maintenance.max-duration`) the hospital sets.
- **Readings keep being stored** and shown. Only **new** alarms (including "no data") are not
  opened. Alarms that were **already open stay open**.
- When it ends, the full alarm delay starts again from the next reading, and the "no data" limit
  counts from the end of maintenance.
- **Start, early end and automatic end** are written to `audit_log` with person, time and reason.
- The dashboard shows a purple **"Maintenance"** badge on the machine tile and on the machine page.

**Tested:** with a 1-minute maintenance on the fridge and its gateway stopped, no alarm opened
during maintenance; it ended by itself ("MAINTENANCE_EXPIRED"), and 30 s later the "No data"
alarm opened.
