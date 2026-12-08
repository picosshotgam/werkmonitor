import { useEffect, useRef, useState } from 'react'
import type { Alert } from '../types/monitoring'

/** Allows for a small difference between the server's and the browser's clock. */
const CLOCK_SKEW_MS = 5_000

/**
 * Calls `onNew` once for each alarm that opens while the page is open. Alarms that were already
 * open when the page loaded are skipped, so a page refresh does not repeat old alarms.
 */
export function useNewAlarms(openAlerts: Alert[], onNew: (alert: Alert) => void) {
  const seenRef = useRef(new Set<string>())
  const onNewRef = useRef(onNew)
  const [loadedAt] = useState(() => Date.now())

  useEffect(() => {
    onNewRef.current = onNew
  })

  useEffect(() => {
    for (const alert of openAlerts) {
      if (alert.status !== 'ACTIVE' || seenRef.current.has(alert.id)) continue
      seenRef.current.add(alert.id)
      if (Date.parse(alert.openedAt) >= loadedAt - CLOCK_SKEW_MS) onNewRef.current(alert)
    }
  }, [loadedAt, openAlerts])
}
