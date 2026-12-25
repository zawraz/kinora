import { placeTrend, type TrendLevel, type TrendPoint } from '../lib/trend'

/** Many points are drawn smaller, so that they stay apart: past the first number, and past the second. */
const CROWDED = [8, 26] as const
/** Past this many the dots of a large graph are one drawing instead of an element each, which would slow the page down. */
const DENSE = 100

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
  isLarge = false,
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
  /** For a page about this one graph: taller, with short numbers beside it and each date right under its dot. */
  isLarge?: boolean
}) {
  if (points.length === 0) return null
  const { topOf, marks } = placeTrend(points, levels, every)
  const dot =
    points.length > CROWDED[1] ? 'size-1.5' : points.length > CROWDED[0] ? 'size-2 ring-2 ring-white' : 'size-2.5 ring-2 ring-white'

  const isDense = isLarge && points.length > DENSE
  const path = marks.map(({ left, top, isJoined }) => `${isJoined ? 'L' : 'M'}${left} ${top}`).join('')

  return (
    <figure
      role="img"
      aria-label={label}
      className={`mt-auto grid pt-5 ${isLarge ? 'grid-cols-[auto_1fr]' : 'grid-cols-[minmax(4.75rem,auto)_1fr]'}`}
    >
      <div className={`relative whitespace-nowrap ${isLarge ? 'pr-3 tabular-nums' : 'pr-2'}`}>
        {levels.map((level) => (
          <span key={level.value}>
            {/* Makes the column as wide as its longest name. */}
            <span className="invisible block h-0 overflow-hidden">{level.label}</span>
            <span className={`absolute -translate-y-1/2 leading-none ${isLarge ? 'right-3' : 'left-0'}`} style={{ top: `${topOf(level.value)}%` }}>
              {level.label}
            </span>
          </span>
        ))}
      </div>
      <div className={`relative ${isLarge ? 'h-64 lg:h-88' : 'h-32'}`}>
        {levels.map(({ value }) => (
          <div key={value} className="absolute inset-x-0 h-px bg-grid" style={{ top: `${topOf(value)}%` }} />
        ))}
        <div className={`absolute inset-y-0 left-3 ${isLarge ? 'right-8' : 'right-3'}`}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {isDense && (
              <>
                <path d={path} fill="none" strokeLinejoin="round" className="stroke-ink stroke-[1.5]" vectorEffect="non-scaling-stroke" />
                {/* Lines without a length, whose round ends are the dots. */}
                <path
                  d={marks.map(({ left, top }) => `M${left} ${top}h0`).join('')}
                  strokeLinecap="round"
                  className="stroke-ink stroke-4"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
            {marks.map(
              ({ left, top, isJoined }, index) =>
                isJoined &&
                !isDense && (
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
          {marks.map(({ left, top }, index) => {
            const isLast = index === marks.length - 1
            return (
              (isLast || !isDense) && (
                <span
                  key={index}
                  data-dot
                  className={`absolute -translate-1/2 rounded-full bg-ink ${isLast ? 'size-4 ring-2 ring-white' : dot}`}
                  style={{ left: `${left}%`, top: `${top}%` }}
                />
              )
            )
          })}
        </div>
      </div>
      <figcaption
        className={`col-start-2 flex pt-4 ${points.length === 1 ? 'justify-center' : 'justify-between'} ${isLarge ? 'mr-8 ml-3 whitespace-nowrap' : ''}`}
      >
        <span className={isLarge && points.length > 1 ? '-translate-x-1/2' : ''}>{from}</span>
        {points.length > 1 && <span className={isLarge ? 'translate-x-1/2' : ''}>{to}</span>}
      </figcaption>
    </figure>
  )
}
