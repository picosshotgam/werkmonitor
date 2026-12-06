import type { EquipmentOverview } from '../types/monitoring'
import { formatLabel, formatRelativeTime } from '../utils/formatters'
import { connectionStatus, machineCondition } from '../utils/metrics'
import type { DoorState } from '../utils/door'
import DoorOpenBadge from './DoorOpenBadge'
import { MachineIcon } from './Icons'

type MachineBarProps = {
  machine: EquipmentOverview
  door: DoorState | null
  now: number
}

export default function MachineBar({ machine, door, now }: MachineBarProps) {
  const condition = machineCondition(machine, now)
  const isLive = connectionStatus(machine.latestReading, now) === 'live'

  return (
    <section className="machine-bar panel" aria-label="Selected machine">
      <MachineIcon className="icon machine-bar-icon" />
      <div className="machine-bar-name">
        <strong>{machine.displayName}</strong>
        <span>{machine.machineId} · {formatLabel(machine.equipmentType)}</span>
      </div>
      <span className={`status-pill status-${condition.tone}`}>
        <span className="status-dot" aria-hidden="true" />{condition.label}
      </span>
      <DoorOpenBadge state={door} now={now} />
      <span className="machine-bar-incidents">
        {machine.activeIncidentCount > 0
          ? `${machine.activeIncidentCount} active incident${machine.activeIncidentCount === 1 ? '' : 's'}`
          : 'No active incidents'}
      </span>
      <span className={`machine-bar-updated${isLive ? ' machine-bar-updated-live' : ''}`}>
        <span className="status-dot" aria-hidden="true" />
        Updated {formatRelativeTime(machine.latestReading?.receivedAt, now)}
      </span>
    </section>
  )
}
