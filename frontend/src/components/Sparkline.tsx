/** A small trend line without axes. `values` are oldest first. */
export default function Sparkline({ values, className = 'sparkline' }: { values: number[]; className?: string }) {
  if (values.length < 2) return <svg className={className} aria-hidden="true" />

  const width = 72
  const height = 26
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * (width - 2) + 1
      const y = height - 2 - ((value - min) / span) * (height - 4)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg className={className} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline points={points} />
    </svg>
  )
}
