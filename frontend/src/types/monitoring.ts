export type Equipment = {
  machineId: string
  displayName: string
  equipmentType: string
}

export type EquipmentOverview = Equipment & {
  latestReading: MeasurementBatch | null
  activeIncidentCount: number
}

export type LiveMeasurementEvent = {
  measurement: MeasurementBatch
  activeIncidentCount: number
}

export type MetricValue = string | number | boolean

export type Metric = {
  value: MetricValue
  unit?: string | null
}

export type MeasurementBatch = {
  id: string
  machineId: string
  sequenceNumber: number
  measuredAt: string
  receivedAt: string
  measurements: Record<string, Metric>
}

export type IncidentRule = {
  id: string
  name: string
  metricKey: string
  operator: string
  thresholdValue: number
  unit?: string | null
  severity: string
  /** Seconds the value must stay outside the limit before an incident opens. */
  alarmDelaySeconds: number
  /** Seconds the value must stay back in range before the incident resolves. */
  clearDelaySeconds: number
  /** How far back inside the limit the value must go to count as back in range. */
  deadband: number
}

export type Alert = Incident & {
  machineId: string
  machineDisplayName: string
}

export type StreamState = 'connecting' | 'connected' | 'reconnecting'

export type Incident = {
  id: string
  ruleName: string
  metricKey: string
  operator: string
  thresholdValue: number
  unit?: string | null
  severity: string
  status: 'ACTIVE' | 'RESOLVED'
  triggerValue: number
  latestValue: number
  /** Worst value while the incident was active. */
  peakValue: number
  /** First reading outside the limit, before the alarm delay passed. */
  conditionStartedAt: string
  openedAt: string
  updatedAt: string
  resolvedAt?: string | null
  acknowledgedAt?: string | null
  acknowledgedBy?: string | null
  acknowledgementComment?: string | null
}

/** One entry of an incident's append-only audit trail. */
export type IncidentEvent = {
  id: string
  eventType: 'OPENED' | 'ACKNOWLEDGED' | 'RESOLVED'
  occurredAt: string
  recordedAt: string
  actor: string
  value?: number | null
  comment?: string | null
}
