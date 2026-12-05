# WerkMonitor dashboard

The React and TypeScript dashboard is a single screen with a left sidebar. *Overview* shows every machine as a tile, machines that need attention first, with the open alerts and the system status. *Machines* expands into the three machines; picking one switches the reading cards, trend chart and status panel without a page change. *Alerts* lists the incident history with each incident's audit trail. Export CSV downloads the loaded readings of the selected machine (semicolon-separated with decimal commas, for German spreadsheet software).

A single Server-Sent Events connection streams accepted readings to every part of the screen; REST calls load the initial snapshot. Readings already loaded for a machine stay cached and live, so switching back is instant. If the stream drops (for example while the backend restarts), the dashboard reconnects on its own and reloads the snapshot. The trend chart draws the machine's alarm limits as dashed lines and is loaded separately from the initial dashboard code.

## Run locally

Start PostgreSQL and the Spring Boot backend first. The backend should be available at `http://127.0.0.1:8080`.

From the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite. The Vite development server proxies `/api` requests to the Spring Boot backend, so no separate CORS configuration is needed for local development.

The Modbus blood-refrigerator simulator and gateway, plus REST simulators for the ultra-low freezer and neonatal incubator, are described in [`../network/README.md`](../network/README.md). They provide synthetic data for the dashboard. Without them, stored readings remain visible and are marked as having no recent data after 30 seconds.

All seeded incident thresholds are demo values only. They are not approved hospital alarm limits. An alert stays in *Open alerts* until it is back to normal **and** acknowledged: the acknowledge dialog records a name and a comment in the incident's audit trail, which cannot be changed. There is no login yet, so the name is self-declared. SSE updates the screen only; escalation and phone or e-mail notifications are not part of this demo.
