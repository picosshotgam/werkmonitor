import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type {
  EquipmentOverview,
  Incident,
  IncidentRule,
  LiveMeasurementEvent,
  MeasurementBatch,
} from './types/monitoring'
import { formatLabel, formatMetric, formatMetricValue, formatTimestamp } from './utils/formatters'
import './App.css'

const MEASUREMENT_LIMIT = 12
const EQUIPMENT_PAGE_SIZE = 25
const FRESH_READING_WINDOW_MS = 30_000
const MeasurementTrendChart = lazy(() => import('./components/MeasurementTrendChart'))

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  })

  if (!response.ok) throw new Error(`WerkMonitor API returned HTTP ${response.status}.`)
  return response.json()
}

function mergeReading(readings: MeasurementBatch[], next: MeasurementBatch) {
  return [next, ...readings.filter((reading) => reading.id !== next.id)]
    .sort((first, second) => new Date(second.measuredAt).getTime() - new Date(first.measuredAt).getTime())
    .slice(0, MEASUREMENT_LIMIT)
}

function isMoreRecentReading(next: MeasurementBatch | null | undefined, current: MeasurementBatch | null | undefined) {
  if (!next) return false
  if (!current) return true
  const measuredDifference = new Date(next.measuredAt).getTime() - new Date(current.measuredAt).getTime()
  if (measuredDifference !== 0) return measuredDifference > 0
  return new Date(next.receivedAt).getTime() >= new Date(current.receivedAt).getTime()
}

function statusFor(reading: MeasurementBatch | null | undefined, now: number) {
  if (!reading) return { className: 'waiting', label: 'Awaiting data' }
  const receivedAt = new Date(reading.receivedAt).getTime()
  if (Number.isFinite(receivedAt) && now - receivedAt <= FRESH_READING_WINDOW_MS) {
    return { className: 'live', label: 'Receiving data' }
  }
  return { className: 'stale', label: 'No recent data' }
}

function App() {
  const [equipment, setEquipment] = useState<EquipmentOverview[]>([])
  const [selectedMachineId, setSelectedMachineId] = useState('')
  const [readings, setReadings] = useState<MeasurementBatch[]>([])
  const [incidentRules, setIncidentRules] = useState<IncidentRule[]>([])
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [equipmentError, setEquipmentError] = useState<string | null>(null)
  const [measurementError, setMeasurementError] = useState<string | null>(null)
  const [incidentError, setIncidentError] = useState<string | null>(null)
  const [isEquipmentLoading, setIsEquipmentLoading] = useState(true)
  const [isDetailLoading, setIsDetailLoading] = useState(false)
  const [overviewRefreshSequence, setOverviewRefreshSequence] = useState(0)
  const [detailRefreshSequence, setDetailRefreshSequence] = useState(0)
  const [clockNow, setClockNow] = useState(Date.now())
  const [chartMetricKey, setChartMetricKey] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [pageNumber, setPageNumber] = useState(1)
  const [streamState, setStreamState] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting')
  const selectedMachineIdRef = useRef(selectedMachineId)
  selectedMachineIdRef.current = selectedMachineId

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false

    async function loadOverview() {
      setIsEquipmentLoading(true)
      try {
        const result = await fetchJson('/api/v1/equipment/overview', controller.signal)
        if (!Array.isArray(result)) throw new Error('The equipment overview response was not a list.')
        if (!cancelled) {
          setEquipment((current) => {
            const currentById = new Map(current.map((item) => [item.machineId, item]))
            return (result as EquipmentOverview[]).map((item) => {
              const previous = currentById.get(item.machineId)
              if (!previous || !isMoreRecentReading(previous.latestReading, item.latestReading)) return item
              return {
                ...item,
                latestReading: previous.latestReading,
                activeIncidentCount: previous.activeIncidentCount,
              }
            })
          })
          setEquipmentError(null)
        }
      } catch (requestError) {
        if (!cancelled && !(requestError instanceof DOMException && requestError.name === 'AbortError')) {
          setEquipmentError(requestError instanceof Error ? requestError.message : 'Could not load equipment.')
        }
      } finally {
        if (!cancelled) setIsEquipmentLoading(false)
      }
    }

    void loadOverview()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [overviewRefreshSequence])

  useEffect(() => {
    const source = new EventSource('/api/v1/measurements/stream')
    const onOpen = () => setStreamState('connected')
    const onError = () => setStreamState('reconnecting')
    const onMeasurement = (rawEvent: Event) => {
      try {
        const event = JSON.parse((rawEvent as MessageEvent<string>).data) as LiveMeasurementEvent
        if (!event?.measurement?.machineId || !event.measurement.id) return
        const machineId = event.measurement.machineId

        setEquipment((current) => current.map((item) => item.machineId === machineId
          ? {
            ...item,
            latestReading: isMoreRecentReading(event.measurement, item.latestReading)
              ? event.measurement : item.latestReading,
            activeIncidentCount: event.activeIncidentCount,
          }
          : item))

        if (selectedMachineIdRef.current === machineId) {
          setReadings((current) => mergeReading(current, event.measurement))
          setMeasurementError(null)
          void fetchJson(`/api/v1/equipment/${encodeURIComponent(machineId)}/incidents?limit=10`)
            .then((result) => {
              if (Array.isArray(result) && selectedMachineIdRef.current === machineId) {
                setIncidents(result as Incident[])
                setIncidentError(null)
              }
            })
            .catch((requestError: unknown) => {
              if (selectedMachineIdRef.current === machineId) {
                setIncidentError(requestError instanceof Error ? requestError.message : 'Could not refresh incidents.')
              }
            })
        }
      } catch {
        setMeasurementError('A live measurement update could not be read.')
      }
    }

    source.onopen = onOpen
    source.onerror = onError
    source.addEventListener('measurement', onMeasurement)
    const clockTimer = window.setInterval(() => setClockNow(Date.now()), 5_000)

    return () => {
      source.removeEventListener('measurement', onMeasurement)
      source.close()
      window.clearInterval(clockTimer)
    }
  }, [])

  useEffect(() => {
    if (!selectedMachineId) return undefined

    const controller = new AbortController()
    let cancelled = false
    const machinePath = `/api/v1/equipment/${encodeURIComponent(selectedMachineId)}`

    async function loadDetail() {
      setIsDetailLoading(true)
      setReadings([])
      setIncidentRules([])
      setIncidents([])
      setIncidentError(null)
      setMeasurementError(null)

      try {
        const [measurementResult, rulesResult, incidentsResult] = await Promise.all([
          fetchJson(`${machinePath}/measurements?limit=${MEASUREMENT_LIMIT}`, controller.signal),
          fetchJson(`${machinePath}/incident-rules`, controller.signal),
          fetchJson(`${machinePath}/incidents?limit=10`, controller.signal),
        ])
        if (!Array.isArray(measurementResult) || !Array.isArray(rulesResult) || !Array.isArray(incidentsResult)) {
          throw new Error('A machine detail response was not a list.')
        }
        if (!cancelled) {
          setReadings((current) => current.reduce(
            (merged, reading) => mergeReading(merged, reading),
            measurementResult as MeasurementBatch[],
          ))
          setIncidentRules(rulesResult as IncidentRule[])
          setIncidents(incidentsResult as Incident[])
        }
      } catch (requestError) {
        if (!cancelled && !(requestError instanceof DOMException && requestError.name === 'AbortError')) {
          setMeasurementError(requestError instanceof Error ? requestError.message : 'Could not load machine details.')
        }
      } finally {
        if (!cancelled) setIsDetailLoading(false)
      }
    }

    void loadDetail()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [selectedMachineId, detailRefreshSequence])

  const selectedEquipment = equipment.find((item) => item.machineId === selectedMachineId)
  const latestReading = readings[0] ?? selectedEquipment?.latestReading ?? null
  const metricKeys = [...new Set(readings.flatMap((reading) => Object.keys(reading.measurements)))]
  const numericMetricKeys = [...new Set(readings.flatMap((reading) => Object.entries(reading.measurements)
    .filter(([, metric]) => typeof metric.value === 'number')
    .map(([key]) => key)))]
  const selectedChartMetric = numericMetricKeys.includes(chartMetricKey)
    ? chartMetricKey
    : numericMetricKeys[0] ?? ''
  const activeIncidentCount = selectedEquipment?.activeIncidentCount ?? 0
  const liveCount = equipment.filter((item) => statusFor(item.latestReading, clockNow).className === 'live').length
  const totalActiveIncidents = equipment.reduce((total, item) => total + item.activeIncidentCount, 0)
  const equipmentTypes = useMemo(() => [...new Set(equipment.map((item) => item.equipmentType))].sort(), [equipment])
  const filteredEquipment = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('en-US')
    return equipment.filter((item) => {
      const searchable = `${item.machineId} ${item.displayName} ${item.equipmentType}`.toLocaleLowerCase('en-US')
      const status = statusFor(item.latestReading, clockNow).className
      return (!normalizedSearch || searchable.includes(normalizedSearch))
        && (typeFilter === 'all' || item.equipmentType === typeFilter)
        && (statusFilter === 'all'
          || (statusFilter === 'incidents' && item.activeIncidentCount > 0)
          || (statusFilter === 'stale' && status !== 'live'))
    })
  }, [clockNow, equipment, search, statusFilter, typeFilter])
  const pageCount = Math.max(1, Math.ceil(filteredEquipment.length / EQUIPMENT_PAGE_SIZE))
  const visiblePageNumber = Math.min(pageNumber, pageCount)
  const visibleEquipment = filteredEquipment.slice(
    (visiblePageNumber - 1) * EQUIPMENT_PAGE_SIZE,
    visiblePageNumber * EQUIPMENT_PAGE_SIZE,
  )

  const visibleError = equipmentError ?? measurementError

  function openEquipment(machineId: string) {
    setChartMetricKey('')
    setSelectedMachineId(machineId)
  }

  function refreshCurrentView() {
    if (selectedMachineId) setDetailRefreshSequence((sequence) => sequence + 1)
    else setOverviewRefreshSequence((sequence) => sequence + 1)
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="#overview" onClick={(event) => { event.preventDefault(); setSelectedMachineId('') }} aria-label="WerkMonitor overview">
          <span className="brand-mark" aria-hidden="true">W</span>
          <span>WerkMonitor</span>
        </a>
        <span className="header-divider" />
        <span className="header-section">Hospital equipment monitoring</span>
        <span className="environment-label"><span className="environment-dot" /> DEMO MODE</span>
      </header>

      <main className="main-content monitoring-content">
        <div className="breadcrumb">
          <button type="button" onClick={() => setSelectedMachineId('')}>All equipment</button>
          {selectedEquipment && <><span>/</span><span>{selectedEquipment.displayName}</span></>}
        </div>

        {visibleError && (
          <div className="alert alert-error" role="status">
            <strong>Monitoring service unavailable.</strong> {visibleError}
          </div>
        )}

        {!selectedEquipment ? (
          <>
            <section className="page-heading overview-heading">
              <div>
                <p className="page-kicker">MONITORING</p>
                <h1>All equipment</h1>
                <p className="page-description">Search and filter registered machines. Open any row for its live readings, trend, and incident history.</p>
              </div>
              <div className="overview-heading-actions">
                <span className={`stream-indicator stream-${streamState}`}>
                  <span className="status-dot" />
                  {streamState === 'connected' ? 'Live updates connected' : streamState === 'connecting' ? 'Connecting live updates' : 'Reconnecting live updates'}
                </span>
                <button className="button button-primary" disabled={isEquipmentLoading} onClick={refreshCurrentView} type="button">
                  <span className="refresh-symbol" aria-hidden="true">↻</span> Refresh
                </button>
              </div>
            </section>

            <section className="overview-stat-grid" aria-label="Equipment summary">
              <article className="overview-stat panel"><span>Registered equipment</span><strong>{equipment.length}</strong></article>
              <article className="overview-stat panel"><span>Receiving data</span><strong>{liveCount}</strong></article>
              <article className="overview-stat panel"><span>Active incidents</span><strong className={totalActiveIncidents ? 'stat-warning' : ''}>{totalActiveIncidents}</strong></article>
              <article className="overview-stat panel"><span>No recent data</span><strong>{equipment.length - liveCount}</strong></article>
            </section>

            <section className="panel equipment-overview-panel" aria-labelledby="equipment-overview-title">
              <div className="panel-heading overview-panel-heading">
                <div>
                  <h2 id="equipment-overview-title">Equipment list</h2>
                  <p>{filteredEquipment.length} of {equipment.length} machines</p>
                </div>
                <span className="overview-live-note"><span className={`status-dot stream-dot-${streamState}`} /> Updates arrive automatically</span>
              </div>

              <div className="equipment-filters">
                <label className="search-control">
                  <span>Search</span>
                  <input value={search} onChange={(event) => { setSearch(event.target.value); setPageNumber(1) }} placeholder="Name or machine ID" />
                </label>
                <label className="filter-control">
                  <span>Equipment type</span>
                  <select value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPageNumber(1) }}>
                    <option value="all">All types</option>
                    {equipmentTypes.map((type) => <option key={type} value={type}>{formatLabel(type)}</option>)}
                  </select>
                </label>
                <label className="filter-control">
                  <span>Status</span>
                  <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPageNumber(1) }}>
                    <option value="all">All status</option>
                    <option value="incidents">Active incidents</option>
                    <option value="stale">No recent data</option>
                  </select>
                </label>
              </div>

              <div className="table-scroll">
                <table className="history-table equipment-overview-table">
                  <thead><tr>
                    <th scope="col">Equipment</th><th scope="col">Type</th><th scope="col">Latest readings</th>
                    <th scope="col">Connection</th><th scope="col">Incidents</th><th scope="col"><span className="visually-hidden">Open</span></th>
                  </tr></thead>
                  <tbody>
                    {visibleEquipment.map((item) => {
                      const status = statusFor(item.latestReading, clockNow)
                      const topMetrics = Object.entries(item.latestReading?.measurements ?? {}).slice(0, 2)
                      return (
                        <tr key={item.machineId}>
                          <td data-label="Equipment">
                            <button className="equipment-link" onClick={() => openEquipment(item.machineId)} type="button">
                              <strong>{item.displayName}</strong><span>{item.machineId}</span>
                            </button>
                          </td>
                          <td data-label="Type">{formatLabel(item.equipmentType)}</td>
                          <td className="overview-measurements" data-label="Latest readings">
                            {topMetrics.length ? topMetrics.map(([key, metric]) => (
                              <span key={key}><strong>{formatLabel(key)}:</strong> {formatMetric(metric)}</span>
                            )) : <span className="muted-value">No readings received</span>}
                          </td>
                          <td data-label="Connection"><span className={`status-badge status-${status.className}`}><span className="status-dot" />{status.label}</span></td>
                          <td data-label="Incidents">
                            {item.activeIncidentCount > 0
                              ? <span className="incident-count incident-count-active">{item.activeIncidentCount} active</span>
                              : <span className="incident-count">None</span>}
                          </td>
                          <td className="overview-open-cell"><button className="button button-secondary" onClick={() => openEquipment(item.machineId)} type="button">View</button></td>
                        </tr>
                      )
                    })}
                    {!isEquipmentLoading && filteredEquipment.length === 0 && (
                      <tr><td className="empty-table" colSpan={6}>{equipment.length ? 'No machines match these filters.' : 'No equipment is registered yet.'}</td></tr>
                    )}
                    {isEquipmentLoading && <tr><td className="empty-table" colSpan={6}>Loading equipment overview…</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="overview-pagination">
                <span>{filteredEquipment.length === 0 ? 'No equipment to show' : `Showing ${(visiblePageNumber - 1) * EQUIPMENT_PAGE_SIZE + 1}–${Math.min(visiblePageNumber * EQUIPMENT_PAGE_SIZE, filteredEquipment.length)} of ${filteredEquipment.length}`}</span>
                <div>
                  <button className="button button-secondary" disabled={visiblePageNumber <= 1} onClick={() => setPageNumber((page) => Math.max(1, page - 1))} type="button">Previous</button>
                  <span>Page {visiblePageNumber} of {pageCount}</span>
                  <button className="button button-secondary" disabled={visiblePageNumber >= pageCount} onClick={() => setPageNumber((page) => Math.min(pageCount, page + 1))} type="button">Next</button>
                </div>
              </div>
            </section>
            <p className="demo-note">All readings and thresholds in this demo are synthetic. They are not approved hospital alarm limits and do not trigger phone notifications.</p>
          </>
        ) : (
          <>
            <section className="page-heading detail-heading">
              <div>
                <p className="page-kicker">EQUIPMENT DETAIL</p>
                <h1>{selectedEquipment.displayName}</h1>
                <p className="page-description">{formatLabel(selectedEquipment.equipmentType)} · {selectedEquipment.machineId}</p>
              </div>
              <div className="detail-heading-actions">
                <button className="button button-secondary" onClick={() => setSelectedMachineId('')} type="button">← All equipment</button>
                <button className="button button-primary" disabled={isDetailLoading} onClick={refreshCurrentView} type="button">
                  <span className="refresh-symbol" aria-hidden="true">↻</span> Refresh
                </button>
              </div>
            </section>

            <section className="equipment-status panel" aria-label="Equipment connection status">
              <div className="equipment-status-icon" aria-hidden="true">▣</div>
              <div className="equipment-status-copy">
                <strong>{selectedEquipment.displayName}</strong>
                <span>{selectedEquipment.machineId} · {formatLabel(selectedEquipment.equipmentType)}</span>
              </div>
              {(() => { const status = statusFor(latestReading, clockNow); return (
                <span className={`status-badge status-${status.className}`}><span className="status-dot" />{status.label}</span>
              ) })()}
              <div className="status-time"><span>Latest received</span><strong>{formatTimestamp(latestReading?.receivedAt)}</strong></div>
            </section>

            <section className="panel incidents-panel" aria-labelledby="incidents-title">
              <div className="panel-heading incidents-heading">
                <div><h2 id="incidents-title">Incident monitor</h2><p>New readings are checked against this equipment’s configured rules.</p></div>
                <span className={activeIncidentCount > 0 ? 'incident-count incident-count-active' : 'incident-count'}>{activeIncidentCount} active</span>
              </div>
              <div className="incidents-content">
                <div className="incident-rules">
                  <strong>Demo rules</strong>
                  {incidentRules.map((rule) => <span className="incident-rule-chip" key={rule.id}>
                    {formatLabel(rule.metricKey)} {rule.operator === 'GREATER_THAN' ? '>' : '<'} {formatMetricValue(rule.thresholdValue)}{rule.unit ? ` ${rule.unit}` : ''}
                  </span>)}
                  {incidentRules.length === 0 && !isDetailLoading && <span className="incident-rule-empty">No enabled rules</span>}
                </div>
                {incidentError ? <p className="incident-message incident-message-error" role="status">Incident status is unavailable. {incidentError}</p>
                  : isDetailLoading ? <p className="incident-message">Loading incident status…</p>
                    : incidents.length > 0 ? <div className="incident-list">{incidents.map((incident) => (
                      <article className="incident-row" key={incident.id}>
                        <span className={`incident-severity incident-severity-${incident.severity.toLowerCase()}`}>{formatLabel(incident.severity)}</span>
                        <div className="incident-copy"><strong>{incident.ruleName}</strong><span>
                          {formatLabel(incident.metricKey)} crossed the configured limit at {formatMetricValue(incident.triggerValue)}{incident.unit ? ` ${incident.unit}` : ''}
                          {' · latest '}{formatMetricValue(incident.latestValue)}{incident.unit ? ` ${incident.unit}` : ''}
                        </span></div>
                        <span className={`incident-state incident-state-${incident.status.toLowerCase()}`}>{incident.status === 'ACTIVE' ? 'Active' : 'Resolved'}</span>
                        <div className="incident-time"><span>{incident.status === 'ACTIVE' ? 'Started' : 'Resolved'}</span>
                          <time dateTime={incident.resolvedAt ?? incident.openedAt}>{formatTimestamp(incident.resolvedAt ?? incident.openedAt)}</time></div>
                      </article>
                    ))}</div> : <p className="incident-message">No incidents recorded. A rule opens an incident when a reading crosses its limit and resolves it when a later reading returns in range.</p>}
                <p className="incident-demo-note">Demo thresholds only. They are not approved hospital alarm limits and do not send notifications.</p>
              </div>
            </section>

            <section className="section-block" aria-labelledby="metrics-title">
              <div className="section-heading"><div><h2 id="metrics-title">Current measurements</h2><p>Values reported by this equipment</p></div>
                <span className="subtle-label">Live updates · {streamState === 'connected' ? 'connected' : 'reconnecting'}</span></div>
              <div className="metric-grid">
                {latestReading ? Object.entries(latestReading.measurements).map(([key, metric]) => (
                  <article className="metric-panel panel" key={key}>
                    <div className="metric-panel-heading"><span className="metric-swatch" /><h3>{formatLabel(key)}</h3></div>
                    <div className="metric-reading"><strong>{formatMetric(metric).replace(metric.unit ? ` ${metric.unit}` : '', '')}</strong>{metric.unit && <span>{metric.unit}</span>}</div>
                    <p>Latest reported value</p>
                  </article>
                )) : <div className="panel empty-measurements">{isDetailLoading ? 'Loading latest readings…' : 'Waiting for the first measurement from this equipment.'}</div>}
              </div>
            </section>

            <Suspense fallback={<div className="panel trend-loading">Loading chart…</div>}>
              <MeasurementTrendChart readings={readings} metricKeys={numericMetricKeys} selectedMetricKey={selectedChartMetric} onMetricChange={setChartMetricKey} />
            </Suspense>

            <section className="panel history-panel" aria-labelledby="history-title">
              <div className="panel-heading history-heading"><div><h2 id="history-title">Recent readings</h2><p>The latest {MEASUREMENT_LIMIT} measurement batches for this machine.</p></div>
                <span className="history-count">{readings.length} shown</span></div>
              <div className="table-scroll"><table className="history-table"><thead><tr>
                <th scope="col">Measured</th>{metricKeys.map((key) => <th scope="col" key={key}>{formatLabel(key)}</th>)}<th className="sequence-column" scope="col">Sequence</th>
              </tr></thead><tbody>
                {readings.map((reading) => <tr key={reading.id}><td><time dateTime={reading.measuredAt}>{formatTimestamp(reading.measuredAt)}</time></td>
                  {metricKeys.map((key) => <td key={key}>{formatMetric(reading.measurements[key])}</td>)}
                  <td className="sequence-column sequence-cell">{reading.sequenceNumber}</td></tr>)}
                {readings.length === 0 && <tr><td className="empty-table" colSpan={metricKeys.length + 2}>{measurementError ? 'Readings could not be loaded.' : 'No readings have been received yet.'}</td></tr>}
              </tbody></table></div>
              <div className="history-footer"><span>Newest readings appear first</span><span>{latestReading ? `Latest update ${formatTimestamp(latestReading.receivedAt)}` : 'Waiting for first reading'}</span></div>
            </section>
            <p className="demo-note">Simulator readings and demo thresholds are for development only. Notifications are not configured.</p>
          </>
        )}
      </main>
    </div>
  )
}

export default App
