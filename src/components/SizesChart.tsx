import { useTranslation } from 'react-i18next'
import { currentLanguage } from '../i18n'
import { formatPastDay, formatShortPastDay } from '../lib/dates'
import { formatNumber } from '../lib/progress'
import { MEASURE_COLORS, sizeText, type placeSizes } from '../lib/sizes'
import { useToday } from '../lib/useToday'

/** Many points on a line are drawn smaller, so that they stay apart. */
const CROWDED = 16
/** Past this many they run into each other. Their outlines would then cut the line up, so they share one with it. */
const DENSE = 60

/** A line in its colour with a black outline, on which the light ones show too. */
function Outlined({ d, color, width }: { d: string; color: string; width: number }) {
  return (
    <>
      <path d={d} stroke="#111111" strokeWidth={width + 2} vectorEffect="non-scaling-stroke" />
      <path d={d} stroke={color} strokeWidth={width} vectorEffect="non-scaling-stroke" />
    </>
  )
}

type Mark = { left: number; top: number }
/** Lines without a length, whose round ends are dots: a whole graph of them is a few elements only. */
const dotsOf = (marks: Mark[]) => marks.map(({ left, top }) => `M${left} ${top}h0`).join('')

function Dots({ marks, color, size }: { marks: Mark[]; color: string; size: number }) {
  const d = dotsOf(marks)
  return (
    <>
      <path d={d} stroke="#111111" strokeWidth={size} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <path d={d} stroke={color} strokeWidth={size - 4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </>
  )
}

/**
 * Several measurements laid over each other: how much each has changed since its own first one, so
 * that all the lines begin at one point. The box beside that point has the real first ones, and the
 * names at the ends the last ones. Where there is very little room, the box is above the graph.
 */
export function SizesChart({ from, to, zero, lines }: NonNullable<ReturnType<typeof placeSizes>>) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const label = t('sizes.graph', {
    from: formatPastDay(from, now, language),
    to: formatPastDay(to, now, language),
    changes: lines
      .map(({ measure, first, last }) =>
        t(first.day > from ? 'sizes.changeFrom' : 'sizes.change', {
          name: t(`sizes.names.${measure}`),
          first: sizeText(first.cm, language),
          last: sizeText(last.cm, language),
          date: formatPastDay(first.day, now, language),
        }),
      )
      .join(', '),
  })

  return (
    <div className="@container">
      <figure role="img" aria-label={label} className="pt-2 [--box:0rem] @min-[17rem]:[--box:7.125rem] @min-[28rem]:[--box:10rem]">
        <div className="relative @min-[17rem]:h-88 @min-[28rem]:h-104">
          <div
            className="mb-4 border-2 border-ink bg-white p-1 text-xs leading-[1.0625rem] @max-[17rem]:text-sm @max-[17rem]:columns-2 @min-[17rem]:absolute @min-[17rem]:left-0 @min-[17rem]:w-26 @min-[17rem]:-translate-y-1/2 @min-[28rem]:w-36 @min-[28rem]:px-2 @min-[28rem]:text-base @min-[28rem]:leading-[1.375rem]"
            // As high as the common point, but never out of the graph: it has up to seven lines.
            style={{ top: `clamp(${BOX_HALF}, ${zero}%, 100% - ${BOX_HALF})` }}
          >
            {lines.map(({ measure, first }) => (
              <span key={measure} className="flex justify-between gap-1">
                <span>{t(`sizes.names.${measure}`)}</span>
                <strong>{formatNumber(first.cm, language)}</strong>
              </span>
            ))}
          </div>
          <div className="relative mr-24 @min-[28rem]:mr-25 ml-(--box) h-88 @max-[17rem]:ml-2 @min-[17rem]:h-full">
            <div className="absolute inset-x-0 h-px bg-grid" style={{ top: `${zero}%` }} />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" strokeLinejoin="round" className="absolute inset-0 size-full overflow-visible">
              {/* From the last dot of a measure that others were measured after, to its name: thin, as it is no value. */}
              {lines.map(({ measure, marks }) => {
                const { left, top } = marks.at(-1)!
                return left < 100 && <path key={measure} d={`M${left} ${top}H100`} className="stroke-grid" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              })}
              {lines.map(({ measure, marks, path }) => (
                <g key={measure} data-line={measure}>
                  {marks.length > DENSE && <path d={dotsOf(marks)} stroke="#111111" strokeWidth={8} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
                  <Outlined d={path} color={MEASURE_COLORS[measure]} width={3} />
                  {marks.length > DENSE && <path d={dotsOf(marks)} stroke={MEASURE_COLORS[measure]} strokeWidth={5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
                </g>
              ))}
              {lines.map(
                ({ measure, marks }) =>
                  marks.length <= DENSE && (
                    <g key={measure} data-dots={measure}>
                      <Dots
                        marks={marks.slice(0, -1).filter(({ left }) => left > 0)}
                        color={MEASURE_COLORS[measure]}
                        size={marks.length > CROWDED ? 8 : 10}
                      />
                    </g>
                  ),
              )}
              <Dots marks={[{ left: 0, top: zero }]} color="#111111" size={10} />
              {lines.map(({ measure, marks }) => (
                <g key={measure} data-last={measure}>
                  <Dots marks={marks.slice(-1)} color={MEASURE_COLORS[measure]} size={16} />
                </g>
              ))}
            </svg>
            <svg viewBox="0 0 28 100" preserveAspectRatio="none" fill="none" className="absolute inset-y-0 left-full h-full w-7 overflow-visible">
              {lines.map(({ measure, marks, labelTop }) => (
                <Outlined key={measure} d={`M9 ${marks.at(-1)!.top}L24 ${labelTop}`} color={MEASURE_COLORS[measure]} width={3} />
              ))}
            </svg>
            {lines.map(({ measure, last, labelTop }) => (
              <span
                key={measure}
                data-label={measure}
                className="absolute left-full -translate-y-1/2 pl-7 text-sm leading-[1.0625rem] whitespace-nowrap @min-[28rem]:text-base @min-[28rem]:leading-5"
                style={{ top: `${labelTop}%` }}
              >
                {t(`sizes.names.${measure}`)}
                <strong className="block">{sizeText(last.cm, language)}</strong>
              </span>
            ))}
          </div>
        </div>
        {/* Each date is under its dot, and moved apart from the other. */}
        <figcaption className="mr-24 @min-[28rem]:mr-25 ml-(--box) flex justify-between pt-2 whitespace-nowrap @max-[17rem]:ml-2">
          <span className="@min-[17rem]:-translate-x-3/4 @min-[28rem]:-translate-x-1/2">{formatShortPastDay(from, now, language)}</span>
          <span className="translate-x-1/4 @min-[28rem]:translate-x-1/2">{formatShortPastDay(to, now, language)}</span>
        </figcaption>
      </figure>
    </div>
  )
}

/** Half the height of the box with all seven in it, at the larger of its two sizes. */
const BOX_HALF = '5.25rem'
