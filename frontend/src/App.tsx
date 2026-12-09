import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import type { Alert, IncidentRule, MeasurementBatch } from './types/monitoring'
import { ALERT_LIMIT, HISTORY_PAGE_SIZE, useMonitoring } from './hooks/useMonitoring'
import { useAlarmPopups } from './hooks/useAlarmPopups'
import { AuthContext, useAuth } from './hooks/useAuth'
import type { Auth } from './hooks/useAuth'
import { useMaintenance } from './hooks/useMaintenance'
import { needsAcknowledgement } from './utils/alerts'
import { machineDoorState } from './utils/door'
import { downloadReadingsCsv } from './utils/csvExport'
import { numericMetricKeys, primaryTemperatureKey } from './utils/metrics'
import AcknowledgeDialog from './components/AcknowledgeDialog'
import AlarmPopups from './components/AlarmPopups'
import AlertsView from './components/AlertsView'
import LoginPage from './components/LoginPage'
import ActivationPage from './components/ActivationPage'
import ChangePasswordDialog from './components/ChangePasswordDialog'
import ConfirmDialog from './components/ConfirmDialog'
import UsersView from './components/UsersView'
import MaintenanceControl from './components/MaintenanceControl'
import { DownloadIcon, RefreshIcon } from './components/Icons'
import MachineBar from './components/MachineBar'
import MachineStatusPanel from './components/MachineStatusPanel'
import MetricCards from './components/MetricCards'
import OverviewPage from './components/OverviewPage'
import Sidebar from './components/Sidebar'
import StatisticsPanel from './components/StatisticsPanel'
import type { View } from './components/Sidebar'
import TopBar from './components/TopBar'
import './App.css'

const MeasurementTrendChart = lazy(() => import('./components/MeasurementTrendChart'))
const NO_READINGS: MeasurementBatch[] = []
const NO_RULES: IncidentRule[] = []
const CLOCK_INTERVAL_MS = 1_000

const HEADINGS: Record<View, { title: string }> = {
  overview: {
    title: 'Overview',
  },
  machine: {
    title: 'Machine detail',
  },
  users: {
    title: 'Users',
  },
  alerts: {
    title: 'Alerts',
  },
}

/**
 * Login gate: nothing is shown or loaded without a login. A first login with a temporary password
 * only shows the "choose your own password" screen.
 */
const ACTIVATION_PREFIX = '#activate='

function App() {
  const authState = useAuth()
  const [activationCode, setActivationCode] = useState(() =>
    window.location.hash.startsWith(ACTIVATION_PREFIX) ? window.location.hash.slice(ACTIVATION_PREFIX.length) : null)
  const [loginNotice, setLoginNotice] = useState<string | null>(null)
  // Also when the link is pasted into a tab that already shows the app.
  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash.startsWith(ACTIVATION_PREFIX)) setActivationCode(window.location.hash.slice(ACTIVATION_PREFIX.length))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  if (!authState.loaded) return <div className="login-page" aria-busy="true" />
  if (activationCode) {
    return (
      <ActivationPage
        code={activationCode}
        onDone={(notice) => {
          // Remove the code from the address bar and the browser history.
          window.history.replaceState(null, '', window.location.pathname)
          setActivationCode(null)
          setLoginNotice(notice)
          if (authState.user) void authState.logout()
        }}
      />
    )
  }
  if (!authState.user) return <LoginPage onLogin={authState.login} notice={loginNotice} />
  if (authState.user.mustChangePassword) {
    return (
      <div className="login-page">
        <ChangePasswordDialog
          open
          required
          onChange={authState.changePassword}
          onClose={() => {}}
          onLogout={() => { void authState.logout() }}
        />
      </div>
    )
  }
  return <Dashboard authState={authState} />
}

function Dashboard({ authState }: { authState: ReturnType<typeof useAuth> }) {
  const [view, setView] = useState<View>('overview')
  const [machinesOpen, setMachinesOpen] = useState(false)
  const [chartMetricKey, setChartMetricKey] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [acknowledging, setAcknowledging] = useState<Alert | null>(null)
  const monitoring = useMonitoring(view === 'alerts')
  const {
    equipment,
    details,
    selectedMachineId,
    selectedDetail,
    openAlerts,
    streamState,
  } = monitoring
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const { user } = authState
  const isAdmin = user?.role === 'ADMIN'
  // Leave the Users page when the administrator logs out.
  const currentView: View = view === 'users' && !isAdmin ? 'overview' : view
  // Everyone here is logged in; the role decides whether the action is allowed.
  const requireLogin = useCallback((action: () => void) => action(), [])
  const auth: Auth = useMemo(() => ({ ...authState, requireLogin }), [authState, requireLogin])
  const maintenance = useMaintenance(monitoring.changeSequence, now)
  const alarmPopups = useAlarmPopups(openAlerts)
  const unacknowledgedCount = openAlerts.filter(needsAcknowledgement).length
  // The list is capped, so a full list may hide more alerts.
  const unacknowledgedLabel = openAlerts.length >= ALERT_LIMIT ? `${unacknowledgedCount}+` : String(unacknowledgedCount)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [])

  const selectedMachine = equipment.find((item) => item.machineId === selectedMachineId)
  const readings = selectedDetail?.readings ?? NO_READINGS
  const rules = selectedDetail?.rules ?? NO_RULES
  const latestReading = readings[0] ?? selectedMachine?.latestReading ?? null
  const chartMetricKeys = useMemo(() => numericMetricKeys(readings), [readings])
  const defaultChartKey = primaryTemperatureKey(latestReading?.measurements) ?? chartMetricKeys[0] ?? ''
  const selectedChartKey = chartMetricKeys.includes(chartMetricKey) ? chartMetricKey : defaultChartKey
  const heading = HEADINGS[currentView]
  const selectedDoor = selectedMachine ? machineDoorState(selectedMachine, selectedDetail, now) : null
  const openDoorMachineIds = new Set(
    equipment.filter((item) => machineDoorState(item, details[item.machineId], now)?.open).map((item) => item.machineId),
  )

  const startAcknowledging = (alert: Alert) => requireLogin(() => setAcknowledging(alert))

  function openMachine(machineId: string) {
    if (machineId !== selectedMachineId) setChartMetricKey('')
    monitoring.selectMachine(machineId)
    setMachinesOpen(true)
    setView('machine')
  }

  return (
    <AuthContext value={auth}>
    <div className="app-shell">
      <Sidebar
        view={currentView}
        onViewChange={setView}
        activeAlertCount={unacknowledgedCount}
        activeAlertLabel={unacknowledgedLabel}
        equipment={equipment}
        selectedMachineId={selectedMachineId}
        onSelectMachine={openMachine}
        machinesOpen={machinesOpen}
        onToggleMachines={() => setMachinesOpen((open) => !open)}
        streamState={streamState}
        openDoorMachineIds={openDoorMachineIds}
        showUsers={isAdmin}
        user={user!}
        onChangePassword={() => setPasswordOpen(true)}
        onLogout={() => setLogoutOpen(true)}
        now={now}
      />

      <div className="app-main">
        <TopBar
          view={currentView}
          selectedMachine={selectedMachine}
          onOpenOverview={() => setView('overview')}
        />

        <main className="content">
          <div className="page-heading">
            <div>
              <h1>{heading.title}</h1>
            </div>
            <div className="page-actions">
              <button type="button" className="button" onClick={monitoring.refresh}>
                <RefreshIcon /> Refresh
              </button>
              {view === 'machine' && (
                <button
                  type="button"
                  className="button"
                  disabled={!selectedMachine || readings.length === 0}
                  onClick={() => selectedMachine && downloadReadingsCsv(selectedMachine, readings)}
                  title="Download the loaded readings of this machine as a CSV file"
                >
                  <DownloadIcon /> Export CSV
                </button>
              )}
            </div>
          </div>

          {monitoring.error && (
            <div className="alert-banner" role="status">
              <strong>Monitoring service unavailable.</strong> {monitoring.error}
            </div>
          )}

          {currentView === 'overview' && (
            <OverviewPage
              equipment={equipment}
              details={details}
              alerts={openAlerts}
              openAlertsPage={monitoring.openAlertsPage}
              onOpenAlertsPageChange={monitoring.setOpenAlertsPageNumber}
              alertError={monitoring.alertError}
              isLoading={monitoring.isEquipmentLoading}
              streamState={streamState}
              onOpenMachine={openMachine}
              onViewAlerts={() => setView('alerts')}
              onAcknowledge={startAcknowledging}
              maintenance={maintenance.byMachine}
              now={now}
            />
          )}

          {view === 'machine' && selectedMachine && (
            <>
              <MachineBar machine={selectedMachine} door={selectedDoor} maintenance={maintenance.byMachine[selectedMachine.machineId]} now={now} />
              <MaintenanceControl
                machineName={selectedMachine.displayName}
                machineId={selectedMachine.machineId}
                window={maintenance.byMachine[selectedMachine.machineId]}
                maxMinutes={maintenance.maxMinutes}
                now={now}
                onStart={maintenance.start}
                onEnd={maintenance.end}
              />
              <MetricCards readings={readings} latestReading={latestReading} rules={rules} />
              <div className="dashboard-row">
                <Suspense fallback={<div className="panel trend-loading">Loading chart…</div>}>
                  <MeasurementTrendChart
                    readings={readings}
                    rules={rules}
                    metricKeys={chartMetricKeys}
                    selectedMetricKey={selectedChartKey}
                    onMetricChange={setChartMetricKey}
                    isLoading={!selectedDetail}
                  />
                </Suspense>
                <MachineStatusPanel
                  machine={selectedMachine}
                  latestReading={latestReading}
                  rules={rules}
                  alerts={openAlerts}
                  now={now}
                />
              </div>
              <StatisticsPanel
                key={selectedMachine.machineId}
                machine={selectedMachine}
                latestReading={latestReading}
                rules={rules}
                door={selectedDoor}
                now={now}
              />
            </>
          )}

          {currentView === 'users' && <UsersView />}

          {view === 'alerts' && (
            <AlertsView
              alerts={monitoring.alertHistory.items}
              page={monitoring.alertHistory.page}
              pageSize={HISTORY_PAGE_SIZE}
              total={monitoring.alertHistory.total}
              onPageChange={monitoring.setHistoryPageNumber}
              error={monitoring.alertError}
              onSelectMachine={openMachine}
              onAcknowledge={startAcknowledging}
            />
          )}

        </main>

        <AlarmPopups
          popups={alarmPopups.popups}
          equipment={equipment}
          onView={(alert) => openMachine(alert.machineId)}
          onAcknowledge={startAcknowledging}
          onDismiss={alarmPopups.dismiss}
          onDismissAll={alarmPopups.dismissAll}
          onViewAll={() => {
            alarmPopups.dismissAll()
            setView('alerts')
          }}
        />

        <AcknowledgeDialog
          alert={acknowledging}
          onAcknowledge={monitoring.acknowledgeAlert}
          onClose={() => setAcknowledging(null)}
        />

        <ConfirmDialog
          open={logoutOpen}
          title="Log out"
          message={user ? `Log out ${user.displayName}? The dashboard closes and the alarms are no longer shown on this screen until someone logs in again.` : ''}
          confirmLabel="Log out"
          onConfirm={() => {
            setLogoutOpen(false)
            void authState.logout()
          }}
          onClose={() => setLogoutOpen(false)}
        />

        <ChangePasswordDialog
          open={passwordOpen}
          required={false}
          onChange={authState.changePassword}
          onClose={() => setPasswordOpen(false)}
          onLogout={() => { void authState.logout() }}
        />

      </div>
    </div>
    </AuthContext>
  )
}

export default App
