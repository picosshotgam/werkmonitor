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
}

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
  openedAt: string
  updatedAt: string
  resolvedAt?: string | null
}
