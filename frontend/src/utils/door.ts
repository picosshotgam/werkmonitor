import type { MachineDetail } from '../hooks/useMonitoring'
import type { EquipmentOverview, IncidentRule, MeasurementBatch } from '../types/monitoring'
import { connectionStatus } from './metrics'

/** Door metrics the machines report: the fridge "OPEN"/"CLOSED", the others true/false. */
export const DOOR_KEYS = ['doorStatus', 'doorOpen', 'accessDoorOpen']
/** Seconds the current opening has lasted, if the machine reports it (the freezer does). */
export const DOOR_OPEN_SECONDS_KEY = 'doorOpenSeconds'
/** Readings further apart than this are a gap in the data, not one continuous opening. */
const DATA_GAP_MS = 60_000

export type DoorState = {
  key: string
  open: boolean
  /** When the current opening started (ms since epoch); null when closed. */
  openSince: number | null
  /** Seconds after which the machine's "door open too long" rule alarms, if it has one. */
  limitSeconds: number | null
}

export function isDoorOpenValue(value: unknown) {
  return value === true || value === 'OPEN'
}

export function doorKey(reading: MeasurementBatch | null | undefined) {
  return DOOR_KEYS.find((key) => reading?.measurements && key in reading.measurements)
}

/**
 * The door's current state from the latest reading. The opening time comes from the machine's
 * own door timer when it has one, otherwise from the oldest reading of the current opening among
 * the cached readings (newest first).
 */
export function doorState(
  latest: MeasurementBatch | null | undefined,
  readings: MeasurementBatch[],
  rules: IncidentRule[],
): DoorState | null {
  const key = doorKey(latest)
  if (!latest || !key) return null

  // The freezer alarms on its own door timer; the fridge and incubator on "door open" lasting
  // longer than the rule's alarm delay.
  const timerRule = rules.find((rule) => rule.metricKey === DOOR_OPEN_SECONDS_KEY && rule.operator === 'GREATER_THAN')
  const stateRule = rules.find((rule) => rule.metricKey === key && rule.operator === 'EQUALS' && isDoorOpenValue(
    rule.matchValue === 'true' ? true : rule.matchValue,
  ))
  const limitSeconds = timerRule ? timerRule.thresholdValue : stateRule ? stateRule.alarmDelaySeconds : null
  const open = isDoorOpenValue(latest.measurements[key]?.value)
  if (!open) return { key, open, openSince: null, limitSeconds }

  const latestTime = Date.parse(latest.measuredAt)
  const timer = latest.measurements[DOOR_OPEN_SECONDS_KEY]?.value
  if (typeof timer === 'number') return { key, open, openSince: latestTime - timer * 1000, limitSeconds }

  let openSince = latestTime
  let previous = latestTime
  for (const reading of readings) {
    const time = Date.parse(reading.measuredAt)
    if (time > latestTime) continue
    if (previous - time > DATA_GAP_MS || !isDoorOpenValue(reading.measurements[key]?.value)) break
    openSince = time
    previous = time
  }
  return { key, open, openSince, limitSeconds }
}

/** "0:07", "1:25", "1 h 03 min". */
export function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, '0')} min`
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export function openSeconds(state: DoorState, now: number) {
  return state.openSince === null ? 0 : Math.max(0, (now - state.openSince) / 1000)
}

/**
 * The live door state of a machine, or null when it reports no door or has stopped sending data
 * (a stale "open" would otherwise keep counting up).
 */
export function machineDoorState(machine: EquipmentOverview, detail: MachineDetail | undefined, now: number) {
  const cached = detail?.readings[0]
  const latest = cached && (!machine.latestReading || Date.parse(cached.measuredAt) >= Date.parse(machine.latestReading.measuredAt))
    ? cached
    : machine.latestReading
  if (connectionStatus(latest, now) !== 'live') return null
  return doorState(latest, detail?.readings ?? [], detail?.rules ?? [])
}
