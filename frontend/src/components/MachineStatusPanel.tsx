import type { Alert, EquipmentOverview, IncidentRule, MeasurementBatch } from '../types/monitoring'
import { formatLabel, formatMetric, formatTimestamp, formatValueWithUnit } from '../utils/formatters'
import { isSetpointKey, machineCondition, ruleConditionText, ruleLimitText, sortedEntries } from '../utils/metrics'
import { alertValueText, isStateAlert } from '../utils/alerts'
import { CheckIcon, WarningIcon } from './Icons'

type MachineStatusPanelProps = {
  machine: EquipmentOverview
  latestReading: MeasurementBatch | null
  rules: IncidentRule[]
  alerts: Alert[]
  now: number
}

/**
 * Replaces a made-up "health score" with what the equipment really reports: its operating
 * states (door, compressor, power), the setpoint, open incidents, and the configured rules.
 */
export default function MachineStatusPanel({ machine, latestReading, rules, alerts, now }: MachineStatusPanelProps) {
  const condition = machineCondition(machine, now)
  const machineAlerts = alerts.filter((alert) => alert.machineId === machine.machineId && alert.status === 'ACTIVE')
  const stateEntries = sortedEntries(latestReading?.measurements)
    .filter(([key, metric]) => typeof metric.value !== 'number' || isSetpointKey(key))

  return (
    <section className="panel status-panel" aria-labelledby="status-panel-title">
      <header className="panel-header">
        <h2 id="status-panel-title">Machine status</h2>
        <span className={`status-pill status-${condition.tone}`}>
          <span className="status-dot" aria-hidden="true" />{condition.label}
        </span>
      </header>

      <div className="status-panel-body">
        <div className={`status-summary status-summary-${condition.tone}`}>
          {condition.tone === 'warning' ? <WarningIcon /> : <CheckIcon />}
          <p>{summaryText(condition.label, machineAlerts.length || machine.activeIncidentCount)}</p>
        </div>

        {machineAlerts.length > 0 && (
          <ul className="status-incidents">
            {machineAlerts.map((alert) => (
              <li key={alert.id}>
                <strong>{alert.ruleName}</strong>
                <span>
                  {isStateAlert(alert)
                    ? alertValueText(alert, alert.latestValue)
                    : `Latest ${alertValueText(alert, alert.latestValue)} · worst ${alertValueText(alert, alert.peakValue)}`}
                  {' '}· outside limit since {formatTimestamp(alert.conditionStartedAt)}
                  {alert.acknowledgedBy ? ` · acknowledged by ${alert.acknowledgedBy}` : ' · not acknowledged'}
                </span>
              </li>
            ))}
          </ul>
        )}

        <dl className="status-list">
          {stateEntries.map(([key, metric]) => (
            <div key={key}>
              <dt>{formatLabel(key)}</dt>
              <dd>{formatMetric(metric)}</dd>
            </div>
          ))}
          <div>
            <dt>Last reading</dt>
            <dd>{formatTimestamp(latestReading?.measuredAt)}</dd>
          </div>
        </dl>

        {/* Closed by default: the list is long; one click shows it. */}
        <details className="status-rules">
          <summary>Alarm rules ({rules.length})</summary>
          {rules.length === 0 ? <span className="muted">No enabled rules</span> : (
            <ul>
              {rules.map((rule) => (
                <li key={rule.id}>
                  {formatLabel(rule.metricKey)} {ruleLimitText(rule)}
                  <span className="rule-timing">
                    {ruleConditionText(rule) && `${ruleConditionText(rule)} · `}{ruleTiming(rule)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>
    </section>
  )
}

function summaryText(conditionLabel: string, incidentCount: number) {
  if (conditionLabel === 'Alarm') {
    return `${incidentCount} reading${incidentCount === 1 ? ' is' : 's are'} outside the configured limits.`
  }
  if (conditionLabel === 'Normal') return 'All monitored readings are within the configured limits.'
  if (conditionLabel === 'No recent data') {
    return 'No reading for over 30 seconds. Check the device and its gateway connection.'
  }
  return 'No reading has been received from this machine yet.'
}

/** e.g. "alarm after 10 s · clears after 10 s at 0.2 °C inside the limit" */
function ruleTiming(rule: IncidentRule) {
  const parts = [rule.alarmDelaySeconds > 0 ? `alarm after ${rule.alarmDelaySeconds} s` : 'alarm immediately']
  if (rule.clearDelaySeconds > 0 || rule.deadband > 0) {
    const clear = rule.clearDelaySeconds > 0 ? `clears after ${rule.clearDelaySeconds} s` : 'clears'
    parts.push(rule.deadband > 0 ? `${clear} at ${formatValueWithUnit(rule.deadband, rule.unit)} inside the limit` : clear)
  }
  return parts.join(' · ')
}
