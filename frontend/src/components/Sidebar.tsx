import { useId } from 'react'
import { ROLE_LABELS } from '../hooks/useAuth'
import type { CurrentUser } from '../hooks/useAuth'
import type { EquipmentOverview, StreamState } from '../types/monitoring'
import { connectionStatus, machineCondition } from '../utils/metrics'
import { BellIcon, ChevronDownIcon, DoorOpenIcon, MachineIcon, OverviewIcon, UsersIcon } from './Icons'

export type View = 'overview' | 'machine' | 'alerts' | 'users'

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
  /** Shows the Users page link (administrators only). */
  showUsers: boolean
  user: CurrentUser
  onChangePassword: () => void
  onLogout: () => void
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
  showUsers,
  user,
  onChangePassword,
  onLogout,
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
        {showUsers && (
          <button
            type="button"
            className={`nav-item${view === 'users' ? ' nav-item-active' : ''}`}
            aria-current={view === 'users' ? 'page' : undefined}
            onClick={() => onViewChange('users')}
          >
            <UsersIcon /> <span>Users</span>
          </button>
        )}
      </nav>

      {/* Shown only when something is wrong: the screen may then show old data. */}
      {(streamState !== 'connected' || liveCount < equipment.length) && (
        <section className="sidebar-status" aria-label="Connection problem" role="status">
          <div className="sidebar-status-box sidebar-status-problem">
            {streamState !== 'connected' && (
              <span className={`stream-line stream-${streamState}`}>
                <span className="status-dot" aria-hidden="true" />
                {STREAM_LABELS[streamState]}
              </span>
            )}
            {liveCount < equipment.length && (
              <span>{equipment.length - liveCount} of {equipment.length} machines not sending data</span>
            )}
          </div>
        </section>
      )}

      <section className="sidebar-user" aria-label="Logged-in user">
        <div className="sidebar-user-name">
          <strong>{user.displayName}</strong>
          <span>{user.username} · {ROLE_LABELS[user.role]}</span>
        </div>
        <button type="button" className="link-button sidebar-user-link" onClick={onChangePassword}>Change password</button>
        <button type="button" className="button sidebar-logout" onClick={onLogout}>Log out</button>
      </section>
    </aside>
  )
}
