import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { effortsOf, LEVELS, type Level, type Part } from '../../convex/model/endurance'
import { LEVEL_COLORS, partsInWords } from '../lib/endurance'

const HEIGHTS: Record<Level, string> = { easy: 'h-2/5', threshold: 'h-[70%]', mas: 'h-full' }

/**
 * The parts of an endurance training as blocks: the wider the longer, the taller the harder, with low
 * white ones for the rests. While it is being done, `at` is the effort or the rest after it that is
 * on: an arrow stands over it, which needs room above, and what is before it is black.
 */
export function EffortBlocks({
  parts,
  at,
  label,
  className = 'h-24',
}: {
  parts: Part[]
  at?: { place: number; isResting: boolean }
  /** What it shows, for screen readers, when that isn't only the parts. */
  label?: string
  /** Its height. */
  className?: string
}) {
  const { t } = useTranslation()
  const efforts = effortsOf(parts)
  const blocks = efforts.flatMap(({ level, seconds, rest }, place) => [
    { place, isRest: false, seconds, look: efforts.length === 1 ? 'h-full' : HEIGHTS[level], color: LEVEL_COLORS[level] },
    ...(rest ? [{ place, isRest: true, seconds: rest.seconds, look: 'h-1/6', color: 'bg-white' }] : []),
  ])
  return (
    <div
      role="img"
      aria-label={label ?? t('endurance.blocks', { parts: partsInWords(parts, t) })}
      className={`flex items-end gap-0.5 border-b-3 border-ink ${className}`}
    >
      {blocks.map(({ place, isRest, seconds, look, color }) => {
        const isOn = at?.place === place && at.isResting === isRest
        const isDone = !!at && !isOn && (place < at.place || (place === at.place && !isRest))
        return (
          <span
            key={`${place}${isRest ? '-rest' : ''}`}
            className={`relative min-w-0 basis-0 border-2 border-b-0 border-ink ${look} ${isDone ? 'bg-ink' : color}`}
            style={{ flexGrow: seconds }}
          >
            {isOn && <ChevronDown strokeWidth={4} className="absolute -top-7 left-1/2 size-6 -translate-x-1/2" />}
          </span>
        )
      })}
    </div>
  )
}

/** What the colours of the blocks mean. The parts say it in words, so screen readers skip it. */
export function EffortLegend() {
  const { t } = useTranslation()
  return (
    <ul aria-hidden className="flex flex-wrap gap-x-4 gap-y-1 font-semibold">
      {[...LEVELS.map((level) => ({ color: LEVEL_COLORS[level], name: t(`endurance.levels.${level}`) })), { color: 'bg-white', name: t('endurance.rest') }].map(
        ({ color, name }) => (
          <li key={name} className="flex items-center gap-1.5">
            <span className={`h-3.5 w-6.5 flex-none border-2 border-ink ${color}`} />
            {name}
          </li>
        ),
      )}
    </ul>
  )
}
