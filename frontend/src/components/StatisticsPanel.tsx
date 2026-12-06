import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useStatistics } from '../hooks/useStatistics'
import type { EquipmentOverview, IncidentRule, MeasurementBatch } from '../types/monitoring'
import { formatDuration, openSeconds } from '../utils/door'
import type { DoorState } from '../utils/door'
import { formatLabel, formatTimestamp, formatValueWithUnit } from '../utils/formatters'
import { BATTERY_KEY, alarmBounds, numericValue, primaryTemperatureKey } from '../utils/metrics'
import { rememberOperatorName, storedOperatorName } from '../utils/operatorName'

const BATTERY_VOLTAGE_KEY = 'backupBatteryVoltage'
const BATTERY_REPLACE_KEY = 'batteryReplaceDue'
const COMMENT_MAX_LENGTH = 500
const DAY_MS = 86_400_000

type StatisticsPanelProps = {
  machine: EquipmentOverview
  latestReading: MeasurementBatch | null
  rules: IncidentRule[]
  door: DoorState | null
  now: number
}

/**
 * Counters like the ones on a ULT freezer's own status screen: door openings, the highest and
 * lowest temperature since the last reset and over 24 hours, and the backup battery.
 */
export default function StatisticsPanel({ machine, latestReading, rules, door, now }: StatisticsPanelProps) {
  const metricKey = primaryTemperatureKey(latestReading?.measurements) ?? null
  const { statistics, error, isLoading, reset } = useStatistics(machine.machineId, metricKey)
  const [isResetting, setIsResetting] = useState(false)

  if (!metricKey) return null

  const { low, high } = alarmBounds(rules, metricKey, latestReading?.measurements)
  const temperature = statistics?.temperature
  const unit = temperature?.unit ?? latestReading?.measurements[metricKey]?.unit ?? null
  const doorStats = statistics?.door

  return (
    <section className="panel statistics-panel" aria-labelledby="statistics-title">
      <header className="panel-header">
        <h2 id="statistics-title">Counters</h2>
        <span className="panel-header-note">
          {statistics?.since
            ? <>Since {formatTimestamp(statistics.since)} · reset by {statistics.resetBy}</>
            : statistics ? 'Since the first stored reading · never reset' : null}
        </span>
        <button type="button" className="button button-small" onClick={() => setIsResetting(true)} disabled={!statistics}>
          Reset counters
        </button>
      </header>

      {error && <p className="panel-message panel-message-error" role="status">Counters are unavailable. {error}</p>}
      {isLoading && <p className="panel-message">Loading counters…</p>}

      {statistics && (
        <div className="statistics-grid">
          {doorStats && (
            <StatisticsCard title="Door openings">
              <Stat label="Since reset" value={String(doorStats.openingCount)} />
              <Stat label="Last open" value={seconds(doorStats.lastOpenSeconds)} />
              <Stat label="Average" value={seconds(doorStats.averageOpenSeconds)} />
              <Stat label="Longest" value={seconds(doorStats.longestOpenSeconds)} />
              <Stat
                label="Now"
                value={door?.open ? `Open ${formatDuration(openSeconds(door, now))}` : 'Closed'}
                tone={door?.open ? 'warning' : undefined}
              />
            </StatisticsCard>
          )}

          <StatisticsCard title={`Excursions · ${formatLabel(metricKey)}`}>
            <Stat label="Highest since reset" value={value(temperature?.maxSinceReset, unit)} tone={above(temperature?.maxSinceReset, high)} />
            <Stat label="Lowest since reset" value={value(temperature?.minSinceReset, unit)} tone={below(temperature?.minSinceReset, low)} />
            <Stat label="Highest 24 h" value={value(temperature?.max24h, unit)} tone={above(temperature?.max24h, high)} />
            <Stat label="Lowest 24 h" value={value(temperature?.min24h, unit)} tone={below(temperature?.min24h, low)} />
            {(low !== undefined || high !== undefined) && (
              <Stat
                label="Alarm limits"
                value={`${low === undefined ? '—' : value(low, unit)} to ${high === undefined ? '—' : value(high, unit)}`}
              />
            )}
          </StatisticsCard>

          <BatteryCard reading={latestReading} now={now} />
        </div>
      )}

      {statistics?.resetComment && <p className="panel-footnote">Last reset: “{statistics.resetComment}”</p>}

      <ResetDialog
        open={isResetting}
        machineName={machine.displayName}
        onReset={reset}
        onClose={() => setIsResetting(false)}
      />
    </section>
  )
}

function BatteryCard({ reading, now }: { reading: MeasurementBatch | null; now: number }) {
  const measurements = reading?.measurements
  const voltage = numericValue(measurements?.[BATTERY_VOLTAGE_KEY])
  const level = numericValue(measurements?.[BATTERY_KEY])
  const replaceDue = measurements?.[BATTERY_REPLACE_KEY]?.value
  if (voltage === null && level === null && typeof replaceDue !== 'string') return null

  const dueTime = typeof replaceDue === 'string' ? Date.parse(replaceDue) : Number.NaN
  const daysLeft = Number.isFinite(dueTime) ? Math.floor((dueTime - now) / DAY_MS) : null

  return (
    <StatisticsCard title="Backup battery">
      {voltage !== null && <Stat label="Voltage" value={value(voltage, measurements?.[BATTERY_VOLTAGE_KEY]?.unit ?? 'V')} />}
      {level !== null && <Stat label="Level" value={`${level} %`} tone={level < 20 ? 'warning' : undefined} />}
      {daysLeft !== null && (
        <Stat
          label="Replace"
          value={daysLeft < 0 ? `Overdue since ${String(replaceDue)}` : `${replaceIn(daysLeft)} (${String(replaceDue)})`}
          tone={daysLeft < 30 ? 'warning' : undefined}
        />
      )}
    </StatisticsCard>
  )
}

function StatisticsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="statistics-card">
      <h3>{title}</h3>
      <dl>{children}</dl>
    </div>
  )
}

function Stat({ label, value: text, tone }: { label: string; value: string; tone?: 'warning' }) {
  return (
    <div className={tone ? `stat-${tone}` : undefined}>
      <dt>{label}</dt>
      <dd>{text}</dd>
    </div>
  )
}

function seconds(total: number | null | undefined) {
  return total == null ? '—' : formatDuration(total)
}

function value(number: number | null | undefined, unit: string | null) {
  return number == null ? '—' : formatValueWithUnit(number, unit)
}

function above(number: number | null | undefined, limit: number | undefined) {
  return number != null && limit !== undefined && number > limit ? 'warning' as const : undefined
}

function below(number: number | null | undefined, limit: number | undefined) {
  return number != null && limit !== undefined && number < limit ? 'warning' as const : undefined
}

function replaceIn(days: number) {
  if (days < 60) return `in ${days} day${days === 1 ? '' : 's'}`
  return `in ${Math.round(days / 30.44)} months`
}

type ResetDialogProps = {
  open: boolean
  machineName: string
  onReset: (resetBy: string, comment: string) => Promise<void>
  onClose: () => void
}

/** Asks who resets the counters and why; the reset is stored and cannot be undone. */
function ResetDialog({ open, machineName, onReset, onClose }: ResetDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(storedOperatorName)
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  function close() {
    setComment('')
    setError(null)
    onClose()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Enter your name.')
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await onReset(trimmedName, comment.trim())
      rememberOperatorName(trimmedName)
      close()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'The counters could not be reset.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="ack-dialog"
      aria-labelledby="reset-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSaving) close()
      }}
    >
      {open && (
        <form onSubmit={submit}>
          <header className="panel-header">
            <h2 id="reset-title">Reset counters · {machineName}</h2>
          </header>
          <div className="ack-body">
            <p className="form-hint">
              Door openings and the highest and lowest temperature start counting again from now. The readings
              themselves are kept, and the reset is recorded with your name and the time.
            </p>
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
              <span>Reason (optional)</span>
              <textarea
                value={comment}
                maxLength={COMMENT_MAX_LENGTH}
                rows={3}
                placeholder="e.g. Weekly check done, values written in the log book."
                onChange={(event) => setComment(event.target.value)}
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
          <footer className="ack-actions">
            <button type="button" className="button" onClick={close} disabled={isSaving}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={isSaving}>
              {isSaving ? 'Resetting…' : 'Reset counters'}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  )
}
