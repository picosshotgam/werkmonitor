import type { EquipmentOverview } from '../types/monitoring'
import type { View } from './Sidebar'

type TopBarProps = {
  view: View
  selectedMachine: EquipmentOverview | undefined
  onOpenOverview: () => void
}

export default function TopBar({ view, selectedMachine, onOpenOverview }: TopBarProps) {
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
        {view === 'users' && <strong>Users</strong>}
      </nav>
    </header>
  )
}
