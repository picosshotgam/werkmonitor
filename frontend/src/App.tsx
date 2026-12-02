import { lazy, Suspense, useEffect, useState } from 'react'
import type { Equipment, MeasurementBatch } from './types/monitoring'
import { formatLabel, formatMetric, formatTimestamp } from './utils/formatters'
import './App.css'

const MEASUREMENT_LIMIT = 12
const REFRESH_INTERVAL_MS = 5_000
const FRESH_READING_WINDOW_MS = 30_000
const MeasurementTrendChart = lazy(() => import('./components/MeasurementTrendChart'))

async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  })

  if (!response.ok) throw new Error(`WerkMonitor API returned HTTP ${response.status}.`)
  return response.json()
}

function App() {
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [selectedMachineId, setSelectedMachineId] = useState('')
  const [readings, setReadings] = useState<MeasurementBatch[]>([])
  const [equipmentError, setEquipmentError] = useState<string | null>(null)
  const [measurementError, setMeasurementError] = useState<string | null>(null)
  const [isEquipmentLoading, setIsEquipmentLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null)
  const [refreshSequence, setRefreshSequence] = useState(0)
  const [clockNow, setClockNow] = useState(0)
  const [chartMetricKey, setChartMetricKey] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    let isCancelled = false

    const loadEquipment = async () => {
      try {
        const result = await fetchJson('/api/v1/equipment', controller.signal)
        if (!Array.isArray(result)) throw new Error('The equipment response was not a list.')

        const availableEquipment = (result as Equipment[]).filter(
          (item) => item.machineId && item.displayName && item.equipmentType,
        )

        if (!isCancelled) {
          setEquipment(availableEquipment)
          setSelectedMachineId((current) =>
            current && availableEquipment.some((item) => item.machineId === current)
              ? current
              : availableEquipment[0]?.machineId ?? '',
          )
          setEquipmentError(null)
        }
      } catch (requestError) {
        if (!isCancelled && !(requestError instanceof DOMException && requestError.name === 'AbortError')) {
          setEquipmentError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load registered equipment.',
          )
        }
      } finally {
        if (!isCancelled) setIsEquipmentLoading(false)
      }
    }

    void loadEquipment()
    return () => {
      isCancelled = true
      controller.abort()
    }
  }, [])

  useEffect(() => {
    if (!selectedMachineId) return undefined

    let isCancelled = false
    let timerId: number | undefined
    const controller = new AbortController()

    const loadReadings = async () => {
      if (isCancelled) return
      setIsRefreshing(true)

      try {
        const result = await fetchJson(
          `/api/v1/equipment/${encodeURIComponent(selectedMachineId)}/measurements?limit=${MEASUREMENT_LIMIT}`,
          controller.signal,
        )
        if (!Array.isArray(result)) throw new Error('The measurements response was not a list.')

        if (!isCancelled) {
          setReadings(result as MeasurementBatch[])
          setLastCheckedAt(new Date().toISOString())
          setMeasurementError(null)
        }
      } catch (requestError) {
        if (!isCancelled && !(requestError instanceof DOMException && requestError.name === 'AbortError')) {
          setMeasurementError(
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
  }, [selectedMachineId, refreshSequence])

  const selectedEquipment = equipment.find((item) => item.machineId === selectedMachineId)
  const latestReading = readings[0]
  const receivedAt = latestReading ? new Date(latestReading.receivedAt).getTime() : Number.NaN
  const readingAge = clockNow - receivedAt
  const isRecent =
    clockNow > 0 && Number.isFinite(readingAge) && readingAge <= FRESH_READING_WINDOW_MS
  const connectionState = latestReading ? (isRecent ? 'live' : 'stale') : 'waiting'
  const connectionLabel = latestReading ? (isRecent ? 'Receiving data' : 'No recent data') : 'Awaiting data'
  const metricKeys = [...new Set(readings.flatMap((reading) => Object.keys(reading.measurements)))]
  const numericMetricKeys = [
    ...new Set(
      readings.flatMap((reading) =>
        Object.entries(reading.measurements)
          .filter(([, metric]) => typeof metric.value === 'number')
          .map(([key]) => key),
      ),
    ),
  ]
  const selectedChartMetric = numericMetricKeys.includes(chartMetricKey)
    ? chartMetricKey
    : numericMetricKeys[0] ?? ''
  const visibleError = equipmentError ?? measurementError

  const selectEquipment = (machineId: string) => {
    setMeasurementError(null)
    if (machineId === selectedMachineId) {
      setRefreshSequence((sequence) => sequence + 1)
      return
    }

    setReadings([])
    setLastCheckedAt(null)
    setChartMetricKey('')
    setSelectedMachineId(machineId)
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="/" aria-label="WerkMonitor dashboard">
          <span className="brand-mark" aria-hidden="true">W</span>
          <span>WerkMonitor</span>
        </a>
        <span className="header-divider" />
        <span className="header-section">Hospital equipment monitoring</span>
        <span className="environment-label"><span className="environment-dot" /> DEMO MODE</span>
      </header>

      <div className="dashboard-layout">
        <aside className="sidebar">
          <div className="sidebar-heading">Workspace</div>
          <div className="active-navigation">
            <span className="navigation-symbol" aria-hidden="true">▦</span>
            Dashboard
          </div>

          <div className="sidebar-heading equipment-heading">Equipment</div>
          <div className="equipment-list" aria-label="Registered equipment">
            {isEquipmentLoading && <p className="sidebar-message">Loading equipment…</p>}
            {!isEquipmentLoading && equipment.length === 0 && (
              <p className="sidebar-message">No equipment registered.</p>
            )}
            {equipment.map((item) => (
              <button
                aria-pressed={item.machineId === selectedMachineId}
                className={item.machineId === selectedMachineId ? 'equipment-option selected' : 'equipment-option'}
                key={item.machineId}
                onClick={() => selectEquipment(item.machineId)}
                type="button"
              >
                <span className="equipment-option-name">{item.displayName}</span>
                <span className="equipment-option-detail">
                  {item.machineId} · {formatLabel(item.equipmentType)}
                </span>
              </button>
            ))}
          </div>

          <div className="sidebar-footer">
            <span className="sidebar-footer-title">Data source</span>
            <span>Spring Boot API</span>
          </div>
        </aside>

        <main className="main-content">
          <div className="breadcrumb">Home <span>/</span> Monitoring</div>

          <section className="page-heading">
            <div>
              <p className="page-kicker">MONITORING</p>
              <h1>{selectedEquipment?.displayName ?? 'Equipment dashboard'}</h1>
              <p className="page-description">
                {selectedEquipment
                  ? `${formatLabel(selectedEquipment.equipmentType)} · ${selectedEquipment.machineId}`
                  : 'Select registered equipment to view its measurements.'}
              </p>
            </div>
            <button
              className="button button-primary"
              disabled={!selectedMachineId || isRefreshing}
              onClick={() => {
                setMeasurementError(null)
                setRefreshSequence((sequence) => sequence + 1)
              }}
              type="button"
            >
              <span className="refresh-symbol" aria-hidden="true">↻</span>
              Refresh
            </button>
          </section>

          {visibleError && (
            <div className="alert alert-error" role="status">
              <strong>Monitoring service unavailable.</strong> {visibleError} The dashboard will retry readings automatically.
            </div>
          )}

          {selectedEquipment && (
            <section className="equipment-status panel" aria-label="Equipment connection status">
              <div className="equipment-status-icon" aria-hidden="true">▣</div>
              <div className="equipment-status-copy">
                <strong>{selectedEquipment.displayName}</strong>
                <span>{selectedEquipment.machineId} · {formatLabel(selectedEquipment.equipmentType)}</span>
              </div>
              <span className={`status-badge status-${connectionState}`}>
                <span className="status-dot" />
                {connectionLabel}
              </span>
              <div className="status-time">
                <span>Latest received</span>
                <strong>{formatTimestamp(latestReading?.receivedAt)}</strong>
              </div>
            </section>
          )}

          {!isEquipmentLoading && equipment.length === 0 ? (
            <section className="panel empty-panel">
              <h2>No equipment is registered yet</h2>
              <p>Register a machine through the backend API, then reload this page to monitor it.</p>
            </section>
          ) : (
            <>
              <section className="section-block" aria-labelledby="metrics-title">
                <div className="section-heading">
                  <div>
                    <h2 id="metrics-title">Current measurements</h2>
                    <p>Values reported by the selected equipment</p>
                  </div>
                  <span className="subtle-label">Refreshes every 5 seconds</span>
                </div>

                <div className="metric-grid">
                  {latestReading ? (
                    Object.entries(latestReading.measurements).map(([key, metric]) => (
                      <article className="metric-panel panel" key={key}>
                        <div className="metric-panel-heading">
                          <span className="metric-swatch" />
                          <h3>{formatLabel(key)}</h3>
                        </div>
                        <div className="metric-reading">
                          <strong>{formatMetric(metric).replace(metric.unit ? ` ${metric.unit}` : '', '')}</strong>
                          {metric.unit && <span>{metric.unit}</span>}
                        </div>
                        <p>Latest reported value</p>
                      </article>
                    ))
                  ) : (
                    <div className="panel empty-measurements">
                      {selectedEquipment
                        ? 'Waiting for the first measurement from this equipment.'
                        : isEquipmentLoading
                          ? 'Loading registered equipment…'
                          : 'Select equipment from the list.'}
                    </div>
                  )}
                </div>
              </section>

              {selectedEquipment && (
                <Suspense fallback={<div className="panel trend-loading">Loading chart…</div>}>
                  <MeasurementTrendChart
                    readings={readings}
                    metricKeys={numericMetricKeys}
                    selectedMetricKey={selectedChartMetric}
                    onMetricChange={setChartMetricKey}
                  />
                </Suspense>
              )}

              <section className="panel history-panel" aria-labelledby="history-title">
                <div className="panel-heading history-heading">
                  <div>
                    <h2 id="history-title">Recent readings</h2>
                    <p>The latest {MEASUREMENT_LIMIT} measurement batches for this machine.</p>
                  </div>
                  <span className="history-count">{readings.length} shown</span>
                </div>

                <div className="table-scroll">
                  <table className="history-table">
                    <thead>
                      <tr>
                        <th scope="col">Measured</th>
                        {metricKeys.map((key) => <th scope="col" key={key}>{formatLabel(key)}</th>)}
                        <th className="sequence-column" scope="col">Sequence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {readings.map((reading) => (
                        <tr key={reading.id}>
                          <td><time dateTime={reading.measuredAt}>{formatTimestamp(reading.measuredAt)}</time></td>
                          {metricKeys.map((key) => (
                            <td key={key}>{formatMetric(reading.measurements[key])}</td>
                          ))}
                          <td className="sequence-column sequence-cell">{reading.sequenceNumber}</td>
                        </tr>
                      ))}
                      {readings.length === 0 && (
                        <tr>
                          <td className="empty-table" colSpan={metricKeys.length + 2}>
                            {measurementError ? 'Readings could not be loaded.' : 'No readings have been received yet.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="history-footer">
                  <span>Newest readings appear first</span>
                  <span>{lastCheckedAt ? `Last checked ${formatTimestamp(lastCheckedAt)}` : 'Waiting for first check'}</span>
                </div>
              </section>

              <p className="demo-note">
                Simulator data is for development. Alert thresholds and notifications are not configured yet.
              </p>
            </>
          )}
        </main>
      </div>
    </div>
  )
}

export default App
