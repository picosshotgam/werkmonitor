import type { EquipmentOverview } from '../types/monitoring'
import { BellIcon, SoundOffIcon, SoundOnIcon } from './Icons'
import type { View } from './Sidebar'

type TopBarProps = {
  view: View
  selectedMachine: EquipmentOverview | undefined
  onOpenOverview: () => void
  activeAlertCount: number
  /** The count as shown, e.g. "50+" when the loaded list is full. */
  activeAlertLabel: string
  onOpenAlerts: () => void
  soundMode: 'on' | 'waiting' | 'off'
  onToggleSound: () => void
}

const SOUND_LABELS = {
  on: 'Alarm sound on',
  waiting: 'Click to allow alarm sound',
  off: 'Alarm sound off',
}

export default function TopBar({
  view,
  selectedMachine,
  onOpenOverview,
  activeAlertCount,
  activeAlertLabel,
  onOpenAlerts,
  soundMode,
  onToggleSound,
}: TopBarProps) {
  return (
    <header className="top-bar">
      <nav className="top-bar-breadcrumb" aria-label="Breadcrumb">
        <span>WerkMonitor</span>
        <span aria-hidden="true">/</span>
        {view === 'overview' && <strong>Overview</strong>}
        {view === 'machine' && (
          <>
            <button type="button" className="breadcrumb-link" onClick={onOpenOverview}>Overview</button>
            <span aria-hidden="true">/</span>
            <span>Machines</span>
            {selectedMachine && (
              <>
                <span aria-hidden="true">/</span>
                <strong>{selectedMachine.displayName}</strong>
              </>
            )}
          </>
        )}
        {view === 'alerts' && <strong>Alerts</strong>}
      </nav>

      <div className="top-bar-actions">
        <button
          type="button"
          className={`sound-toggle sound-toggle-${soundMode}`}
          aria-pressed={soundMode === 'on'}
          onClick={onToggleSound}
          title="Beep and show a desktop notification when a new alarm opens while this page is open"
        >
          {soundMode === 'off' ? <SoundOffIcon /> : <SoundOnIcon />}
          <span>{SOUND_LABELS[soundMode]}</span>
        </button>
        <button
          type="button"
          className="top-bar-bell"
          onClick={onOpenAlerts}
          aria-label={`Alerts: ${activeAlertLabel} not acknowledged`}
        >
          <BellIcon />
          {activeAlertCount > 0 && <span className="top-bar-bell-count" aria-hidden="true">{activeAlertLabel}</span>}
        </button>
      </div>
    </header>
  )
}
