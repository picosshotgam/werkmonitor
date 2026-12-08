type PagerProps = {
  page: number
  pageSize: number
  total: number
  /** What is counted, e.g. "alerts". */
  noun: string
  onPageChange: (page: number) => void
}

/** "‹ Previous · Page 2 of 5 · 83 alerts · Next ›"; nothing when everything fits on one page. */
export default function Pager({ page, pageSize, total, noun, onPageChange }: PagerProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  if (pageCount <= 1) return null

  return (
    <nav className="pager" aria-label={`Pages of ${noun}`}>
      <button type="button" className="button button-small" disabled={page <= 0} onClick={() => onPageChange(page - 1)}>
        ‹ Previous
      </button>
      <span className="pager-status">
        Page {Math.min(page, pageCount - 1) + 1} of {pageCount} · {total} {noun}
      </span>
      <button
        type="button"
        className="button button-small"
        disabled={page >= pageCount - 1}
        onClick={() => onPageChange(page + 1)}
      >
        Next ›
      </button>
    </nav>
  )
}
