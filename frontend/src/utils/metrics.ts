import type { EquipmentOverview, IncidentRule, MeasurementBatch, Metric } from '../types/monitoring'

export const FRESH_READING_WINDOW_MS = 30_000

/** The main temperature each equipment type is judged by. */
const PRIMARY_TEMPERATURE_KEYS = ['internalTemperature', 'chamberTemperature', 'airTemperature']

/**
 * A fixed display order. PostgreSQL's JSONB type reorders object keys, so readings loaded
 * from the API and readings arriving live can list the same metrics in different orders.
 * Sorting by this list keeps cards, columns and tables stable.
 */
const METRIC_ORDER = [
  ...PRIMARY_TEMPERATURE_KEYS,
  'relativeHumidity',
  'heaterOutputPercent',
  'backupBatteryLevel',
  'ambientTemperature',
  'setpointTemperature',
  'doorStatus',
  'doorOpen',
  'accessDoorOpen',
  'compressorState',
  'powerSource',
]

export const SETPOINT_KEY = 'setpointTemperature'
export const BATTERY_KEY = 'backupBatteryLevel'

export function compareMetricKeys(first: string, second: string) {
  const firstIndex = METRIC_ORDER.indexOf(first)
  const secondIndex = METRIC_ORDER.indexOf(second)
  if (firstIndex !== -1 || secondIndex !== -1) {
    if (firstIndex === -1) return 1
    if (secondIndex === -1) return -1
    return firstIndex - secondIndex
  }
  return first.localeCompare(second)
}

export function sortedEntries(measurements: Record<string, Metric> | undefined) {
  return Object.entries(measurements ?? {}).sort(([first], [second]) => compareMetricKeys(first, second))
}

export function primaryTemperatureKey(measurements: Record<string, Metric> | undefined) {
  if (!measurements) return undefined
  return PRIMARY_TEMPERATURE_KEYS.find((key) => key in measurements)
}

/** Numeric metrics worth a card or a chart. The setpoint is shown as context, not as a reading. */
export function numericMetricKeys(readings: MeasurementBatch[]) {
  const keys = new Set<string>()
  for (const reading of readings) {
    for (const [key, metric] of Object.entries(reading.measurements)) {
      if (typeof metric.value === 'number' && key !== SETPOINT_KEY) keys.add(key)
    }
  }
  return [...keys].sort(compareMetricKeys)
}

export function numericValue(metric: Metric | undefined) {
  return typeof metric?.value === 'number' && Number.isFinite(metric.value) ? metric.value : null
}

export function rulesForMetric(rules: IncidentRule[], metricKey: string) {
  return rules.filter((rule) => rule.metricKey === metricKey)
}

export function breachesRule(rule: IncidentRule, value: number) {
  return rule.operator === 'GREATER_THAN' ? value > rule.thresholdValue : value < rule.thresholdValue
}

export type ConnectionStatus = 'awaiting' | 'live' | 'stale'

export function connectionStatus(reading: MeasurementBatch | null | undefined, now: number): ConnectionStatus {
  if (!reading) return 'awaiting'
  const receivedAt = new Date(reading.receivedAt).getTime()
  return Number.isFinite(receivedAt) && now - receivedAt <= FRESH_READING_WINDOW_MS ? 'live' : 'stale'
}

export type MachineCondition = { tone: 'good' | 'warning' | 'neutral'; label: string }

/**
 * One overall status per machine. An open incident always wins, so lost data never hides an
 * alarm; losing data is itself a warning.
 */
export function machineCondition(item: EquipmentOverview | undefined, now: number): MachineCondition {
  if ((item?.activeIncidentCount ?? 0) > 0) return { tone: 'warning', label: 'Alarm' }
  const connection = connectionStatus(item?.latestReading, now)
  if (connection === 'awaiting') return { tone: 'neutral', label: 'Awaiting data' }
  if (connection === 'stale') return { tone: 'warning', label: 'No recent data' }
  return { tone: 'good', label: 'Normal' }
}

export function isMoreRecentReading(
  next: MeasurementBatch | null | undefined,
  current: MeasurementBatch | null | undefined,
) {
  if (!next) return false
  if (!current) return true
  const measuredDifference = new Date(next.measuredAt).getTime() - new Date(current.measuredAt).getTime()
  if (measuredDifference !== 0) return measuredDifference > 0
  return new Date(next.receivedAt).getTime() >= new Date(current.receivedAt).getTime()
}

/** Newest first, without duplicates, capped at `limit`. */
export function mergeReading(readings: MeasurementBatch[], next: MeasurementBatch, limit: number) {
  return [next, ...readings.filter((reading) => reading.id !== next.id)]
    .sort((first, second) => new Date(second.measuredAt).getTime() - new Date(first.measuredAt).getTime())
    .slice(0, limit)
}
