import { useState, type PointerEvent } from 'react'
import { currentLanguage } from '../i18n'
import { dayTime, formatDay } from '../lib/dates'
import { formatNumber, formatSets, ticksFor, type Exercise, type Point } from '../lib/progress'

/**
 * The best set of each result over time. Positions are percentages, so it fills whatever width it
 * gets; `className` sets the height. A preview has no scale and doesn't react to the pointer.
 */
export function ProgressChart({
  points,
  measure,
  label,
  isPreview = false,
  className = '',
}: {
  points: Point[]
  measure: Exercise['measure']
  label: string
  isPreview?: boolean
  className?: string
}) {
  const [pointed, setPointed] = useState<number | null>(null)
  const language = currentLanguage()
  if (points.length === 0) return null

  const ticks = ticksFor(points.map(({ value }) => value))
  const [low, high] = [ticks[0]!, ticks.at(-1)!]
  const longestTick = ticks.map((tick) => formatNumber(tick, language)).sort((a, b) => b.length - a.length)[0]
  const topOf = (value: number) => ((high - value) / (high - low)) * 100

  const times = points.map(({ result }) => dayTime(result.date))
  const [start, end] = [times[0]!, times.at(-1)!]
  const marks = points.map((point, index) => ({
    ...point,
    left: end === start ? 50 : ((times[index]! - start) / (end - start)) * 100,
    top: topOf(point.value),
  }))
  const last = marks.at(-1)!
  // The results can shrink while the pointer rests on one that is gone.
  const shown = pointed === null ? undefined : marks[pointed]

  const pointAt = ({ clientX, currentTarget }: PointerEvent) => {
    const { left, width } = currentTarget.getBoundingClientRect()
    const x = ((clientX - left) / width) * 100
    const distances = marks.map((mark) => Math.abs(mark.left - x))
    setPointed(distances.indexOf(Math.min(...distances)))
  }

  return (
    <figure role="img" aria-label={label} className="grid grid-cols-[auto_1fr] gap-x-3 pt-8">
      {!isPreview && (
        <div className="relative text-right text-base tabular-nums">
          {/* Makes the column as wide as its longest number. */}
          <span className="invisible">{longestTick}</span>
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${topOf(tick)}%` }}>
              {formatNumber(tick, language)}
            </span>
          ))}
        </div>
      )}
      <div className={`relative col-start-2 ${className}`}>
        {!isPreview &&
          ticks.map((tick) => (
            <div key={tick} className="absolute inset-x-0 h-px bg-grid" style={{ top: `${topOf(tick)}%` }} />
          ))}
        <div
          className="absolute inset-y-0 right-8 left-3 touch-pan-y"
          onPointerMove={isPreview ? undefined : pointAt}
          onPointerDown={isPreview ? undefined : pointAt}
          onPointerLeave={() => setPointed(null)}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <polyline
              points={marks.map(({ left, top }) => `${left},${top}`).join(' ')}
              className="fill-none stroke-action stroke-2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {shown && <div className="absolute inset-y-0 w-px bg-ink" style={{ left: `${shown.left}%` }} />}
          {marks.map((mark) => (
            <div
              key={mark.result.id}
              className={`absolute -translate-1/2 rounded-full bg-action ring-2 ring-white ${mark === shown ? 'size-4' : 'size-2.5'}`}
              style={{ left: `${mark.left}%`, top: `${mark.top}%` }}
            />
          ))}
          {!shown && (
            <span
              className="absolute -translate-x-1/2 -translate-y-[calc(100%+0.625rem)] text-lg leading-none font-bold"
              style={{ left: `${last.left}%`, top: `${last.top}%` }}
            >
              {formatNumber(last.value, language)}
            </span>
          )}
          {shown && (
            <div
              className="pointer-events-none absolute -top-8 z-10 w-max max-w-full rounded-xl bg-ink px-3 py-2 text-base text-white"
              // Slides along with the point, so it never leaves the graph.
              style={{ left: `${shown.left}%`, transform: `translateX(-${shown.left}%)` }}
            >
              <strong>{formatSets(shown.result.sets, measure, language)}</strong>
              <br />
              {formatDay(shown.result.date, language)}
            </div>
          )}
        </div>
      </div>
      <figcaption
        className={`col-start-2 mr-8 ml-3 flex pt-3 text-base ${end === start ? 'justify-center' : 'justify-between'}`}
      >
        {/* Each under its dot, at the ends of the line. */}
        <span className={end === start ? '' : '-translate-x-1/2'}>{formatDay(points[0]!.result.date, language)}</span>
        {end !== start && <span className="translate-x-1/2">{formatDay(points.at(-1)!.result.date, language)}</span>}
      </figcaption>
    </figure>
  )
}
