import { useId } from 'react'
import type { EquipmentOverview, StreamState } from '../types/monitoring'
import { connectionStatus, machineCondition } from '../utils/metrics'
import { BellIcon, ChevronDownIcon, DoorOpenIcon, MachineIcon, OverviewIcon } from './Icons'

export type View = 'overview' | 'machine' | 'alerts'

type SidebarProps = {
  view: View
  onViewChange: (view: View) => void
  activeAlertCount: number
  /** The count as shown, e.g. "50+" when the loaded list is full. */
  activeAlertLabel: string
  equipment: EquipmentOverview[]
  selectedMachineId: string
  onSelectMachine: (machineId: string) => void
  machinesOpen: boolean
  onToggleMachines: () => void
  streamState: StreamState
  /** Machines whose door is open right now. */
  openDoorMachineIds: Set<string>
  now: number
}

const STREAM_LABELS: Record<StreamState, string> = {
  connected: 'Live connection active',
  connecting: 'Connecting to live data',
  reconnecting: 'Live connection interrupted',
}

export default function Sidebar({
  view,
  onViewChange,
  activeAlertCount,
  activeAlertLabel,
  equipment,
  selectedMachineId,
  onSelectMachine,
  machinesOpen,
  onToggleMachines,
  streamState,
  openDoorMachineIds,
  now,
}: SidebarProps) {
  const machineListId = useId()
  const liveCount = equipment.filter((item) => connectionStatus(item.latestReading, now) === 'live').length

  return (
    <aside className="sidebar">
      <a
        className="sidebar-brand"
        href="#overview"
        onClick={(event) => { event.preventDefault(); onViewChange('overview') }}
      >
        <span className="brand-mark" aria-hidden="true">W</span>
        <span>WerkMonitor</span>
      </a>

      <nav className="sidebar-nav" aria-label="Main">
        <button
          type="button"
          className={`nav-item${view === 'overview' ? ' nav-item-active' : ''}`}
          aria-current={view === 'overview' ? 'page' : undefined}
          onClick={() => onViewChange('overview')}
        >
          <OverviewIcon /> <span>Overview</span>
        </button>
        <button
          type="button"
          className={`nav-item${view === 'machine' && !machinesOpen ? ' nav-item-active' : ''}${view === 'machine' ? ' nav-item-section' : ''}`}
          aria-expanded={machinesOpen}
          aria-controls={machineListId}
          onClick={onToggleMachines}
        >
          <MachineIcon /> <span>Machines</span>
          <ChevronDownIcon className={`icon nav-chevron${machinesOpen ? ' nav-chevron-open' : ''}`} />
        </button>
        {machinesOpen && (
          <ul className="nav-submenu" id={machineListId} aria-label="Machines">
            {equipment.map((item) => {
              const condition = machineCondition(item, now)
              const isSelected = view === 'machine' && item.machineId === selectedMachineId
              return (
                <li key={item.machineId}>
                  <button
                    type="button"
                    className={`nav-subitem${isSelected ? ' nav-subitem-active' : ''}`}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => onSelectMachine(item.machineId)}
                  >
                    <span className="nav-subitem-name">{item.displayName}</span>
                    <span className={`nav-subitem-status status-text-${condition.tone}`}>
                      <span className="status-dot" aria-hidden="true" />
                      {item.machineId} · {condition.label}
                    </span>
                    {openDoorMachineIds.has(item.machineId) && (
                      <span className="nav-subitem-door">
                        <DoorOpenIcon className="icon icon-inline" /> Door open
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
            {equipment.length === 0 && <li className="nav-subitem-empty">No machines registered</li>}
          </ul>
        )}
        <button
          type="button"
          className={`nav-item${view === 'alerts' ? ' nav-item-active' : ''}`}
          aria-current={view === 'alerts' ? 'page' : undefined}
          onClick={() => onViewChange('alerts')}
        >
          <BellIcon /> <span>Alerts</span>
          {activeAlertCount > 0 && (
            <span className="nav-badge" aria-label={`${activeAlertLabel} not acknowledged`}>{activeAlertLabel}</span>
          )}
        </button>
      </nav>

      <section className="sidebar-status" aria-label="System status">
        <h2>System status</h2>
        <div className="sidebar-status-box">
          <span className={`stream-line stream-${streamState}`}>
            <span className="status-dot" aria-hidden="true" />
            {STREAM_LABELS[streamState]}
          </span>
          <span>{liveCount} of {equipment.length} machines sending data</span>
        </div>
      </section>
    </aside>
  )
}
