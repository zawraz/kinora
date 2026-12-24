import { placeTrend, type TrendLevel, type TrendPoint } from '../lib/trend'

/** Many points are drawn smaller, so that they stay apart: past the first number, and past the second. */
const CROWDED = [8, 26] as const

/**
 * One value over time: dots, straight lines between them, and the possible answers or round numbers
 * named beside it, the higher ones on top. `from` and `to` are the only dates, under its two ends.
 */
export function TrendChart({
  label,
  points,
  levels,
  every,
  from,
  to,
}: {
  /** What a screen reader says instead of the graph. */
  label: string
  /** Oldest first. */
  points: TrendPoint[]
  /** The lines across it; at least two. */
  levels: TrendLevel[]
  /** How many days apart the entries come; the line breaks where one is missing. Leave it out when they are irregular. */
  every?: number
  from: string
  to: string
}) {
  if (points.length === 0) return null
  const { topOf, marks } = placeTrend(points, levels, every)
  const dot =
    points.length > CROWDED[1] ? 'size-1.5' : points.length > CROWDED[0] ? 'size-2 ring-2 ring-white' : 'size-2.5 ring-2 ring-white'

  return (
    <figure role="img" aria-label={label} className="mt-auto grid grid-cols-[minmax(4.75rem,auto)_1fr] pt-5">
      <div className="relative pr-2 whitespace-nowrap">
        {levels.map((level) => (
          <span key={level.value}>
            {/* Makes the column as wide as its longest name. */}
            <span className="invisible block h-0 overflow-hidden">{level.label}</span>
            <span className="absolute left-0 -translate-y-1/2 leading-none" style={{ top: `${topOf(level.value)}%` }}>
              {level.label}
            </span>
          </span>
        ))}
      </div>
      <div className="relative h-32">
        {levels.map(({ value }) => (
          <div key={value} className="absolute inset-x-0 h-px bg-grid" style={{ top: `${topOf(value)}%` }} />
        ))}
        <div className="absolute inset-y-0 right-3 left-3">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {marks.map(
              ({ left, top, isJoined }, index) =>
                isJoined && (
                  <line
                    key={index}
                    x1={marks[index - 1]!.left}
                    y1={marks[index - 1]!.top}
                    x2={left}
                    y2={top}
                    className="stroke-ink stroke-2"
                    vectorEffect="non-scaling-stroke"
                  />
                ),
            )}
          </svg>
          {marks.map(({ left, top }, index) => (
            <span
              key={index}
              data-dot
              className={`absolute -translate-1/2 rounded-full bg-ink ${index === marks.length - 1 ? 'size-4 ring-2 ring-white' : dot}`}
              style={{ left: `${left}%`, top: `${top}%` }}
            />
          ))}
        </div>
      </div>
      <figcaption className={`col-start-2 flex pt-4 ${points.length === 1 ? 'justify-center' : 'justify-between'}`}>
        <span>{from}</span>
        {points.length > 1 && <span>{to}</span>}
      </figcaption>
    </figure>
  )
}
