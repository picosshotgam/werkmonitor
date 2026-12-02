import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import type { MeasurementBatch } from '../types/monitoring'
import { formatLabel, formatTimeOnly } from '../utils/formatters'
import './MeasurementTrendChart.css'

echarts.use([LineChart, GridComponent, TooltipComponent, SVGRenderer])

type MeasurementTrendChartProps = {
  readings: MeasurementBatch[]
  metricKeys: string[]
  selectedMetricKey: string
  onMetricChange: (metricKey: string) => void
}

export default function MeasurementTrendChart({
  readings,
  metricKeys,
  selectedMetricKey,
  onMetricChange,
}: MeasurementTrendChartProps) {
  const elementRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.EChartsType | null>(null)
  const unit = readings.find((reading) => reading.measurements[selectedMetricKey]?.unit)
    ?.measurements[selectedMetricKey]?.unit

  useEffect(() => {
    const element = elementRef.current
    if (!element) return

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

    if (!selectedMetricKey) {
      chart.clear()
      return
    }

    const chronologicalReadings = [...readings].reverse()
    const values = chronologicalReadings.map((reading) => {
      const value = reading.measurements[selectedMetricKey]?.value
      return typeof value === 'number' && Number.isFinite(value) ? value : null
    })

    if (!values.some((value) => value !== null)) {
      chart.clear()
      return
    }

    chart.setOption(
      {
        animation: false,
        grid: { left: 55, right: 18, top: 16, bottom: 34 },
        tooltip: {
          trigger: 'item',
          valueFormatter: (value: unknown) => `${value}${unit ? ` ${unit}` : ''}`,
        },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: chronologicalReadings.map((reading) => formatTimeOnly(reading.measuredAt)),
          axisTick: { show: false },
          axisLine: { lineStyle: { color: '#aeb7bf' } },
          axisLabel: { color: '#66727d', fontSize: 10, hideOverlap: true },
        },
        yAxis: {
          type: 'value',
          scale: true,
          name: unit ?? '',
          nameTextStyle: { color: '#66727d', fontSize: 10 },
          axisLabel: { color: '#66727d', fontSize: 10 },
          splitLine: { lineStyle: { color: '#dfe3e7', type: 'dashed' } },
        },
        series: [
          {
            type: 'line',
            name: formatLabel(selectedMetricKey),
            data: values,
            connectNulls: false,
            showSymbol: true,
            symbol: 'circle',
            symbolSize: 5,
            lineStyle: { color: '#428bca', width: 2 },
            itemStyle: { color: '#357ebd', borderColor: '#ffffff', borderWidth: 1 },
            areaStyle: { color: 'rgba(66, 139, 202, 0.08)' },
          },
        ],
      },
      { notMerge: true, lazyUpdate: true },
    )
  }, [readings, selectedMetricKey, unit])

  return (
    <section className="panel trend-panel" aria-labelledby="trend-title">
      <div className="panel-heading trend-heading">
        <div>
          <h2 id="trend-title">Measurement trend</h2>
          <p>Numeric readings across the latest {readings.length || 12} samples</p>
        </div>
        <label className="trend-select">
          <span>Metric</span>
          <select
            value={selectedMetricKey}
            onChange={(event) => onMetricChange(event.target.value)}
            disabled={metricKeys.length === 0}
          >
            {metricKeys.length === 0 ? (
              <option value="">No numeric metrics</option>
            ) : (
              metricKeys.map((key) => (
                <option value={key} key={key}>
                  {formatLabel(key)}
                </option>
              ))
            )}
          </select>
        </label>
      </div>
      <div className="trend-chart-wrap">
        {metricKeys.length === 0 && (
          <div className="trend-empty">No numeric measurements are available to chart.</div>
        )}
        <div
          ref={elementRef}
          className="trend-chart"
          role="img"
          aria-label={selectedMetricKey ? `${formatLabel(selectedMetricKey)} trend chart` : 'No numeric trend data'}
        />
      </div>
    </section>
  )
}
