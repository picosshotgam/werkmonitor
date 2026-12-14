import { useState } from 'react'
import type { MaintenanceWindow } from '../hooks/useMaintenance'
import type { Alert, EquipmentOverview, StreamState } from '../types/monitoring'
import { OPEN_ALERTS_PAGE_SIZE } from '../hooks/useMonitoring'
import type { AlertPage, MachineDetail } from '../hooks/useMonitoring'
import { formatLabel, formatMetric, formatMetricValue, formatRelativeTime, formatValueWithUnit } from '../utils/formatters'
import {
  BATTERY_KEY,
  connectionStatus,
  machineCondition,
  numericValue,
  alarmBounds,
  primaryTemperatureKey,
} from '../utils/metrics'
import AlertsPanel from './AlertsPanel'
import { needsAcknowledgement } from '../utils/alerts'
import { doorKey, isDoorOpenValue, machineDoorState } from '../utils/door'
import type { DoorState } from '../utils/door'
import DoorOpenBadge from './DoorOpenBadge'
import { ChevronRightIcon, MachineIcon, WarningIcon } from './Icons'
import Sparkline from './Sparkline'

type StatusGroup = 'alarm' | 'nodata' | 'normal'
type Filter = 'all' | StatusGroup

const SPARKLINE_POINTS = 40
const GROUP_ORDER: Record<StatusGroup, number> = { alarm: 0, nodata: 1, normal: 2 }

const STREAM_LABELS: Record<StreamState, string> = {
  connected: 'Live connection active',
  connecting: 'Connecting to live data',
  reconnecting: 'Live connection interrupted, reconnecting',
}

function statusGroup(item: EquipmentOverview, now: number): StatusGroup {
  const label = machineCondition(item, now).label
  if (label === 'Alarm') return 'alarm'
  if (label === 'Normal') return 'normal'
  return 'nodata'
}

type OverviewPageProps = {
  equipment: EquipmentOverview[]
  details: Record<string, MachineDetail>
  alerts: Alert[]
  openAlertsPage: AlertPage
  onOpenAlertsPageChange: (page: number) => void
  alertError: string | null
  isLoading: boolean
  streamState: StreamState
  onOpenMachine: (machineId: string) => void
  onViewAlerts: () => void
  onAcknowledge: (alert: Alert) => void
  maintenance: Record<string, MaintenanceWindow>
  now: number
}

/** "Is everything OK?" — every machine at a glance, machines needing attention first. */
export default function OverviewPage({
  equipment,
  details,
  alerts,
  openAlertsPage,
  onOpenAlertsPageChange,
  alertError,
  isLoading,
  streamState,
  onOpenMachine,
  onViewAlerts,
  onAcknowledge,
  maintenance,
  now,
}: OverviewPageProps) {
  const [filter, setFilter] = useState<Filter>('all')
  const groups = new Map(equipment.map((item) => [item.machineId, statusGroup(item, now)]))
  const counts = { alarm: 0, nodata: 0, normal: 0 }
  for (const group of groups.values()) counts[group] += 1

  const visible = equipment
    .filter((item) => filter === 'all' || groups.get(item.machineId) === filter)
    .sort((first, second) =>
      GROUP_ORDER[groups.get(first.machineId)!] - GROUP_ORDER[groups.get(second.machineId)!]
      || first.displayName.localeCompare(second.displayName))

  const doors = new Map(equipment.map((item) => [item.machineId, machineDoorState(item, details[item.machineId], now)]))
  const openDoors = equipment.filter((item) => doors.get(item.machineId)?.open)
  const liveCount = equipment.filter((item) => connectionStatus(item.latestReading, now) === 'live').length
  const lastAlarm = alerts.reduce<string | null>(
    (latest, alert) => (!latest || alert.openedAt > latest ? alert.openedAt : latest),
    null,
  )

  const summary: { key: Filter; label: string; value: number; tone: string }[] = [
    { key: 'all', label: 'Machines', value: equipment.length, tone: 'total' },
    { key: 'normal', label: 'Normal', value: counts.normal, tone: 'good' },
    { key: 'alarm', label: 'Alarm', value: counts.alarm, tone: counts.alarm > 0 ? 'warning' : 'quiet' },
    { key: 'nodata', label: 'No data', value: counts.nodata, tone: counts.nodata > 0 ? 'warning' : 'quiet' },
  ]

  return (
    <>
      <section className="overview-summary" aria-label="Machine status summary">
        {summary.map((item) => (
          <button
            type="button"
            key={item.key}
            className={`summary-card summary-${item.tone}${filter === item.key ? ' summary-card-active' : ''}`}
            aria-pressed={filter === item.key}
            onClick={() => setFilter(filter === item.key ? 'all' : item.key)}
          >
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </button>
        ))}
      </section>

      {/* The live region holds only the machine names, so it speaks when a door opens or closes, not every second. */}
      <p className="visually-hidden" aria-live="polite">
        {openDoors.length > 0 ? `Door open: ${openDoors.map((item) => item.displayName).join(', ')}` : ''}
      </p>

      <section className="machine-tiles" aria-label="Machines">
        {visible.map((item) => (
          <MachineTile
            key={item.machineId}
            machine={item}
            detail={details[item.machineId]}
            door={doors.get(item.machineId) ?? null}
            alerts={alerts.filter((alert) => alert.machineId === item.machineId)}
            onOpen={() => onOpenMachine(item.machineId)}
            maintenance={maintenance[item.machineId]}
            now={now}
          />
        ))}
        {visible.length === 0 && (
          <div className="panel tiles-empty">
            {isLoading ? 'Loading machines…' : equipment.length === 0 ? 'No equipment is registered yet.' : 'No machines match this filter.'}
          </div>
        )}
      </section>

      <div className="dashboard-row">
        <AlertsPanel
          alerts={openAlertsPage.items}
          page={openAlertsPage.page}
          pageSize={OPEN_ALERTS_PAGE_SIZE}
          total={openAlertsPage.total}
          onPageChange={onOpenAlertsPageChange}
          error={alertError}
          onSelectMachine={onOpenMachine}
          onAcknowledge={onAcknowledge}
          onViewAll={onViewAlerts}
          now={now}
        />
        <section className="panel system-panel" aria-labelledby="system-title">
          <header className="panel-header"><h2 id="system-title">System status</h2></header>
          <dl className="status-list system-list">
            <div>
              <dt>Live connection</dt>
              <dd className={`stream-line stream-${streamState}`}>
                <span className="status-dot" aria-hidden="true" />{STREAM_LABELS[streamState]}
              </dd>
            </div>
            <div><dt>Machines sending data</dt><dd>{liveCount} of {equipment.length}</dd></div>
            <div><dt>Active alarms</dt><dd>{alerts.filter((alert) => alert.status === 'ACTIVE').length}</dd></div>
            <div><dt>Not acknowledged</dt><dd>{alerts.filter(needsAcknowledgement).length}</dd></div>
            <div><dt>Last alarm opened</dt><dd>{lastAlarm ? formatRelativeTime(lastAlarm, now) : 'None open'}</dd></div>
          </dl>
        </section>
      </div>
    </>
  )
}

type MachineTileProps = {
  machine: EquipmentOverview
  detail: MachineDetail | undefined
  door: DoorState | null
  alerts: Alert[]
  onOpen: () => void
  maintenance?: MaintenanceWindow
  now: number
}

function MachineTile({ machine, detail, door, alerts, onOpen, maintenance, now }: MachineTileProps) {
  const condition = machineCondition(machine, now)
  const measurements = machine.latestReading?.measurements
  const temperatureKey = primaryTemperatureKey(measurements)
  const temperature = temperatureKey ? measurements?.[temperatureKey] : undefined
  const temperatureValue = numericValue(temperature)
  const battery = numericValue(measurements?.[BATTERY_KEY])
  const power = measurements?.powerSource
  const latestDoorKey = doorKey(machine.latestReading)
  const doorValue = latestDoorKey ? measurements?.[latestDoorKey]?.value : undefined
  const { low, high } = temperatureKey ? alarmBounds(detail?.rules ?? [], temperatureKey, measurements) : {}
  const history = temperatureKey
    ? (detail?.readings ?? [])
      .slice(0, SPARKLINE_POINTS)
      .map((reading) => numericValue(reading.measurements[temperatureKey]))
      .filter((value): value is number => value !== null)
      .reverse()
    : []

  return (
    <button type="button" className={`machine-tile panel tile-${condition.tone}`} onClick={onOpen}>
      <span className="tile-heading">
        <MachineIcon className="icon tile-icon" />
        <span className="tile-name">
          <strong>{machine.displayName}</strong>
          <span>{machine.machineId} · {formatLabel(machine.equipmentType)}</span>
        </span>
        <ChevronRightIcon className="icon tile-chevron" />
      </span>

      <span className="tile-status-row">
        <span className={`tile-status status-text-${condition.tone}`}>
          {condition.tone === 'warning' ? <WarningIcon /> : <span className="status-dot" aria-hidden="true" />}
          {condition.label}
        </span>
        <DoorOpenBadge state={door} now={now} />
        {maintenance && (
          <span className="maintenance-badge" title={`${maintenance.reason} · ${maintenance.startedBy}`}>
            Maintenance until {formatClock(maintenance.endsAt)}
          </span>
        )}
      </span>

      <span className="tile-reading">
        <span className="tile-value">
          <strong>{temperatureValue === null ? '—' : formatMetricValue(temperatureValue)}</strong>
          {temperature?.unit && <span>{temperature.unit}</span>}
        </span>
        <Sparkline values={history} className="sparkline tile-sparkline" />
      </span>
      <span className="tile-caption">
        {temperatureKey ? formatLabel(temperatureKey) : 'Temperature'}
        {low !== undefined && high !== undefined && ` · range ${formatMetricValue(low)} to ${formatValueWithUnit(high, temperature?.unit)}`}
      </span>

      {/* Only what the machine reports: the incubator's data line has no battery and no door. */}
      <span className="tile-facts">
        {(battery !== null || power) && (
          <span>
            <span className="tile-fact-label">{battery === null ? 'Power' : 'Backup battery'}</span>
            {battery === null ? formatMetric(power) : `${battery} %${power ? ` · ${formatMetric(power)}` : ''}`}
          </span>
        )}
        {latestDoorKey && (
          <span>
            <span className="tile-fact-label">Door</span>
            {formatDoor(doorValue)}
          </span>
        )}
        <span>
          <span className="tile-fact-label">Last reading</span>
          {formatRelativeTime(machine.latestReading?.receivedAt, now)}
        </span>
      </span>

      <TileAlerts alerts={alerts} />
    </button>
  )
}

/**
 * The tile shows what is wrong now: one line per active alarm. Alarms that are back to normal and
 * only wait for review are counted in one line; they are listed on the Alerts page.
 */
function TileAlerts({ alerts }: { alerts: Alert[] }) {
  const active = alerts.filter((alert) => alert.status === 'ACTIVE')
  const toReview = alerts.length - active.length
  if (alerts.length === 0) return null

  return (
    <span className="tile-alerts">
      {active.map((alert) => (
        <span key={alert.id}>
          <WarningIcon className="icon icon-inline" /> {alert.ruleName}
        </span>
      ))}
      {toReview > 0 && (
        <span className="tile-alerts-review">
          {toReview} back to normal, waiting for review
        </span>
      )}
    </span>
  )
}

function formatDoor(value: unknown) {
  if (isDoorOpenValue(value)) return 'Open'
  if (value === false || value === 'CLOSED') return 'Closed'
  return String(value)
}

/** "14:30" */
function formatClock(timestamp: string) {
  return new Date(timestamp).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
}
