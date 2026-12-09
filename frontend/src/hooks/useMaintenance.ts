import { useCallback, useEffect, useState } from 'react'
import { actionError, postAction } from '../utils/api'

export type MaintenanceWindow = {
  id: string
  machineId: string
  reason: string
  startedBy: string
  startedAt: string
  endsAt: string
}

type MaintenanceStatus = { running: MaintenanceWindow[]; maxMinutes: number }

/**
 * Running maintenance windows of all machines. Reloaded whenever the backend reports that alerts
 * or maintenance changed (changeSequence), and when a window's planned end passes.
 */
export function useMaintenance(changeSequence: number, now: number) {
  const [status, setStatus] = useState<MaintenanceStatus>({ running: [], maxMinutes: 0 })
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/v1/maintenance', { headers: { Accept: 'application/json' }, signal: controller.signal })
      .then((response) => (response.ok ? response.json() as Promise<MaintenanceStatus> : null))
      .then((loaded) => { if (loaded) setStatus(loaded) })
      .catch(() => { /* keep the last known state; the live connection banner shows outages */ })
    return () => controller.abort()
  }, [changeSequence, reload])

  // Hide a window as soon as its planned end has passed, even before the backend reports it.
  const byMachine = Object.fromEntries(
    status.running.filter((window) => Date.parse(window.endsAt) > now).map((window) => [window.machineId, window]),
  ) as Record<string, MaintenanceWindow>

  const start = useCallback(async (machineId: string, minutes: number, reason: string) => {
    const response = await postAction(`/api/v1/equipment/${encodeURIComponent(machineId)}/maintenance`, { minutes, reason })
    if (!response.ok) throw new Error(await actionError(response, 'Maintenance mode could not be started.'))
    setReload((value) => value + 1)
  }, [])

  const end = useCallback(async (machineId: string) => {
    const response = await postAction(`/api/v1/equipment/${encodeURIComponent(machineId)}/maintenance/end`)
    if (!response.ok) throw new Error(await actionError(response, 'Maintenance mode could not be ended.'))
    setReload((value) => value + 1)
  }, [])

  return { byMachine, maxMinutes: status.maxMinutes, start, end }
}
