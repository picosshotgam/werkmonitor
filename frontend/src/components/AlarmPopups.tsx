import { useEffect } from 'react'
import type { Alert, EquipmentOverview } from '../types/monitoring'
import { formatLabel, formatMetric, formatTimestamp } from '../utils/formatters'
import { NOT_EQUALS } from '../utils/metrics'
import { alertLimitText, alertValueText } from '../utils/alerts'
import { WarningIcon } from './Icons'

/** At most this many pop-ups at once; the rest are counted. */
const MAX_VISIBLE = 3
/** A warning pop-up closes by itself after this time; a critical one stays until someone reacts. */
const WARNING_AUTO_CLOSE_MS = 15_000

type AlarmPopupsProps = {
  popups: Alert[]
  equipment: EquipmentOverview[]
  onView: (alert: Alert) => void
  onAcknowledge: (alert: Alert) => void
  onDismiss: (id: string) => void
  onDismissAll: () => void
  onViewAll: () => void
}

export default function AlarmPopups({
  popups,
  equipment,
  onView,
  onAcknowledge,
  onDismiss,
  onDismissAll,
  onViewAll,
}: AlarmPopupsProps) {
  if (popups.length === 0) return null
  const hidden = popups.length - MAX_VISIBLE

  return (
    <section className="alarm-popups" aria-label="New alarms">
      {popups.slice(0, MAX_VISIBLE).map((alert) => (
        <AlarmPopup
          key={alert.id}
          alert={alert}
          detail={detailText(alert, equipment)}
          onView={() => {
            onView(alert)
            onDismiss(alert.id)
          }}
          onAcknowledge={() => onAcknowledge(alert)}
          onDismiss={onDismiss}
        />
      ))}
      {hidden > 0 && (
        <div className="alarm-popup-more">
          <span>+{hidden} more new {hidden === 1 ? 'alarm' : 'alarms'}</span>
          <button type="button" className="breadcrumb-link" onClick={onViewAll}>View all</button>
          <button type="button" className="breadcrumb-link" onClick={onDismissAll}>Close all</button>
        </div>
      )}
    </section>
  )
}

type AlarmPopupProps = {
  alert: Alert
  detail: string
  onView: () => void
  onAcknowledge: () => void
  /** Stable across renders, so the auto-close timer is not restarted every second. */
  onDismiss: (id: string) => void
}

function AlarmPopup({ alert, detail, onView, onAcknowledge, onDismiss }: AlarmPopupProps) {
  const critical = alert.severity === 'CRITICAL'
  const id = alert.id

  useEffect(() => {
    if (critical) return
    const timer = window.setTimeout(() => onDismiss(id), WARNING_AUTO_CLOSE_MS)
    return () => window.clearTimeout(timer)
  }, [critical, id, onDismiss])

  return (
    <article className={`alarm-popup alarm-popup-${critical ? 'critical' : 'warning'}`} role="alert">
      <span className="alarm-popup-icon" aria-hidden="true"><WarningIcon /></span>
      <div className="alarm-popup-body">
        <p className="alarm-popup-severity">
          {formatLabel(alert.severity)} · {alert.status === 'ACTIVE' ? 'new alarm' : 'back to normal'}
        </p>
        <strong>{alert.ruleName}</strong>
        <span>{alert.machineDisplayName} ({alert.machineId})</span>
        <span>{detail}</span>
        <span className="alarm-popup-time">Opened {formatTimestamp(alert.openedAt)}</span>
        <div className="alarm-popup-actions">
          <button type="button" className="button button-small button-primary" onClick={onAcknowledge}>Acknowledge</button>
          <button type="button" className="button button-small" onClick={onView}>View machine</button>
        </div>
      </div>
      <button type="button" className="alarm-popup-close" onClick={() => onDismiss(id)} aria-label={`Close the pop-up for ${alert.ruleName}`}>
        ×
      </button>
    </article>
  )
}

/** "Device Fault: Compressor fault", "Power Source: Battery" or "6.1 °C (limit 5.5 °C)". */
function detailText(alert: Alert, equipment: EquipmentOverview[]) {
  if (alert.operator === NOT_EQUALS) {
    const metric = equipment.find((item) => item.machineId === alert.machineId)?.latestReading?.measurements[alert.metricKey]
    if (metric && String(metric.value) !== alert.matchValue) return `${formatLabel(alert.metricKey)}: ${formatMetric(metric)}`
    if (metric) return `${formatLabel(alert.metricKey)} cleared`
  }
  const limit = alertLimitText(alert)
  return `${alertValueText(alert, alert.latestValue)}${limit ? ` (${limit})` : ''}`
}
