import type { EquipmentOverview, IncidentRule, MeasurementBatch, Metric } from '../types/monitoring'
import { formatLabel, formatValueWithUnit } from './formatters'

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
  'skinTemperature',
  'skinProbe',
  'relativeHumidity',
  'oxygenConcentration',
  'heaterOutputPercent',
  'backupBatteryLevel',
  'batteryStatus',
  'ambientTemperature',
  'compressorTemperature',
  'lineVoltage',
  'controlMode',
  'bedMode',
  'fanSpeed',
  'setpointTemperature',
  'humiditySetpoint',
  'oxygenSetpoint',
  'warmAlarmSetpoint',
  'coldAlarmSetpoint',
  'humidifierStatus',
  'doorStatus',
  'doorOpen',
  'accessDoorOpen',
  'compressorState',
  'filterStatus',
  'compressorHealth',
  'powerSource',
  'incubatorAlarms',
  'deviceFault',
]

export const SETPOINT_KEY = 'setpointTemperature'
/** Set values the machine reports; shown as context, not as readings with their own card. */
const SETPOINT_KEYS = [SETPOINT_KEY, 'humiditySetpoint', 'oxygenSetpoint']
/** The setpoint shown on a reading's card; the main temperature uses SETPOINT_KEY. */
const SETPOINT_FOR: Record<string, string> = {
  relativeHumidity: 'humiditySetpoint',
  oxygenConcentration: 'oxygenSetpoint',
}

export function isSetpointKey(key: string) {
  return SETPOINT_KEYS.includes(key)
}

export function setpointKeyFor(key: string, primaryKey: string | undefined) {
  return key === primaryKey ? SETPOINT_KEY : SETPOINT_FOR[key]
}
/** The incubator's control mode: AIR (controls on air temperature) or SKIN (on the skin probe). */
export const CONTROL_MODE_KEY = 'controlMode'
const SKIN_TEMPERATURE_KEY = 'skinTemperature'
export const DEVIATES_FROM = 'DEVIATES_FROM'
export const EQUALS = 'EQUALS'
/** The alarm state is any value other than the rule's value, e.g. deviceFault other than NONE. */
export const NOT_EQUALS = 'NOT_EQUALS'
/** The machine sent no reading for longer than the threshold (seconds). */
export const NO_DATA = 'NO_DATA'

/** A rule on a text or yes/no state (power source, door, fault code) rather than on a number. */
export function isStateOperator(operator: string) {
  return operator === EQUALS || operator === NOT_EQUALS
}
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

/** In skin mode the incubator controls on the skin probe, so that is the value that matters. */
export function primaryTemperatureKey(measurements: Record<string, Metric> | undefined) {
  if (!measurements) return undefined
  if (measurements[CONTROL_MODE_KEY]?.value === 'SKIN' && SKIN_TEMPERATURE_KEY in measurements) return SKIN_TEMPERATURE_KEY
  return PRIMARY_TEMPERATURE_KEYS.find((key) => key in measurements)
}

/** Numeric metrics worth a card or a chart. The setpoint is shown as context, not as a reading. */
export function numericMetricKeys(readings: MeasurementBatch[]) {
  const keys = new Set<string>()
  for (const reading of readings) {
    for (const [key, metric] of Object.entries(reading.measurements)) {
      if (typeof metric.value === 'number' && !isSetpointKey(key)) keys.add(key)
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

/** Whether the rule's mode condition holds for this reading (always, if it has none). */
export function ruleApplies(rule: IncidentRule, measurements: Record<string, Metric> | undefined) {
  if (!rule.conditionMetricKey) return true
  const value = measurements?.[rule.conditionMetricKey]?.value
  if (value === undefined) return false
  if (!rule.conditionOperator || rule.conditionOperator === EQUALS) return String(value) === rule.conditionValue
  if (typeof value !== 'number') return false
  const limit = Number(rule.conditionValue)
  return rule.conditionOperator === 'LESS_THAN' ? value < limit : value >= limit
}

/** The value the rule checks: the metric, or the metric minus its reference (e.g. the setpoint). */
export function ruleValue(rule: IncidentRule, measurements: Record<string, Metric> | undefined) {
  const value = numericValue(measurements?.[rule.metricKey])
  if (value === null || !rule.referenceMetricKey) return value
  const reference = numericValue(measurements?.[rule.referenceMetricKey])
  return reference === null ? null : value - reference
}

export function breachesRule(rule: IncidentRule, measurements: Record<string, Metric> | undefined) {
  if (isStateOperator(rule.operator)) {
    const metric = measurements?.[rule.metricKey]
    if (metric === undefined || !ruleApplies(rule, measurements)) return false
    return (String(metric.value) === rule.matchValue) === (rule.operator === EQUALS)
  }
  const value = ruleValue(rule, measurements)
  if (value === null || !ruleApplies(rule, measurements)) return false
  if (rule.operator === DEVIATES_FROM) return Math.abs(value) > rule.thresholdValue
  return rule.operator === 'GREATER_THAN' ? value > rule.thresholdValue : value < rule.thresholdValue
}

/**
 * The metric's alarm limits as absolute values for this reading: fixed limits, and setpoint ± the
 * allowed deviation for deviation rules that apply in the current mode. The tightest limit wins.
 */
export function alarmBounds(rules: IncidentRule[], metricKey: string, measurements: Record<string, Metric> | undefined) {
  let low: number | undefined
  let high: number | undefined
  const addLow = (value: number) => { low = low === undefined ? value : Math.max(low, value) }
  const addHigh = (value: number) => { high = high === undefined ? value : Math.min(high, value) }
  for (const rule of rulesForMetric(rules, metricKey)) {
    if (!ruleApplies(rule, measurements)) continue
    const base = rule.referenceMetricKey ? numericValue(measurements?.[rule.referenceMetricKey]) : 0
    if (base === null) continue
    if (rule.operator === 'GREATER_THAN') addHigh(base + rule.thresholdValue)
    else if (rule.operator === 'LESS_THAN') addLow(base + rule.thresholdValue)
    else if (rule.operator === DEVIATES_FROM && rule.referenceMetricKey) {
      const reference = numericValue(measurements?.[rule.referenceMetricKey])
      if (reference === null) continue
      addLow(reference - rule.thresholdValue)
      addHigh(reference + rule.thresholdValue)
    }
  }
  return { low, high }
}

/** "Battery", "Open", or "Yes" for true: how a state value reads. */
export function formatStateValue(value: string | null | undefined) {
  if (value === 'true') return 'Yes'
  if (value === 'false') return 'No'
  return value ? formatLabel(value) : '—'
}

/** "> 38 °C", "< 2.5 °C", "± 1 °C from setpoint", "is Battery" or "is not None". */
export function ruleLimitText(
  rule: Pick<IncidentRule, 'operator' | 'thresholdValue' | 'unit' | 'referenceMetricKey' | 'matchValue'>,
) {
  if (rule.operator === EQUALS) return `is ${formatStateValue(rule.matchValue)}`
  if (rule.operator === NOT_EQUALS) return `is not ${formatStateValue(rule.matchValue)}`
  if (rule.operator === NO_DATA) return `no reading for more than ${formatValueWithUnit(rule.thresholdValue, rule.unit)}`
  const limit = formatValueWithUnit(rule.thresholdValue, rule.unit)
  if (rule.operator === DEVIATES_FROM) return `± ${limit} from ${referenceLabel(rule.referenceMetricKey)}`
  if (rule.referenceMetricKey) {
    const distance = formatValueWithUnit(Math.abs(rule.thresholdValue), rule.unit)
    return `${rule.operator === 'GREATER_THAN' ? `> ${distance} above` : `> ${distance} below`} ${referenceLabel(rule.referenceMetricKey)}`
  }
  return `${rule.operator === 'GREATER_THAN' ? '>' : '<'} ${limit}`
}

export function referenceLabel(metricKey: string | null | undefined) {
  if (!metricKey) return 'reference'
  return isSetpointKey(metricKey) ? 'setpoint' : formatLabel(metricKey).toLowerCase()
}

/** "air mode only" for a rule limited to controlMode = AIR; empty when it always applies. */
export function ruleConditionText(rule: IncidentRule) {
  if (!rule.conditionMetricKey || !rule.conditionValue) return ''
  if (rule.conditionOperator === 'LESS_THAN') return `only when ${referenceLabel(rule.conditionMetricKey)} is below ${rule.conditionValue}`
  if (rule.conditionOperator === 'AT_LEAST') return `only when ${referenceLabel(rule.conditionMetricKey)} is ${rule.conditionValue} or more`
  if (rule.conditionMetricKey === CONTROL_MODE_KEY) return `${formatLabel(rule.conditionValue).toLowerCase()} mode only`
  return `only when ${formatLabel(rule.conditionMetricKey).toLowerCase()} is ${formatLabel(rule.conditionValue)}`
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
