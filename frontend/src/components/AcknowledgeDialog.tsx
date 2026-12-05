import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Alert } from '../types/monitoring'
import { ALERT_STATE_LABELS, alertState, limitLabel } from '../utils/alerts'
import { formatTimestamp, formatValueWithUnit } from '../utils/formatters'

const NAME_STORAGE_KEY = 'werkmonitor.acknowledgedBy'
const COMMENT_MAX_LENGTH = 500

type AcknowledgeDialogProps = {
  /** The alert to acknowledge; null keeps the dialog closed. */
  alert: Alert | null
  onAcknowledge: (incidentId: string, acknowledgedBy: string, comment: string) => Promise<void>
  onClose: () => void
}

function storedName() {
  try {
    return window.localStorage.getItem(NAME_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * Records who has seen an alert and what they checked or did. The entry goes into the incident's
 * audit trail and cannot be changed afterwards.
 */
export default function AcknowledgeDialog({ alert, onAcknowledge, onClose }: AcknowledgeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(storedName)
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (alert && !dialog.open) dialog.showModal()
    if (!alert && dialog.open) dialog.close()
  }, [alert])

  function close() {
    setComment('')
    setError(null)
    onClose()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!alert) return
    const trimmedName = name.trim()
    const trimmedComment = comment.trim()
    if (!trimmedName || !trimmedComment) {
      setError('Enter your name and what you checked or did.')
      return
    }

    setIsSaving(true)
    setError(null)
    try {
      await onAcknowledge(alert.id, trimmedName, trimmedComment)
      try {
        window.localStorage.setItem(NAME_STORAGE_KEY, trimmedName)
      } catch {
        // Remembering the name is only a convenience.
      }
      close()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'The alert could not be acknowledged.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="ack-dialog"
      aria-labelledby="ack-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSaving) close()
      }}
    >
      {alert && (
        <form onSubmit={submit}>
          <header className="panel-header">
            <h2 id="ack-title">Acknowledge alert</h2>
          </header>
          <div className="ack-body">
            <dl className="ack-summary">
              <div><dt>Machine</dt><dd>{alert.machineDisplayName} ({alert.machineId})</dd></div>
              <div><dt>Rule</dt><dd>{alert.ruleName}</dd></div>
              <div><dt>State</dt><dd>{ALERT_STATE_LABELS[alertState(alert)]}</dd></div>
              <div>
                <dt>Worst value</dt>
                <dd>
                  {formatValueWithUnit(alert.peakValue, alert.unit)} ({limitLabel(alert)}{' '}
                  {formatValueWithUnit(alert.thresholdValue, alert.unit)})
                </dd>
              </div>
              <div><dt>Outside limit since</dt><dd>{formatTimestamp(alert.conditionStartedAt)}</dd></div>
              {alert.resolvedAt && <div><dt>Back to normal</dt><dd>{formatTimestamp(alert.resolvedAt)}</dd></div>}
            </dl>

            <label className="form-field">
              <span>Your name</span>
              <input
                type="text"
                value={name}
                maxLength={100}
                autoComplete="name"
                required
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="form-field">
              <span>What did you check or do?</span>
              <textarea
                value={comment}
                maxLength={COMMENT_MAX_LENGTH}
                rows={4}
                required
                placeholder="e.g. Door was left open. Closed it; blood bags checked by the blood bank, still usable."
                onChange={(event) => setComment(event.target.value)}
              />
              <span className="form-hint">{comment.length} / {COMMENT_MAX_LENGTH}</span>
            </label>
            <p className="form-hint">
              Saved with the time in the incident's audit trail and cannot be changed. There is no login yet, so the name is recorded as typed.
            </p>
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
          <footer className="ack-actions">
            <button type="button" className="button" onClick={close} disabled={isSaving}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Acknowledge'}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  )
}
