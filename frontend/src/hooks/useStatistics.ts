import { useCallback, useEffect, useState } from 'react'
import type { EquipmentStatistics } from '../types/monitoring'
import { actionError, postAction } from '../utils/api'

const REFRESH_INTERVAL_MS = 10_000

function statisticsUrl(machineId: string, metricKey: string, suffix = '') {
  return `/api/v1/equipment/${encodeURIComponent(machineId)}/statistics${suffix}?metric=${encodeURIComponent(metricKey)}`
}

async function readStatistics(response: Response): Promise<EquipmentStatistics> {
  if (response.status === 400) throw new Error('The comment can be up to 500 characters.')
  if (!response.ok) throw new Error(await actionError(response, `WerkMonitor API returned HTTP ${response.status}.`))
  return response.json() as Promise<EquipmentStatistics>
}

type Loaded = { key: string; statistics: EquipmentStatistics | null; error: string | null }

/**
 * Door and temperature counters of one machine, refreshed every few seconds. `reset` starts a new
 * counting period; it is recorded with the logged-in person and the comment and cannot be undone.
 */
export function useStatistics(machineId: string, metricKey: string | null) {
  const key = metricKey ? `${machineId}|${metricKey}` : ''
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!metricKey) return
    let controller: AbortController | null = null
    const load = () => {
      controller?.abort()
      controller = new AbortController()
      fetch(statisticsUrl(machineId, metricKey), { headers: { Accept: 'application/json' }, signal: controller.signal })
        .then(readStatistics)
        .then((statistics) => setLoaded({ key, statistics, error: null }))
        .catch((reason: unknown) => {
          if (reason instanceof DOMException && reason.name === 'AbortError') return
          // Keep the last counters on screen if a refresh fails.
          setLoaded((previous) => ({
            key,
            statistics: previous?.key === key ? previous.statistics : null,
            error: reason instanceof Error ? reason.message : 'Counters are unavailable.',
          }))
        })
    }
    load()
    const timer = window.setInterval(load, REFRESH_INTERVAL_MS)
    return () => {
      window.clearInterval(timer)
      controller?.abort()
    }
  }, [key, machineId, metricKey, version])

  const reset = useCallback(async (comment: string) => {
    if (!metricKey) return
    const response = await postAction(statisticsUrl(machineId, metricKey, '/reset'), { comment })
    const statistics = await readStatistics(response)
    setLoaded({ key, statistics, error: null })
    setVersion((value) => value + 1)
  }, [key, machineId, metricKey])

  const current = loaded?.key === key ? loaded : null
  return {
    statistics: current?.statistics ?? null,
    error: current?.error ?? null,
    isLoading: Boolean(metricKey) && !current,
    reset,
  }
}
