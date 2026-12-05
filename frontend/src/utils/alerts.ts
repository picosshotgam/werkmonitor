import type { Alert } from '../types/monitoring'

/**
 * Alarm states after ISA-18.2: an incident needs attention until it is both back to normal and
 * acknowledged by a person.
 */
export type AlertState = 'unacknowledged' | 'acknowledged' | 'returned' | 'closed'

export function alertState(alert: Alert): AlertState {
  if (alert.status === 'ACTIVE') return alert.acknowledgedAt ? 'acknowledged' : 'unacknowledged'
  return alert.acknowledgedAt ? 'closed' : 'returned'
}

export const ALERT_STATE_LABELS: Record<AlertState, string> = {
  unacknowledged: 'Active · not acknowledged',
  acknowledged: 'Active · acknowledged',
  returned: 'Back to normal · not acknowledged',
  closed: 'Closed',
}

export const ALERT_STATE_TONES: Record<AlertState, 'warning' | 'neutral' | 'good'> = {
  unacknowledged: 'warning',
  acknowledged: 'warning',
  returned: 'warning',
  closed: 'neutral',
}

export function needsAcknowledgement(alert: Alert) {
  return !alert.acknowledgedAt
}

export function limitLabel(alert: Pick<Alert, 'operator'>) {
  return alert.operator === 'GREATER_THAN' ? 'limit' : 'minimum'
}
