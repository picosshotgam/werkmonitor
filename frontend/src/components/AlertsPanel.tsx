import type { Alert } from '../types/monitoring'
import {
  ALERT_STATE_LABELS,
  alertLimitText,
  alertState,
  alertValueText,
  isEscalated,
  isStateAlert,
  needsAcknowledgement,
} from '../utils/alerts'
import { formatLabel, formatRelativeTime } from '../utils/formatters'
import { CheckIcon } from './Icons'
import Pager from './Pager'
import { metricIcon } from './metricIcon'

type AlertsPanelProps = {
  /** One page of open alerts. */
  alerts: Alert[]
  page: number
  pageSize: number
  /** Open alerts in total, across all pages. */
  total: number
  onPageChange: (page: number) => void
  error: string | null
  onSelectMachine: (machineId: string) => void
  onAcknowledge: (alert: Alert) => void
  onViewAll: () => void
  now: number
}

/**
 * Alerts that need attention across every machine: still active, or back to normal but not yet
 * acknowledged by a person.
 */
export default function AlertsPanel({
  alerts,
  page,
  pageSize,
  total,
  onPageChange,
  error,
  onSelectMachine,
  onAcknowledge,
  onViewAll,
  now,
}: AlertsPanelProps) {
  return (
    <section className="panel alerts-panel" aria-labelledby="alerts-title">
      <header className="panel-header">
        <h2 id="alerts-title">
          Open alerts{' '}
          <span className={`panel-count${total ? ' panel-count-warning' : ''}`} title="Active or not acknowledged">
            {total}
          </span>
        </h2>
        <button type="button" className="link-button" onClick={onViewAll}>View all →</button>
      </header>

      {error ? (
        <p className="panel-message panel-message-error" role="status">Alerts are unavailable. {error}</p>
      ) : alerts.length === 0 ? (
        <p className="panel-message alerts-empty"><CheckIcon /> No open alerts. All machines are within their configured limits.</p>
      ) : (
        <ul className="alert-list">
          {alerts.map((alert) => {
            const Icon = metricIcon(alert.metricKey, alert.unit)
            const state = alertState(alert)
            return (
              <li key={alert.id} className={`alert-row alert-row-${state}`}>
                <button type="button" className="alert-item" onClick={() => onSelectMachine(alert.machineId)}>
                  <span className={`alert-icon severity-${alert.severity.toLowerCase()}`}><Icon /></span>
                  <span className="alert-text">
                    <strong>{alert.ruleName}</strong>
                    <span>
                      {alert.machineId} · {alertValueText(alert, alert.latestValue)}
                      {alertLimitText(alert) && ` (${alertLimitText(alert)})`}
                      {!isStateAlert(alert) && ` · worst ${alertValueText(alert, alert.peakValue)}`}
                    </span>
                    <span className={`alert-state alert-state-${state}`}>
                      {ALERT_STATE_LABELS[state]}
                      {isEscalated(alert) && <span className="escalated-tag">Escalated</span>}
                    </span>
                    <span className="alert-time">
                      {formatLabel(alert.severity)} · outside limit since {formatRelativeTime(alert.conditionStartedAt, now)}
                      {alert.acknowledgedBy && ` · acknowledged by ${alert.acknowledgedBy}`}
                    </span>
                  </span>
                </button>
                {needsAcknowledgement(alert) && (
                  <button type="button" className="button button-small" onClick={() => onAcknowledge(alert)}>
                    Acknowledge
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!error && <Pager page={page} pageSize={pageSize} total={total} noun="open alerts" onPageChange={onPageChange} />}
    </section>
  )
}
