import type { IncidentRule, MeasurementBatch, Metric } from '../types/monitoring'
import { formatLabel, formatMetricValue, formatValueWithUnit } from '../utils/formatters'
import {
  BATTERY_KEY,
  DEVIATES_FROM,
  setpointKeyFor,
  breachesRule,
  numericMetricKeys,
  numericValue,
  primaryTemperatureKey,
  referenceLabel,
  ruleApplies,
  ruleConditionText,
  rulesForMetric,
} from '../utils/metrics'
import { WarningIcon } from './Icons'
import Sparkline from './Sparkline'
import { metricIcon } from './metricIcon'

const SPARKLINE_POINTS = 30

type MetricCardsProps = {
  /** Newest first. */
  readings: MeasurementBatch[]
  latestReading: MeasurementBatch | null
  rules: IncidentRule[]
}

export default function MetricCards({ readings, latestReading, rules }: MetricCardsProps) {
  const source = readings.length ? readings : latestReading ? [latestReading] : []
  const keys = numericMetricKeys(source)
  const latest = readings[0] ?? latestReading

  if (!latest || keys.length === 0) {
    return <div className="panel metric-cards-empty">Waiting for the first reading from this machine.</div>
  }

  const primaryKey = primaryTemperatureKey(latest.measurements)

  return (
    <section className="metric-cards" aria-label="Current readings">
      {keys.map((key) => {
        const metric = latest.measurements[key]
        const value = numericValue(metric)
        const unit = metric?.unit ?? source.find((reading) => reading.measurements[key]?.unit)?.measurements[key]?.unit
        const metricRules = rulesForMetric(rules, key)
        const breachedRule = metricRules.find((rule) => breachesRule(rule, latest.measurements))
        const Icon = metricIcon(key, unit)
        const setpointKey = setpointKeyFor(key, primaryKey)
        const setpoint = setpointKey ? latest.measurements[setpointKey] : undefined
        const history = source
          .slice(0, SPARKLINE_POINTS)
          .map((reading) => numericValue(reading.measurements[key]))
          .filter((point): point is number => point !== null)
          .reverse()

        return (
          <article className={`metric-card panel${breachedRule ? ' metric-card-alarm' : ''}`} key={key}>
            <header className="metric-card-heading">
              <h3>{formatLabel(key)}</h3>
              <Icon />
            </header>
            <div className="metric-display">
              <span className="metric-value">
                <strong>{value === null ? '—' : formatMetricValue(value)}</strong>
                {unit && <span>{unit}</span>}
              </span>
              <Sparkline values={history} />
            </div>
            {key === BATTERY_KEY && value !== null && (
              <div className="battery-bar" aria-hidden="true">
                <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
              </div>
            )}
            <p className={`metric-note${breachedRule ? ' metric-note-alarm' : ''}`}>
              {breachedRule ? (
                <><WarningIcon className="icon icon-inline" /> Outside limit ({describeRule(breachedRule)})</>
              ) : (
                <>
                  <span className="status-dot" aria-hidden="true" />
                  {describeLimits(metricRules, latest.measurements)}
                  {typeof setpoint?.value === 'number' && (
                    <> · setpoint {formatValueWithUnit(setpoint.value, setpoint.unit)}</>
                  )}
                </>
              )}
            </p>
          </article>
        )
      })}
    </section>
  )
}

function describeRule(rule: IncidentRule) {
  if (rule.operator === DEVIATES_FROM) {
    return `more than ${formatValueWithUnit(rule.thresholdValue, rule.unit)} from ${referenceLabel(rule.referenceMetricKey)}`
  }
  if (rule.referenceMetricKey) {
    const distance = formatValueWithUnit(Math.abs(rule.thresholdValue), rule.unit)
    return `more than ${distance} ${rule.operator === 'GREATER_THAN' ? 'above' : 'below'} ${referenceLabel(rule.referenceMetricKey)}`
  }
  return `${rule.operator === 'GREATER_THAN' ? 'above' : 'below'} ${formatValueWithUnit(rule.thresholdValue, rule.unit)}`
}

function describeLimits(rules: IncidentRule[], measurements: Record<string, Metric>) {
  const active = rules.filter((rule) => ruleApplies(rule, measurements))
  if (active.length === 0) {
    return rules.length ? `Alarm in ${[...new Set(rules.map(ruleConditionText).filter(Boolean))].join(', ')}` : 'No alarm limit configured'
  }
  // Limits relative to the setpoint (e.g. +1.5 / -3.0): list each one.
  if (active.some((rule) => rule.referenceMetricKey)) return `Alarm ${active.map(describeRule).join(' or ')}`
  const deviation = active.find((rule) => rule.operator === DEVIATES_FROM)
  const low = active.find((rule) => rule.operator === 'LESS_THAN')
  const high = active.find((rule) => rule.operator === 'GREATER_THAN')
  if (deviation) return `Alarm ${describeRule(deviation)}${high ? ` or ${describeRule(high)}` : ''}`
  if (low && high) {
    return `Alarm range ${formatMetricValue(low.thresholdValue)}–${formatValueWithUnit(high.thresholdValue, high.unit)}`
  }
  return `Alarm ${describeRule((low ?? high)!)}`
}
