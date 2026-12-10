import type { Alert } from '../types/monitoring'
import { formatLabel, formatValueWithUnit } from './formatters'
import { DEVIATES_FROM, EQUALS, NO_DATA, NOT_EQUALS, formatStateValue, isStateOperator, referenceLabel } from './metrics'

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

export function limitLabel(alert: Pick<Alert, 'operator' | 'referenceMetricKey'>) {
  if (alert.operator === DEVIATES_FROM) return 'limit ±'
  if (alert.referenceMetricKey) return 'limit'
  return alert.operator === 'GREATER_THAN' || alert.operator === NO_DATA ? 'limit' : 'minimum'
}

/**
 * An incident value as text. Deviation alarms store the difference from the reference, so
 * −0.8 reads "−0.8 °C from setpoint".
 */
export function alertValueText(
  alert: Pick<Alert, 'operator' | 'unit' | 'referenceMetricKey' | 'metricKey' | 'matchValue'>,
  value: number,
) {
  if (alert.operator === EQUALS) {
    const state = formatStateValue(alert.matchValue)
    return value >= 1 ? `${formatLabel(alert.metricKey)}: ${state}` : `${formatLabel(alert.metricKey)} back to normal`
  }
  if (alert.operator === NOT_EQUALS) {
    // The code itself (e.g. PROBE_FAULT) is in the audit trail and the machine status.
    return value >= 1 ? `${formatLabel(alert.metricKey)} reported` : `${formatLabel(alert.metricKey)} cleared`
  }
  if (alert.operator === NO_DATA) return `no reading for ${formatValueWithUnit(Math.round(value), alert.unit)}`
  if (!alert.referenceMetricKey) return formatValueWithUnit(value, alert.unit)
  return `${value > 0 ? '+' : ''}${formatValueWithUnit(value, alert.unit)} from ${referenceLabel(alert.referenceMetricKey)}`
}

/** A state alarm (power on battery, door open, device fault): no numeric limit or worst value to show. */
export function isStateAlert(alert: Pick<Alert, 'operator'>) {
  return isStateOperator(alert.operator)
}

/** "limit 5.5 °C", "minimum 2.5 °C", "limit ± 0.5 °C", or null for a state alarm. */
export function alertLimitText(alert: Pick<Alert, 'operator' | 'thresholdValue' | 'unit'>) {
  if (isStateAlert(alert)) return null
  return `${limitLabel(alert)} ${formatValueWithUnit(alert.thresholdValue, alert.unit)}`
}

/** Escalated: still active and nobody acknowledged it within the escalation delay. */
export function isEscalated(alert: Alert) {
  return alert.notificationLevel >= 2 && !alert.acknowledgedAt
}
