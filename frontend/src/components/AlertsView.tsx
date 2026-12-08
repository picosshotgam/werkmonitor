import { Fragment, useEffect, useState } from 'react'
import { fetchIncidentEvents } from '../hooks/useMonitoring'
import type { Alert, IncidentEvent } from '../types/monitoring'
import { ALERT_STATE_LABELS, ALERT_STATE_TONES, alertState, alertValueText, isEscalated, needsAcknowledgement } from '../utils/alerts'
import { ruleLimitText } from '../utils/metrics'
import { formatLabel, formatPreciseTimestamp, formatTimestamp } from '../utils/formatters'
import Pager from './Pager'

type AlertsViewProps = {
  /** One page of the incident history. */
  alerts: Alert[]
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  error: string | null
  onSelectMachine: (machineId: string) => void
  onAcknowledge: (alert: Alert) => void
}

const COLUMN_COUNT = 8

/** Incident history across all machines: active first, then unacknowledged, then newest. */
export default function AlertsView({
  alerts,
  page,
  pageSize,
  total,
  onPageChange,
  error,
  onSelectMachine,
  onAcknowledge,
}: AlertsViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null)

  return (
    <section className="panel alerts-history" aria-labelledby="alert-history-title">
      <header className="panel-header">
        <h2 id="alert-history-title">Incident history</h2>
        <span className="panel-header-note">{total} incidents · open first</span>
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
                      {isEscalated(alert) && <span className="escalated-tag">Escalated</span>}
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
                        {ruleLimitText(alert)}
                      </span>
                    </td>
                    <td>{formatLabel(alert.severity)}</td>
                    <td className="numeric-cell">{alertValueText(alert, alert.peakValue)}</td>
                    <td>
                      <time dateTime={alert.conditionStartedAt}>{formatTimestamp(alert.conditionStartedAt)}</time>
                      <span className="cell-sub">alarm {formatTimestamp(alert.openedAt)}</span>
                    </td>
                    <td>{alert.resolvedAt ? <time dateTime={alert.resolvedAt}>{formatTimestamp(alert.resolvedAt)}</time> : '—'}</td>
                    <td className="ack-cell">
                      <div className="ack-cell-row">
                        {needsAcknowledgement(alert) ? (
                          <button type="button" className="button button-small" onClick={() => onAcknowledge(alert)}>
                            Acknowledge
                          </button>
                        ) : (
                          <div>
                            <strong>{alert.acknowledgedBy}</strong>{' '}
                            <span className="cell-sub">{formatTimestamp(alert.acknowledgedAt ?? undefined)}</span>
                            <span className="ack-comment">{alert.acknowledgementComment}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          className="link-button"
                          aria-expanded={expanded}
                          onClick={() => setExpandedId(expanded ? null : alert.id)}
                        >
                          {expanded ? 'Hide trail' : 'Audit trail'}
                        </button>
                      </div>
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
      <Pager page={page} pageSize={pageSize} total={total} noun="incidents" onPageChange={(next) => {
        setExpandedId(null)
        onPageChange(next)
      }} />
      <p className="panel-footnote">
        Thresholds and delays are demo values, not approved hospital alarm limits.
      </p>
    </section>
  )
}

const EVENT_LABELS: Record<IncidentEvent['eventType'], string> = {
  OPENED: 'Alarm opened',
  ACKNOWLEDGED: 'Acknowledged',
  RESOLVED: 'Back to normal',
  NOTIFIED: 'Notified',
  ESCALATED: 'Escalated',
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
            {event.eventType === 'NOTIFIED' ? 'to' : 'by'} {event.actor}
            {event.value != null && ` · ${alertValueText(alert, event.value)}`}
            {event.comment && ` · ${event.comment}`}
          </span>
        </li>
      ))}
    </ol>
  )
}
