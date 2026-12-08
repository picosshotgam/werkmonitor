import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { Alert, IncidentRule, MeasurementBatch } from './types/monitoring'
import { ALERT_LIMIT, HISTORY_PAGE_SIZE, useMonitoring } from './hooks/useMonitoring'
import { useAlarmSound } from './hooks/useAlarmSound'
import { useAlarmPopups } from './hooks/useAlarmPopups'
import { needsAcknowledgement } from './utils/alerts'
import { machineDoorState } from './utils/door'
import { downloadReadingsCsv } from './utils/csvExport'
import { numericMetricKeys, primaryTemperatureKey } from './utils/metrics'
import AcknowledgeDialog from './components/AcknowledgeDialog'
import AlarmPopups from './components/AlarmPopups'
import AlertsView from './components/AlertsView'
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

const HEADINGS: Record<View, { title: string; description: string }> = {
  overview: {
    title: 'Overview',
    description: 'Every machine at a glance. Machines that need attention are shown first.',
  },
  machine: {
    title: 'Machine detail',
    description: 'Live readings, trend and alarm status for the selected machine.',
  },
  alerts: {
    title: 'Alerts',
    description: 'Every incident across all machines. An alert stays open until it is back to normal and acknowledged.',
  },
}

function App() {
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
  const alarmSound = useAlarmSound(openAlerts)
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
  const heading = HEADINGS[view]
  const selectedDoor = selectedMachine ? machineDoorState(selectedMachine, selectedDetail, now) : null
  const openDoorMachineIds = new Set(
    equipment.filter((item) => machineDoorState(item, details[item.machineId], now)?.open).map((item) => item.machineId),
  )

  function openMachine(machineId: string) {
    if (machineId !== selectedMachineId) setChartMetricKey('')
    monitoring.selectMachine(machineId)
    setMachinesOpen(true)
    setView('machine')
  }

  return (
    <div className="app-shell">
      <Sidebar
        view={view}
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
        now={now}
      />

      <div className="app-main">
        <TopBar
          view={view}
          selectedMachine={selectedMachine}
          onOpenOverview={() => setView('overview')}
          activeAlertCount={unacknowledgedCount}
          activeAlertLabel={unacknowledgedLabel}
          onOpenAlerts={() => setView('alerts')}
          soundMode={alarmSound.mode}
          onToggleSound={alarmSound.toggle}
        />

        <main className="content">
          <div className="page-heading">
            <div>
              <h1>{heading.title}</h1>
              <p>{heading.description}</p>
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

          {view === 'overview' && (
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
              onAcknowledge={setAcknowledging}
              now={now}
            />
          )}

          {view === 'machine' && selectedMachine && (
            <>
              <MachineBar machine={selectedMachine} door={selectedDoor} now={now} />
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

          {view === 'alerts' && (
            <AlertsView
              alerts={monitoring.alertHistory.items}
              page={monitoring.alertHistory.page}
              pageSize={HISTORY_PAGE_SIZE}
              total={monitoring.alertHistory.total}
              onPageChange={monitoring.setHistoryPageNumber}
              error={monitoring.alertError}
              onSelectMachine={openMachine}
              onAcknowledge={setAcknowledging}
            />
          )}

          <p className="demo-note">
            Readings come from equipment simulators. Alarm thresholds and delays are demo values, not approved hospital alarm limits.
          </p>
        </main>

        <AlarmPopups
          popups={alarmPopups.popups}
          equipment={equipment}
          onView={(alert) => openMachine(alert.machineId)}
          onAcknowledge={setAcknowledging}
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
      </div>
    </div>
  )
}

export default App
