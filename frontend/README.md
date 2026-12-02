# WerkMonitor dashboard

The React and TypeScript dashboard displays the latest readings for the demo blood refrigerator (`BBR-001`). It fetches the Spring Boot API every five seconds and shows the most recent temperature, door status, and measurement history.

## Run locally

Start PostgreSQL and the Spring Boot backend first. The backend should be available at `http://127.0.0.1:8080`.

From the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite. The Vite development server proxies `/api` requests to the Spring Boot backend, so no separate CORS configuration is needed for local development.

The simulator and Modbus gateway can run separately using the instructions in [`../network/README.md`](../network/README.md). They provide fresh data for the dashboard. Without them, the dashboard can still show previously stored readings and marks them as stale after 30 seconds.

Alert thresholds, incident workflows, and push notifications are not part of this dashboard step.
