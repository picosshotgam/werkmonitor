import { useEffect, useMemo, useRef } from 'react'
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import type { IncidentRule, MeasurementBatch } from '../types/monitoring'
import { formatClockTime, formatLabel, formatMetricValue, formatValueWithUnit } from '../utils/formatters'
import { alarmBounds, numericValue } from '../utils/metrics'
import './MeasurementTrendChart.css'

echarts.use([LineChart, GridComponent, TooltipComponent, MarkLineComponent, SVGRenderer])

const SERIES_COLOR = '#1f6fa3'
const LIMIT_COLOR = '#b45f06'
const AXIS_TEXT = '#5d6b77'

type MeasurementTrendChartProps = {
  /** Newest first. */
  readings: MeasurementBatch[]
  rules: IncidentRule[]
  metricKeys: string[]
  selectedMetricKey: string
  onMetricChange: (metricKey: string) => void
  isLoading: boolean
}

export default function MeasurementTrendChart({
  readings,
  rules,
  metricKeys,
  selectedMetricKey,
  onMetricChange,
  isLoading,
}: MeasurementTrendChartProps) {
  const elementRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.EChartsType | null>(null)
  const unit = readings.find((reading) => reading.measurements[selectedMetricKey]?.unit)
    ?.measurements[selectedMetricKey]?.unit ?? null
  // Limit lines for the current reading; a deviation alarm draws setpoint ± the allowed deviation.
  const latestMeasurements = readings[0]?.measurements
  const limits = useMemo(() => {
    const { low, high } = alarmBounds(rules, selectedMetricKey, latestMeasurements)
    return [low, high].filter((value): value is number => value !== undefined)
  }, [rules, selectedMetricKey, latestMeasurements])
  const points = useMemo(() => [...readings]
    .reverse()
    .map((reading) => [new Date(reading.measuredAt).getTime(), numericValue(reading.measurements[selectedMetricKey])] as const)
    .filter((point): point is readonly [number, number] => point[1] !== null), [readings, selectedMetricKey])
  const hasData = points.length > 0
  const spanMinutes = hasData ? Math.max(1, Math.round((points[points.length - 1][0] - points[0][0]) / 60_000)) : 0

  useEffect(() => {
    const element = elementRef.current
    if (!element) return undefined

    const chart = echarts.init(element, undefined, { renderer: 'svg' })
    chartRef.current = chart
    const resizeObserver = new ResizeObserver(() => chart.resize())
    resizeObserver.observe(element)

    return () => {
      resizeObserver.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    if (!hasData) {
      chart.clear()
      return
    }

    // Keep the alarm limits inside the visible range so the reader can see the margin.
    const values = [...points.map(([, value]) => value), ...limits]
    const min = Math.min(...values)
    const max = Math.max(...values)
    const padding = Math.max((max - min) * 0.12, 0.5)

    chart.setOption(
      {
        animation: false,
        grid: { left: 52, right: 20, top: 18, bottom: 30 },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: '#8996a1', type: 'solid' } },
          formatter: (params: unknown) => {
            const [first] = params as { value: [number, number] }[]
            if (!first) return ''
            return `${formatClockTime(first.value[0])}<br/><strong>${formatValueWithUnit(first.value[1], unit)}</strong>`
          },
        },
        xAxis: {
          type: 'time',
          axisTick: { show: false },
          axisLine: { lineStyle: { color: '#b6c0c8' } },
          axisLabel: { color: AXIS_TEXT, fontSize: 11, hideOverlap: true, formatter: '{HH}:{mm}:{ss}' },
          splitLine: { show: true, lineStyle: { color: '#e6eaee' } },
        },
        yAxis: {
          type: 'value',
          min: Math.floor((min - padding) * 10) / 10,
          max: Math.ceil((max + padding) * 10) / 10,
          axisLabel: { color: AXIS_TEXT, fontSize: 11, formatter: (value: number) => formatMetricValue(value) },
          splitLine: { lineStyle: { color: '#e6eaee' } },
        },
        series: [
          {
            type: 'line',
            name: formatLabel(selectedMetricKey),
            data: points,
            showSymbol: false,
            symbolSize: 8,
            lineStyle: { color: SERIES_COLOR, width: 2 },
            itemStyle: { color: SERIES_COLOR, borderColor: '#ffffff', borderWidth: 2 },
            areaStyle: { color: 'rgba(31, 111, 163, 0.07)' },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { color: LIMIT_COLOR, type: 'dashed', width: 1.5 },
              label: {
                position: 'insideEndTop',
                color: LIMIT_COLOR,
                fontSize: 11,
                formatter: (param: { value: number }) => formatValueWithUnit(param.value, unit),
              },
              data: limits.map((value) => ({ yAxis: value })),
            },
          },
        ],
      },
      { notMerge: true, lazyUpdate: true },
    )
  }, [hasData, limits, points, selectedMetricKey, unit])

  const latest = hasData ? points[points.length - 1][1] : null

  return (
    <section className="panel trend-panel" aria-labelledby="trend-title">
      <header className="panel-header">
        <h2 id="trend-title">{selectedMetricKey ? `${formatLabel(selectedMetricKey)} trend` : 'Trend'}</h2>
        <label className="trend-select">
          <span className="visually-hidden">Metric</span>
          <select
            value={selectedMetricKey}
            onChange={(event) => onMetricChange(event.target.value)}
            disabled={metricKeys.length === 0}
          >
            {metricKeys.length === 0
              ? <option value="">No numeric metrics</option>
              : metricKeys.map((key) => <option value={key} key={key}>{formatLabel(key)}</option>)}
          </select>
        </label>
      </header>

      <div className="trend-meta">
        <span>{hasData ? `Last ${points.length} readings · about ${spanMinutes} min` : 'No readings yet'}</span>
        <span className="trend-legend">
          <span className="legend-item"><span className="legend-line" aria-hidden="true" />{selectedMetricKey ? formatLabel(selectedMetricKey) : 'Value'}</span>
          {limits.length > 0 && (
            <span className="legend-item"><span className="legend-line legend-line-limit" aria-hidden="true" />Alarm limit</span>
          )}
        </span>
        {latest !== null && <strong className="trend-latest">{formatValueWithUnit(latest, unit)}</strong>}
      </div>

      <div className="trend-chart-wrap">
        {!hasData && (
          <div className="trend-empty">{isLoading ? 'Loading readings…' : 'No numeric readings are available to chart.'}</div>
        )}
        <div
          ref={elementRef}
          className="trend-chart"
          role="img"
          aria-label={selectedMetricKey ? `${formatLabel(selectedMetricKey)} over the last ${points.length} readings` : 'No trend data'}
        />
      </div>
    </section>
  )
}
