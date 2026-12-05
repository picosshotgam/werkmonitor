import { Fragment, useEffect, useState } from 'react'
import { fetchIncidentEvents } from '../hooks/useMonitoring'
import type { Alert, IncidentEvent } from '../types/monitoring'
import { ALERT_STATE_LABELS, ALERT_STATE_TONES, alertState, needsAcknowledgement } from '../utils/alerts'
import { formatLabel, formatPreciseTimestamp, formatTimestamp, formatValueWithUnit } from '../utils/formatters'

type AlertsViewProps = {
  alerts: Alert[]
  error: string | null
  onSelectMachine: (machineId: string) => void
  onAcknowledge: (alert: Alert) => void
}

const COLUMN_COUNT = 9

/** Incident history across all machines: active first, then unacknowledged, then newest. */
export default function AlertsView({ alerts, error, onSelectMachine, onAcknowledge }: AlertsViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null)

  return (
    <section className="panel alerts-history" aria-labelledby="alert-history-title">
      <header className="panel-header">
        <h2 id="alert-history-title">Incident history</h2>
        <span className="panel-header-note">Latest {alerts.length} incidents · open first</span>
      </header>
      {error && <p className="panel-message panel-message-error" role="status">Alerts are unavailable. {error}</p>}
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">State</th>
              <th scope="col">Machine</th>
              <th scope="col">Rule</th>
              <th scope="col">Severity</th>
              <th scope="col">Worst value</th>
              <th scope="col">Outside limit since</th>
              <th scope="col">Back to normal</th>
              <th scope="col">Acknowledgement</th>
              <th scope="col"><span className="visually-hidden">Audit trail</span></th>
            </tr>
          </thead>
          <tbody>
            {alerts.map((alert) => {
              const state = alertState(alert)
              const expanded = expandedId === alert.id
              return (
                <Fragment key={alert.id}>
                  <tr>
                    <td>
                      <span className={`status-pill status-${ALERT_STATE_TONES[state]}`}>
                        <span className="status-dot" aria-hidden="true" />{ALERT_STATE_LABELS[state]}
                      </span>
                    </td>
                    <td>
                      <button type="button" className="link-button" onClick={() => onSelectMachine(alert.machineId)}>
                        {alert.machineDisplayName}
                      </button>
                      <span className="cell-sub">{alert.machineId}</span>
                    </td>
                    <td>
                      {alert.ruleName}
                      <span className="cell-sub">
                        {alert.operator === 'GREATER_THAN' ? '>' : '<'} {formatValueWithUnit(alert.thresholdValue, alert.unit)}
                      </span>
                    </td>
                    <td>{formatLabel(alert.severity)}</td>
                    <td className="numeric-cell">{formatValueWithUnit(alert.peakValue, alert.unit)}</td>
                    <td>
                      <time dateTime={alert.conditionStartedAt}>{formatTimestamp(alert.conditionStartedAt)}</time>
                      <span className="cell-sub">alarm {formatTimestamp(alert.openedAt)}</span>
                    </td>
                    <td>{alert.resolvedAt ? <time dateTime={alert.resolvedAt}>{formatTimestamp(alert.resolvedAt)}</time> : '—'}</td>
                    <td className="ack-cell">
                      {needsAcknowledgement(alert) ? (
                        <button type="button" className="button button-small" onClick={() => onAcknowledge(alert)}>
                          Acknowledge
                        </button>
                      ) : (
                        <>
                          <strong>{alert.acknowledgedBy}</strong>{' '}
                          <span className="cell-sub">{formatTimestamp(alert.acknowledgedAt ?? undefined)}</span>
                          <span className="ack-comment">{alert.acknowledgementComment}</span>
                        </>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="link-button"
                        aria-expanded={expanded}
                        onClick={() => setExpandedId(expanded ? null : alert.id)}
                      >
                        {expanded ? 'Hide trail' : 'Audit trail'}
                      </button>
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="audit-row">
                      <td colSpan={COLUMN_COUNT}>
                        <AuditTrail alert={alert} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {alerts.length === 0 && !error && (
              <tr><td className="empty-cell" colSpan={COLUMN_COUNT}>No incidents have been recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="panel-footnote">
        Thresholds are not approved hospital alarm limits. Alerts are shown on screen only; no notifications are sent.
      </p>
    </section>
  )
}

const EVENT_LABELS: Record<IncidentEvent['eventType'], string> = {
  OPENED: 'Alarm opened',
  ACKNOWLEDGED: 'Acknowledged',
  RESOLVED: 'Back to normal',
}

/** The incident's append-only audit trail, loaded when the row is expanded. */
function AuditTrail({ alert }: { alert: Alert }) {
  const [result, setResult] = useState<{ key: string; events: IncidentEvent[] | null; error: string | null } | null>(null)
  // Reload when the incident changes state, so a new acknowledgement or resolution shows up.
  const key = `${alert.id}|${alert.status}|${alert.acknowledgedAt ?? ''}`

  useEffect(() => {
    const controller = new AbortController()
    fetchIncidentEvents(alert.id, controller.signal)
      .then((events) => setResult({ key, events, error: null }))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setResult({ key, events: null, error: reason instanceof Error ? reason.message : 'Could not load the audit trail.' })
      })
    return () => controller.abort()
  }, [alert.id, key])

  if (!result || result.key !== key) return <p className="muted">Loading audit trail…</p>
  if (result.error) return <p className="form-error">{result.error}</p>
  if (!result.events?.length) return <p className="muted">No audit entries.</p>

  return (
    <ol className="audit-trail">
      {result.events.map((event) => (
        <li key={event.id} className={`audit-event audit-${event.eventType.toLowerCase()}`}>
          <time dateTime={event.occurredAt}>{formatPreciseTimestamp(event.occurredAt)}</time>
          <strong>{EVENT_LABELS[event.eventType]}</strong>
          <span>
            by {event.actor}
            {event.value != null && ` · ${formatValueWithUnit(event.value, alert.unit)}`}
            {event.comment && ` · ${event.comment}`}
          </span>
        </li>
      ))}
    </ol>
  )
}
