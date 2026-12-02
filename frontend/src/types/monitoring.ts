export type Equipment = {
  machineId: string
  displayName: string
  equipmentType: string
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
