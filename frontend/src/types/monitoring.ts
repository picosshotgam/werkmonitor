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
  /**
   * GREATER_THAN, LESS_THAN, DEVIATES_FROM (value minus `referenceMetricKey`, outside ± threshold).
   * With a `referenceMetricKey`, GREATER_THAN / LESS_THAN compare value minus reference (e.g. > +1.5, < -3.0)
   * or EQUALS (the metric has `matchValue`, e.g. powerSource BATTERY, for longer than the alarm delay).
   */
  operator: string
  referenceMetricKey?: string | null
  matchValue?: string | null
  thresholdValue: number
  unit?: string | null
  severity: string
  /** The rule applies only while this metric meets the condition, e.g. controlMode = AIR. */
  conditionMetricKey?: string | null
  /** EQUALS (text), LESS_THAN or AT_LEAST (number, e.g. setpoint below 37). */
  conditionOperator?: string | null
  conditionValue?: string | null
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
  /** For DEVIATES_FROM: the values are differences from this metric (e.g. −0.8 °C from the setpoint). */
  referenceMetricKey?: string | null
  /** For EQUALS: the alarm state; the values are then 1 (in that state) or 0. */
  matchValue?: string | null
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
  /** 0 not notified yet, 1 first contacts notified, 2 escalated (not acknowledged in time). */
  notificationLevel: number
}

/** One entry of an incident's append-only audit trail. */
export type IncidentEvent = {
  id: string
  eventType: 'OPENED' | 'ACKNOWLEDGED' | 'RESOLVED' | 'NOTIFIED' | 'ESCALATED'
  occurredAt: string
  recordedAt: string
  actor: string
  value?: number | null
  comment?: string | null
}

/** Counters like a ULT freezer's own status screen; "since reset" counts from `since`. */
export type EquipmentStatistics = {
  machineId: string
  /** The last reset, or null if the counters were never reset (then all stored readings count). */
  since: string | null
  resetBy: string | null
  resetComment: string | null
  temperature: {
    metricKey: string
    unit: string | null
    minSinceReset: number | null
    maxSinceReset: number | null
    min24h: number | null
    max24h: number | null
  }
  /** Null when the machine reports no door state. */
  door: {
    metricKey: string
    openingCount: number
    lastOpenSeconds: number | null
    averageOpenSeconds: number | null
    longestOpenSeconds: number | null
    currentlyOpen: boolean
    openSince: string | null
  } | null
}
