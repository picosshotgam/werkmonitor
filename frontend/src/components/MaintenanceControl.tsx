import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { roleAllows, useAuthContext } from '../hooks/useAuth'
import type { MaintenanceWindow } from '../hooks/useMaintenance'
import { formatDuration } from '../utils/door'
import { formatTimestamp } from '../utils/formatters'

/** Choices offered; the backend refuses anything above the hospital's maximum. */
const DURATIONS_MINUTES = [15, 30, 60, 120, 240, 480]
const REASON_MAX_LENGTH = 300

type MaintenanceControlProps = {
  machineName: string
  machineId: string
  window: MaintenanceWindow | undefined
  maxMinutes: number
  now: number
  onStart: (machineId: string, minutes: number, reason: string) => Promise<void>
  onEnd: (machineId: string) => Promise<void>
}

/**
 * Maintenance mode for one machine: mutes NEW alarms while staff clean, defrost or repair it.
 * Readings keep being recorded, alarms already open stay open, and it ends by itself.
 */
export default function MaintenanceControl({ machineName, machineId, window, maxMinutes, now, onStart, onEnd }: MaintenanceControlProps) {
  const auth = useAuthContext()
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const allowed = roleAllows(auth.user?.role, 'maintenance')

  async function end() {
    setError(null)
    try {
      await onEnd(machineId)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Maintenance mode could not be ended.')
    }
  }

  return (
    <section className={`maintenance-bar panel${window ? ' maintenance-bar-on' : ''}`} aria-label="Maintenance mode">
      {window ? (
        <div className="maintenance-text">
          <strong>Maintenance mode · new alarms are muted</strong>
          <span>
            “{window.reason}” · started by {window.startedBy} at {formatTimestamp(window.startedAt)} ·
            ends {formatTimestamp(window.endsAt)} (in {formatDuration((Date.parse(window.endsAt) - now) / 1000)})
          </span>
        </div>
      ) : (
        <div className="maintenance-text">
          <strong>Maintenance mode is off</strong>
          <span>Turn it on before cleaning, defrosting or repairing, so the work does not cause false alarms.</span>
        </div>
      )}
      {error && <span className="form-error" role="alert">{error}</span>}
      {allowed ? (
        window
          ? <button type="button" className="button" onClick={end}>End maintenance</button>
          : <button type="button" className="button" onClick={() => setIsStarting(true)}>Start maintenance…</button>
      ) : (
        <span className="maintenance-hint">
          Technicians can turn this on.
        </span>
      )}
      <StartDialog
        open={isStarting}
        machineName={machineName}
        maxMinutes={maxMinutes}
        onStart={(minutes, reason) => onStart(machineId, minutes, reason)}
        onClose={() => setIsStarting(false)}
      />
    </section>
  )
}

type StartDialogProps = {
  open: boolean
  machineName: string
  maxMinutes: number
  onStart: (minutes: number, reason: string) => Promise<void>
  onClose: () => void
}

function StartDialog({ open, machineName, maxMinutes, onStart, onClose }: StartDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const durations = DURATIONS_MINUTES.filter((minutes) => !maxMinutes || minutes <= maxMinutes)
  const [minutes, setMinutes] = useState(30)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  function close() {
    setReason('')
    setError(null)
    onClose()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!reason.trim()) {
      setError('Enter the reason.')
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await onStart(minutes, reason.trim())
      close()
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Maintenance mode could not be started.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="ack-dialog" aria-labelledby="maintenance-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSaving) close()
      }}>
      {open && (
        <form onSubmit={submit}>
          <header className="panel-header">
            <h2 id="maintenance-title">Start maintenance · {machineName}</h2>
          </header>
          <div className="ack-body">
            <p className="form-hint">
              No new alarms open for this machine until the end time. Readings are still recorded, alarms that are
              already open stay open, and the mode ends by itself. Start and end are saved in the audit log with your name.
            </p>
            <label className="form-field">
              <span>Duration</span>
              <select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
                {durations.map((value) => (
                  <option key={value} value={value}>{value < 60 ? `${value} min` : `${value / 60} h`}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Reason</span>
              <textarea value={reason} maxLength={REASON_MAX_LENGTH} rows={3} required
                placeholder="e.g. Cleaning the inside; blood bags moved to the backup fridge."
                onChange={(event) => setReason(event.target.value)} />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
          <footer className="ack-actions">
            <button type="button" className="button" onClick={close} disabled={isSaving}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={isSaving}>
              {isSaving ? 'Starting…' : 'Start maintenance'}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  )
}
