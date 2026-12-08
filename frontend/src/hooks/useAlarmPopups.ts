import { useCallback, useState } from 'react'
import type { Alert } from '../types/monitoring'
import { useNewAlarms } from './useNewAlarms'

/**
 * Pop-ups for alarms that open while the dashboard is open, newest first. A pop-up goes away when
 * it is closed, when the alarm is acknowledged, or when the alarm is closed.
 */
export function useAlarmPopups(openAlerts: Alert[]) {
  const [ids, setIds] = useState<string[]>([])

  useNewAlarms(openAlerts, (alert) => setIds((current) => [alert.id, ...current.filter((id) => id !== alert.id)]))

  const popups = ids
    .map((id) => openAlerts.find((alert) => alert.id === id))
    .filter((alert): alert is Alert => alert !== undefined && !alert.acknowledgedAt)

  const dismiss = useCallback((id: string) => setIds((current) => current.filter((item) => item !== id)), [])
  const dismissAll = useCallback(() => setIds([]), [])

  return { popups, dismiss, dismissAll }
}
