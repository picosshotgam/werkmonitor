# WerkMonitor dashboard

The React and TypeScript dashboard starts with a searchable equipment overview, including latest readings, connection freshness, and active incident counts. Select a machine to open its measurements, recent history, ECharts trend, demo rules, and incidents. A single Server-Sent Events connection streams accepted readings to the overview and selected machine; REST calls load the initial snapshot and detail history. The chart imports only the line series, axes, tooltip, and SVG renderer it uses, and is loaded separately from the initial dashboard code.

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

All seeded incident thresholds are demo values only. They are not approved hospital alarm limits. SSE updates the screen only; user assignment, acknowledgment workflows, and phone notifications are not part of this demo.
