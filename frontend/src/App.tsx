import { useEffect, useState } from 'react'
import './App.css'

const MACHINE_ID = 'BBR-001'
const MEASUREMENT_LIMIT = 12
const REFRESH_INTERVAL_MS = 5_000
const FRESH_READING_WINDOW_MS = 30_000

type MetricValue = string | number | boolean

type Metric = {
  value: MetricValue
  unit?: string
}

type MeasurementBatch = {
  id: string
  machineId: string
  sequenceNumber: number
  measuredAt: string
  receivedAt: string
  measurements: Record<string, Metric>
}

function formatTimestamp(value: string | undefined) {
  if (!value) return '—'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function formatTemperature(metric: Metric | undefined) {
  if (!metric) return { value: '—', unit: '°C' }

  const value =
    typeof metric.value === 'number'
      ? new Intl.NumberFormat('de-DE', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(metric.value)
      : String(metric.value)

  return { value, unit: metric.unit || '°C' }
}

function formatDoorStatus(metric: Metric | undefined) {
  if (!metric) return { label: '—', state: 'unknown' }

  if (typeof metric.value === 'boolean') {
    return metric.value
      ? { label: 'Open', state: 'open' }
      : { label: 'Closed', state: 'closed' }
  }

  const value = String(metric.value).toUpperCase()
  if (value === 'OPEN') return { label: 'Open', state: 'open' }
  if (value === 'CLOSED') return { label: 'Closed', state: 'closed' }

  return { label: String(metric.value), state: 'unknown' }
}

function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={spinning ? 'refresh-icon is-spinning' : 'refresh-icon'}
      viewBox="0 0 20 20"
      fill="none"
    >
      <path
        d="M16.3 8a6.5 6.5 0 0 0-11.1-3L3.8 6.4M3.7 4v2.9h2.9M3.7 12a6.5 6.5 0 0 0 11.1 3l1.4-1.4M16.3 16v-2.9h-2.9"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function EquipmentIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" fill="none">
      <rect x="10" y="5.5" width="20" height="29" rx="4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M10.5 17.5h19M25.5 11v3M25.5 22v7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M15 9.5h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity=".55" />
    </svg>
  )
}

function ThermometerIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M14 14.8V5a3 3 0 0 0-6 0v9.8a5 5 0 1 0 6 0Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M11 11v7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="11" cy="19" r="1.5" fill="currentColor" />
    </svg>
  )
}

function DoorIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M5 21V5.5A2.5 2.5 0 0 1 7.5 3H19v18H5Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M15.5 12h.1M5 21h15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

function App() {
  const [readings, setReadings] = useState<MeasurementBatch[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(true)
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null)
  const [refreshSequence, setRefreshSequence] = useState(0)
  const [clockNow, setClockNow] = useState(0)

  useEffect(() => {
    let isCancelled = false
    let timerId: number | undefined
    const controller = new AbortController()

    const loadReadings = async () => {
      if (isCancelled) return
      setIsRefreshing(true)

      try {
        const response = await fetch(
          `/api/v1/equipment/${encodeURIComponent(MACHINE_ID)}/measurements?limit=${MEASUREMENT_LIMIT}`,
          {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          },
        )

        if (!response.ok) {
          throw new Error(`WerkMonitor API returned HTTP ${response.status}.`)
        }

        const result: unknown = await response.json()
        if (!Array.isArray(result)) {
          throw new Error('The measurements response was not a list.')
        }

        if (!isCancelled) {
          setReadings(result as MeasurementBatch[])
          setLastCheckedAt(new Date().toISOString())
          setError(null)
        }
      } catch (requestError) {
        if (!isCancelled && !(requestError instanceof DOMException && requestError.name === 'AbortError')) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load the latest readings.',
          )
        }
      } finally {
        if (!isCancelled) {
          setIsRefreshing(false)
          setClockNow(Date.now())
          timerId = window.setTimeout(loadReadings, REFRESH_INTERVAL_MS)
        }
      }
    }

    void loadReadings()

    return () => {
      isCancelled = true
      controller.abort()
      if (timerId !== undefined) window.clearTimeout(timerId)
    }
  }, [refreshSequence])

  const latestReading = readings[0]
  const temperature = formatTemperature(latestReading?.measurements.internalTemperature)
  const door = formatDoorStatus(latestReading?.measurements.doorStatus)
  const receivedAt = latestReading ? new Date(latestReading.receivedAt).getTime() : Number.NaN
  const readingAge = clockNow - receivedAt
  const isRecent =
    clockNow > 0 &&
    Number.isFinite(readingAge) &&
    readingAge <= FRESH_READING_WINDOW_MS
  const connectionLabel = latestReading
    ? isRecent
      ? 'Receiving data'
      : 'No recent data'
    : 'Awaiting data'
  const connectionState = latestReading ? (isRecent ? 'live' : 'stale') : 'waiting'

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="/" aria-label="WerkMonitor dashboard">
            <span className="brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="brand-copy">
              <strong>WerkMonitor</strong>
              <small>Equipment monitoring</small>
            </span>
          </a>

          <div className="topbar-meta">
            <span className="demo-pill">
              <span className="demo-pill-dot" />
              Simulator environment
            </span>
            <span className="topbar-divider" />
            <span className="topbar-label">Hospital operations</span>
          </div>
        </div>
      </header>

      <main className="page-content">
        <div className="breadcrumb" aria-label="Breadcrumb">
          <span>Overview</span>
          <span className="breadcrumb-separator" aria-hidden="true">/</span>
          <span className="breadcrumb-current">Equipment</span>
        </div>

        <section className="page-heading">
          <div>
            <p className="eyebrow">MONITORING</p>
            <h1>Equipment overview</h1>
            <p className="page-description">
              A clear view of equipment readings and connection status.
            </p>
          </div>
          <button
            className="refresh-button"
            type="button"
            onClick={() => setRefreshSequence((sequence) => sequence + 1)}
            disabled={isRefreshing}
          >
            <RefreshIcon spinning={isRefreshing} />
            <span>{isRefreshing ? 'Refreshing' : 'Refresh'}</span>
          </button>
        </section>

        {error && (
          <div className="error-banner" role="status">
            <span className="error-mark" aria-hidden="true">!</span>
            <div>
              <strong>Could not reach the monitoring service</strong>
              <p>{error} The dashboard will retry automatically.</p>
            </div>
          </div>
        )}

        <section className="overview-grid" aria-label="Selected equipment status">
          <article className="equipment-card">
            <div className="equipment-card-header">
              <div className="equipment-icon">
                <EquipmentIcon />
              </div>
              <span className={`connection-pill connection-${connectionState}`}>
                <span className="connection-dot" />
                {connectionLabel}
              </span>
            </div>

            <div className="equipment-card-main">
              <p className="card-overline">SELECTED EQUIPMENT</p>
              <h2>Demo blood refrigerator</h2>
              <p className="equipment-type">Blood refrigerator · {MACHINE_ID}</p>
            </div>

            <div className="equipment-card-footer">
              <span>Latest received</span>
              <strong>{formatTimestamp(latestReading?.receivedAt)}</strong>
            </div>
          </article>

          <article className="metric-card">
            <div className="metric-card-heading">
              <div className="metric-icon temperature-icon">
                <ThermometerIcon />
              </div>
              <span className="metric-label">Internal temperature</span>
            </div>
            <div className="metric-value">
              <strong>{temperature.value}</strong>
              <span>{temperature.unit}</span>
            </div>
            <p className="metric-caption">Latest reported reading</p>
          </article>

          <article className="metric-card">
            <div className="metric-card-heading">
              <div className={`metric-icon door-icon door-icon-${door.state}`}>
                <DoorIcon />
              </div>
              <span className="metric-label">Door status</span>
            </div>
            <div className={`door-value door-value-${door.state}`}>{door.label}</div>
            <p className="metric-caption">Latest reported reading</p>
          </article>
        </section>

        <section className="readings-panel" aria-labelledby="readings-title">
          <div className="readings-heading">
            <div>
              <p className="eyebrow">MEASUREMENT HISTORY</p>
              <h2 id="readings-title">Recent readings</h2>
              <p className="readings-description">
                The latest {MEASUREMENT_LIMIT} measurement batches from {MACHINE_ID}.
              </p>
            </div>
            <div className="update-meta">
              <span className="update-indicator" />
              <div>
                <strong>Auto refresh</strong>
                <span>Every 5 seconds</span>
              </div>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Measured</th>
                  <th scope="col">Temperature</th>
                  <th scope="col">Door</th>
                  <th scope="col" className="sequence-column">Sequence</th>
                </tr>
              </thead>
              <tbody>
                {readings.map((reading) => {
                  const rowTemperature = formatTemperature(
                    reading.measurements.internalTemperature,
                  )
                  const rowDoor = formatDoorStatus(reading.measurements.doorStatus)

                  return (
                    <tr key={reading.id}>
                      <td>
                        <time dateTime={reading.measuredAt}>
                          {formatTimestamp(reading.measuredAt)}
                        </time>
                      </td>
                      <td className="temperature-cell">
                        {rowTemperature.value} {rowTemperature.unit}
                      </td>
                      <td>
                        <span className={`door-tag door-tag-${rowDoor.state}`}>
                          <span className="door-tag-dot" />
                          {rowDoor.label}
                        </span>
                      </td>
                      <td className="sequence-column sequence-cell">{reading.sequenceNumber}</td>
                    </tr>
                  )
                })}
                {readings.length === 0 && (
                  <tr>
                    <td className="empty-state" colSpan={4}>
                      {error ? 'No readings are available while the service is unreachable.' : 'Waiting for the first measurement…'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="panel-footer">
            <span>{readings.length} {readings.length === 1 ? 'reading' : 'readings'} shown</span>
            <span>
              {lastCheckedAt ? `Last checked ${formatTimestamp(lastCheckedAt)}` : 'Waiting for first check'}
            </span>
          </div>
        </section>

        <p className="demo-note">
          <span aria-hidden="true">i</span>
          Simulator data is for development. Alert thresholds and notifications are not configured yet.
        </p>
      </main>

      <footer className="page-footer">
        <span>WerkMonitor</span>
        <span>Development dashboard</span>
      </footer>
    </div>
  )
}

export default App
