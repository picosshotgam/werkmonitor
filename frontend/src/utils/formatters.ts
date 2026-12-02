import type { Metric, MetricValue } from '../types/monitoring'

export function formatLabel(value: string) {
  const words = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('en-US')

  return words.replace(/(^|\s)\S/g, (letter) => letter.toLocaleUpperCase('en-US'))
}

export function formatMetricValue(value: MetricValue) {
  if (typeof value === 'number') {
    return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(value)
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'

  const normalized = value.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
  if (!normalized) return '—'
  return normalized.charAt(0).toLocaleUpperCase('en-US') + normalized.slice(1).toLocaleLowerCase('en-US')
}

export function formatMetric(metric: Metric | undefined) {
  if (!metric) return '—'
  const value = formatMetricValue(metric.value)
  return metric.unit ? `${value} ${metric.unit}` : value
}

export function formatTimestamp(value: string | undefined) {
  if (!value) return '—'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function formatTimeOnly(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}
