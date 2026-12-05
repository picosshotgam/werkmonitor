import type { EquipmentOverview, MeasurementBatch } from '../types/monitoring'
import { compareMetricKeys } from './metrics'

/**
 * Builds a CSV file the way German spreadsheet software expects it: semicolon-separated,
 * decimal comma, and a UTF-8 byte order mark so units such as °C display correctly.
 */
export function buildReadingsCsv(readings: MeasurementBatch[]) {
  const keys = [...new Set(readings.flatMap((reading) => Object.keys(reading.measurements)))]
    .sort(compareMetricKeys)
  const units = new Map<string, string>()
  for (const reading of readings) {
    for (const key of keys) {
      const unit = reading.measurements[key]?.unit
      if (unit && !units.has(key)) units.set(key, unit)
    }
  }

  const header = [
    'measured_at_utc',
    'received_at_utc',
    'sequence_number',
    ...keys.map((key) => (units.has(key) ? `${key} (${units.get(key)})` : key)),
  ]
  const rows = [...readings]
    .sort((first, second) => new Date(first.measuredAt).getTime() - new Date(second.measuredAt).getTime())
    .map((reading) => [
      reading.measuredAt,
      reading.receivedAt,
      String(reading.sequenceNumber),
      ...keys.map((key) => {
        const value = reading.measurements[key]?.value
        if (value === undefined) return ''
        if (typeof value === 'number') return String(value).replace('.', ',')
        return String(value)
      }),
    ])

  return `﻿${[header, ...rows].map((row) => row.map(escapeCell).join(';')).join('\r\n')}\r\n`
}

function escapeCell(value: string) {
  return /[;"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function downloadReadingsCsv(machine: EquipmentOverview, readings: MeasurementBatch[]) {
  const stamp = new Date().toISOString().slice(0, 16).replace(':', '-')
  const blob = new Blob([buildReadingsCsv(readings)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `werkmonitor_${machine.machineId}_${stamp}.csv`
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
