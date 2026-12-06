import type { Alert } from '../types/monitoring'
import { formatValueWithUnit } from './formatters'
import { DEVIATES_FROM, referenceLabel } from './metrics'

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
  if (alert.operator === DEVIATES_FROM) return 'limit ±'
  return alert.operator === 'GREATER_THAN' ? 'limit' : 'minimum'
}

/**
 * An incident value as text. Deviation alarms store the difference from the reference, so
 * −0.8 reads "−0.8 °C from setpoint".
 */
export function alertValueText(alert: Pick<Alert, 'operator' | 'unit' | 'referenceMetricKey'>, value: number) {
  if (alert.operator !== DEVIATES_FROM) return formatValueWithUnit(value, alert.unit)
  return `${value > 0 ? '+' : ''}${formatValueWithUnit(value, alert.unit)} from ${referenceLabel(alert.referenceMetricKey)}`
}
