import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  Alert,
  EquipmentOverview,
  IncidentEvent,
  IncidentRule,
  LiveMeasurementEvent,
  MeasurementBatch,
  StreamState,
} from '../types/monitoring'
import { isMoreRecentReading, mergeReading } from '../utils/metrics'
import { actionError, postAction } from '../utils/api'

/** A 401 (session ended) also sends the user back to the login page, via actionError. */
function readError(response: Response) {
  return actionError(response, `WerkMonitor API returned HTTP ${response.status}.`)
}

/** Readings kept per machine for the chart, sparklines and CSV export (API maximum is 200). */
export const READING_LIMIT = 120
/** Open alerts loaded at once (API maximum is 50); badges show "50+" when the list is full. */
export const ALERT_LIMIT = 50
/** Rows per page: the Overview's Open alerts panel and the Alerts page's incident history. */
export const OPEN_ALERTS_PAGE_SIZE = 8
export const HISTORY_PAGE_SIZE = 20
const ALERT_REFRESH_INTERVAL_MS = 5_000
const STREAM_URL = '/api/v1/measurements/stream'
const FIRST_RETRY_DELAY_MS = 2_000
const MAX_RETRY_DELAY_MS = 30_000

/** One page of a longer list, and how many items there are in total. */
export type AlertPage = {
  items: Alert[]
  total: number
  page: number
}

const EMPTY_PAGE: AlertPage = { items: [], total: 0, page: 0 }

export type MachineDetail = {
  readings: MeasurementBatch[]
  rules: IncidentRule[]
}

type DetailCache = {
  sequence: number
  byMachine: Record<string, MachineDetail>
}

const NO_DETAILS: Record<string, MachineDetail> = {}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal })
  if (!response.ok) throw new Error(await readError(response))
  return response.json()
}

async function fetchList<T>(url: string, signal?: AbortSignal): Promise<T[]> {
  const result = await fetchJson(url, signal)
  if (!Array.isArray(result)) throw new Error('The WerkMonitor API returned an unexpected response.')
  return result as T[]
}

/** Loads one page of alerts; the API sends the total count in the X-Total-Count header. */
async function fetchAlertPage(status: string, page: number, pageSize: number, signal: AbortSignal): Promise<AlertPage> {
  const url = `/api/v1/incidents?status=${status}&limit=${pageSize}&offset=${page * pageSize}`
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal })
  if (!response.ok) throw new Error(await readError(response))
  const items: unknown = await response.json()
  if (!Array.isArray(items)) throw new Error('The WerkMonitor API returned an unexpected response.')
  const total = Number(response.headers.get('X-Total-Count') ?? items.length)
  return { items: items as Alert[], total: Number.isFinite(total) ? total : items.length, page }
}

/** The last page that has items, for a page number that is now past the end (e.g. after acknowledging). */
function lastPage(total: number, pageSize: number) {
  return Math.max(0, Math.ceil(total / pageSize) - 1)
}

/** Loads an incident's audit trail (opened, acknowledged, resolved), oldest first. */
export function fetchIncidentEvents(incidentId: string, signal?: AbortSignal) {
  return fetchList<IncidentEvent>(`/api/v1/incidents/${encodeURIComponent(incidentId)}/events`, signal)
}

/** Who acknowledges is taken from the login session by the backend. */
async function postAcknowledgement(incidentId: string, comment: string) {
  const response = await postAction(`/api/v1/incidents/${encodeURIComponent(incidentId)}/acknowledge`, { comment })
  if (response.status === 409) throw new Error('Someone else has already acknowledged this alert.')
  if (response.status === 400) throw new Error('Enter a comment (up to 500 characters).')
  if (!response.ok) throw new Error(await actionError(response, `WerkMonitor API returned HTTP ${response.status}.`))
}

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

/**
 * All monitoring data for the dashboard. Recent readings and rules are loaded for every machine
 * and kept live by the stream, so the overview tiles and machine switching are instant.
 */
export function useMonitoring(includeAlertHistory: boolean) {
  const [equipment, setEquipment] = useState<EquipmentOverview[]>([])
  const [loadedOverviewSequence, setLoadedOverviewSequence] = useState(-1)
  const [equipmentError, setEquipmentError] = useState<string | null>(null)
  const [selectedMachineId, setSelectedMachineId] = useState('')
  // Cached per machine. A resync bumps the sequence, which invalidates the whole cache.
  const [detailCache, setDetailCache] = useState<DetailCache>({ sequence: 0, byMachine: {} })
  const [detailError, setDetailError] = useState<string | null>(null)
  const [openAlerts, setOpenAlerts] = useState<Alert[]>([])
  const [openAlertsPage, setOpenAlertsPage] = useState<AlertPage>(EMPTY_PAGE)
  const [openAlertsPageNumber, setOpenAlertsPageNumber] = useState(0)
  const [alertHistory, setAlertHistory] = useState<AlertPage>(EMPTY_PAGE)
  const [historyPageNumber, setHistoryPageNumber] = useState(0)
  const [alertError, setAlertError] = useState<string | null>(null)
  const [streamState, setStreamState] = useState<StreamState>('connecting')
  const [resyncSequence, setResyncSequence] = useState(0)
  const [alertSequence, setAlertSequence] = useState(0)

  const details = detailCache.sequence === resyncSequence ? detailCache.byMachine : NO_DETAILS
  const isEquipmentLoading = loadedOverviewSequence !== resyncSequence
  const detailsRef = useRef(details)
  const incidentCountsRef = useRef(new Map<string, number>())
  const lastAlertRefreshRef = useRef(0)
  const hasOpenAlertsRef = useRef(false)

  useEffect(() => {
    detailsRef.current = details
  }, [details])

  useEffect(() => {
    hasOpenAlertsRef.current = openAlerts.length > 0
  }, [openAlerts])

  // Overview of all machines; reloaded on manual refresh and after the stream reconnects.
  useEffect(() => {
    const controller = new AbortController()
    const sequence = resyncSequence
    fetchList<EquipmentOverview>('/api/v1/equipment/overview', controller.signal)
      .then((items) => {
        setEquipment((current) => {
          const currentById = new Map(current.map((item) => [item.machineId, item]))
          return items.map((item) => {
            const previous = currentById.get(item.machineId)
            if (!previous || !isMoreRecentReading(previous.latestReading, item.latestReading)) return item
            return { ...item, latestReading: previous.latestReading, activeIncidentCount: previous.activeIncidentCount }
          })
        })
        incidentCountsRef.current = new Map(items.map((item) => [item.machineId, item.activeIncidentCount]))
        setSelectedMachineId((current) => current || items[0]?.machineId || '')
        setEquipmentError(null)
      })
      .catch((error: unknown) => {
        if (!isAbort(error)) setEquipmentError(errorMessage(error, 'Could not load equipment.'))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedOverviewSequence(sequence)
      })
    return () => controller.abort()
  }, [resyncSequence])

  // Readings and rules for every machine (the overview tiles show them all), loaded once and
  // then kept live by the stream.
  const missingMachineIds = equipment
    .map((item) => item.machineId)
    .filter((machineId) => !details[machineId])
    .join(',')
  useEffect(() => {
    if (!missingMachineIds) return undefined
    const controller = new AbortController()
    const sequence = resyncSequence
    const loadMachine = async (machineId: string) => {
      const machinePath = `/api/v1/equipment/${encodeURIComponent(machineId)}`
      const [readings, rules] = await Promise.all([
        fetchList<MeasurementBatch>(`${machinePath}/measurements?limit=${READING_LIMIT}`, controller.signal),
        fetchList<IncidentRule>(`${machinePath}/incident-rules`, controller.signal),
      ])
      return [machineId, { readings, rules }] as const
    }
    // One state update for all machines, so a finished machine never cancels the others.
    Promise.all(missingMachineIds.split(',').map(loadMachine))
      .then((loaded) => {
        setDetailCache((current) => {
          const byMachine = current.sequence === sequence ? current.byMachine : {}
          return { sequence, byMachine: { ...byMachine, ...Object.fromEntries(loaded) } }
        })
        setDetailError(null)
      })
      .catch((error: unknown) => {
        if (!isAbort(error)) setDetailError(errorMessage(error, 'Could not load machine details.'))
      })
    return () => controller.abort()
  }, [missingMachineIds, resyncSequence])

  // Open alerts across all machines: still active, or back to normal but not acknowledged yet.
  // The first ALERT_LIMIT feed the tiles, badges and pop-ups; the Open alerts panel and the
  // incident history (only while the Alerts view is open) are loaded a page at a time.
  useEffect(() => {
    const controller = new AbortController()
    lastAlertRefreshRef.current = Date.now()
    const requests: Promise<unknown>[] = [
      fetchList<Alert>(`/api/v1/incidents?status=OPEN&limit=${ALERT_LIMIT}`, controller.signal)
        .then(setOpenAlerts),
      fetchAlertPage('OPEN', openAlertsPageNumber, OPEN_ALERTS_PAGE_SIZE, controller.signal).then((page) => {
        if (page.items.length === 0 && page.page > 0) setOpenAlertsPageNumber(lastPage(page.total, OPEN_ALERTS_PAGE_SIZE))
        else setOpenAlertsPage(page)
      }),
    ]
    if (includeAlertHistory) {
      requests.push(
        fetchAlertPage('ALL', historyPageNumber, HISTORY_PAGE_SIZE, controller.signal).then((page) => {
          if (page.items.length === 0 && page.page > 0) setHistoryPageNumber(lastPage(page.total, HISTORY_PAGE_SIZE))
          else setAlertHistory(page)
        }),
      )
    }
    Promise.all(requests)
      .then(() => setAlertError(null))
      .catch((error: unknown) => {
        if (!isAbort(error)) setAlertError(errorMessage(error, 'Could not load alerts.'))
      })
    return () => controller.abort()
  }, [alertSequence, resyncSequence, includeAlertHistory, openAlertsPageNumber, historyPageNumber])

  const handleMeasurement = useCallback((event: LiveMeasurementEvent) => {
    const { measurement, activeIncidentCount } = event
    const machineId = measurement.machineId

    setEquipment((current) => current.map((item) => item.machineId === machineId
      ? {
        ...item,
        latestReading: isMoreRecentReading(measurement, item.latestReading) ? measurement : item.latestReading,
        activeIncidentCount,
      }
      : item))

    if (detailsRef.current[machineId]) {
      setDetailCache((current) => {
        const detail = current.byMachine[machineId]
        if (!detail) return current
        const readings = mergeReading(detail.readings, measurement, READING_LIMIT)
        return { ...current, byMachine: { ...current.byMachine, [machineId]: { ...detail, readings } } }
      })
    }

    // Refresh alerts when a machine's incident count changes, and periodically while any are open,
    // so latest values stay current and acknowledgements made on another screen show up.
    const previousCount = incidentCountsRef.current.get(machineId)
    incidentCountsRef.current.set(machineId, activeIncidentCount)
    const anyActive = [...incidentCountsRef.current.values()].some((count) => count > 0)
    const dueForRefresh = Date.now() - lastAlertRefreshRef.current >= ALERT_REFRESH_INTERVAL_MS
    if (previousCount !== activeIncidentCount || ((anyActive || hasOpenAlertsRef.current) && dueForRefresh)) {
      lastAlertRefreshRef.current = Date.now()
      setAlertSequence((sequence) => sequence + 1)
    }
  }, [])

  // Live stream. Browsers stop retrying when the server answers with an error status (for
  // example HTTP 502 from the Vite proxy while the backend is down), so reconnect manually,
  // and reload the snapshot after any interruption so missed readings are filled in.
  useEffect(() => {
    let source: EventSource | null = null
    let retryTimer: number | undefined
    let retryDelay = FIRST_RETRY_DELAY_MS
    let interrupted = false
    let disposed = false

    const onMeasurement = (rawEvent: Event) => {
      try {
        const event = JSON.parse((rawEvent as MessageEvent<string>).data) as LiveMeasurementEvent
        if (event?.measurement?.machineId && event.measurement.id) handleMeasurement(event)
      } catch {
        // Ignore a malformed event; the next reading or a resync will correct the screen.
      }
    }

    // A machine's alerts changed without a reading, e.g. a no-data alarm opened.
    const onAlertsChanged = () => setAlertSequence((sequence) => sequence + 1)

    const connect = () => {
      if (disposed) return
      source = new EventSource(STREAM_URL)
      source.addEventListener('measurement', onMeasurement)
      source.addEventListener('alerts', onAlertsChanged)
      source.onopen = () => {
        setStreamState('connected')
        retryDelay = FIRST_RETRY_DELAY_MS
        if (interrupted) {
          interrupted = false
          setResyncSequence((sequence) => sequence + 1)
        }
      }
      source.onerror = () => {
        interrupted = true
        setStreamState('reconnecting')
        if (source?.readyState === EventSource.CLOSED) {
          source.removeEventListener('measurement', onMeasurement)
          source.removeEventListener('alerts', onAlertsChanged)
          source.close()
          retryTimer = window.setTimeout(connect, retryDelay)
          retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS)
        }
      }
    }

    connect()
    return () => {
      disposed = true
      window.clearTimeout(retryTimer)
      source?.removeEventListener('measurement', onMeasurement)
      source?.removeEventListener('alerts', onAlertsChanged)
      source?.close()
    }
  }, [handleMeasurement])

  const refresh = useCallback(() => setResyncSequence((sequence) => sequence + 1), [])

  const acknowledgeAlert = useCallback(async (incidentId: string, comment: string) => {
    try {
      await postAcknowledgement(incidentId, comment)
    } finally {
      // Reload either way: a conflict means the list on screen is out of date.
      setAlertSequence((sequence) => sequence + 1)
    }
  }, [])

  return {
    equipment,
    isEquipmentLoading,
    selectedMachineId,
    selectMachine: setSelectedMachineId,
    details,
    selectedDetail: selectedMachineId ? details[selectedMachineId] : undefined,
    openAlerts,
    openAlertsPage,
    setOpenAlertsPageNumber,
    alertHistory,
    setHistoryPageNumber,
    streamState,
    error: equipmentError ?? detailError,
    alertError,
    refresh,
    acknowledgeAlert,
    /** Counts up whenever alerts or maintenance changed on the server. */
    changeSequence: alertSequence,
  }
}
