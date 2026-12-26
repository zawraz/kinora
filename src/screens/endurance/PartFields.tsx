import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  LEVELS,
  MAX_INTERVALS,
  MAX_PART_SECONDS,
  MAX_PULSE,
  MAX_REST_SECONDS,
  MIN_PULSE,
  type Part,
} from '../../../convex/model/endurance'
import { Alert } from '../../components/Alert'
import { LevelMark } from '../../components/EnduranceFacts'
import { Options } from '../../components/Options'
import { Ruler, type Scale } from '../../components/Ruler'
import { restingAt } from '../../lib/endurance'
import { isPulseWrong, secondsOf, type PartDraft } from '../../lib/partDrafts'
import { ENDURANCE_ICONS } from '../../lib/quantityIcons'

const COUNT: Scale = { step: 1, gap: 30, labelEvery: 1, longEvery: 1, min: 1, max: MAX_INTERVALS }
const MINUTES: Scale = { step: 1, gap: 18, labelEvery: 5, longEvery: 5, min: 0.25, max: MAX_PART_SECONDS / 60 }
/** For what is only a few minutes long, down to a quarter of one. */
const SHORT_MINUTES: Scale = { step: 0.5, gap: 26, labelEvery: 1, longEvery: 1, min: 0.25, max: MAX_REST_SECONDS / 60 }
const PULSE: Scale = { step: 1, gap: 12, labelEvery: 5, longEvery: 5, min: MIN_PULSE, max: MAX_PULSE }

// How long each kind of part usually is, for the first one.
const USUAL_SECONDS = { warmUp: 600, steady: 1800, intervals: 360, coolDown: 600 }
const USUAL_COUNT = 5
const USUAL_REST = 120

/** A length in minutes on a ruler; whole seconds outside it. */
function MinutesRuler({
  name,
  label,
  scale,
  seconds,
  last,
  planned,
  onChange,
}: {
  name: string
  label: string
  scale: Scale
  seconds: number | null
  last: number | undefined
  /** Where it rests without a last time. */
  planned: number
  onChange: (seconds: number | null) => void
}) {
  const { t } = useTranslation()
  const minutes = (each: number) => Number((each / 60).toFixed(2))
  return (
    <Ruler
      name={name}
      label={label}
      icon={ENDURANCE_ICONS.time}
      unit="min"
      rulerLabel={t('workout.ruler', { what: label })}
      scale={scale}
      start={seconds === null ? undefined : minutes(seconds)}
      rest={minutes(restingAt({ what: 'seconds', last, planned }))}
      last={last === undefined ? undefined : minutes(last)}
      lastLabel={t('workout.lastTime')}
      onChange={(value) => onChange(value === null ? null : Math.round(value * 60))}
    />
  )
}

/** Everything about one part, set with rulers that rest at the last time and mark it. */
export function PartFields({
  draft,
  last,
  isUnfinished,
  isNarrow = false,
  onChange,
}: {
  draft: PartDraft
  /** The same part of the last time. */
  last: Part | undefined
  /** Whether it was to be saved with something missing. */
  isUnfinished: boolean
  /** One ruler under another also on a computer. */
  isNarrow?: boolean
  onChange: (fields: Partial<PartDraft>) => void
}) {
  const { t } = useTranslation()
  const { role, level, isIntervals, from, to, count, restSeconds, rest } = draft
  const shape = role !== 'main' ? role : isIntervals ? 'intervals' : 'steady'
  const grid = `grid gap-4 ${isNarrow ? '' : 'md:grid-cols-2'}`
  // What someone's pulse was at another level says nothing about this one.
  const lastPulse = last?.level === level ? last.pulse : undefined
  const time = t('endurance.quantities.time')
  const pulseRuler = (which: 'from' | 'to') => {
    const name = t(which === 'from' ? 'endurance.pulseFrom' : 'endurance.pulseTo')
    const label = `${t('endurance.quantities.pulse')}, ${name.toLowerCase()}`
    const lowest = which === 'to' ? (from ?? 0) : 0
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <span aria-hidden className="font-semibold">
          {name}
        </span>
        <Ruler
          name={which}
          label={label}
          icon={ENDURANCE_ICONS.pulse}
          unit="bpm"
          rulerLabel={t('workout.ruler', { what: label })}
          scale={PULSE}
          start={draft[which] ?? undefined}
          rest={Math.max(lowest, restingAt({ what: 'pulse', level, last: lastPulse?.[which] }))}
          last={lastPulse?.[which]}
          lastLabel={t('workout.lastTime')}
          isWhole
          isOptional={(which === 'from' ? to : from) === null}
          onChange={(value) => onChange({ [which]: value })}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {isUnfinished && <Alert>{t('endurance.unfinished')}</Alert>}
      {/* Another shape has rulers of its own. */}
      <div key={shape} className={isIntervals ? grid : ''}>
        {isIntervals && (
          <Ruler
            name="count"
            label={t('endurance.quantities.count')}
            icon={ENDURANCE_ICONS.count}
            unit={t('endurance.times', { count: count ?? last?.intervals?.count ?? USUAL_COUNT })}
            rulerLabel={t('workout.ruler', { what: t('endurance.quantities.count') })}
            scale={COUNT}
            start={count ?? undefined}
            rest={last?.intervals?.count ?? USUAL_COUNT}
            last={last?.intervals?.count}
            lastLabel={t('workout.lastTime')}
            isWhole
            onChange={(value) => onChange({ count: value })}
          />
        )}
        <MinutesRuler
          name="time"
          label={time}
          scale={isIntervals ? SHORT_MINUTES : MINUTES}
          seconds={secondsOf(draft)}
          last={last?.seconds}
          planned={USUAL_SECONDS[shape]}
          onChange={(seconds) => onChange(isIntervals ? { intervalSeconds: seconds } : { steadySeconds: seconds })}
        />
      </div>
      <Options
        label={t('endurance.level')}
        isBig
        options={LEVELS.map((each) => ({ value: each, label: t(`endurance.levels.${each}`), mark: <LevelMark level={each} /> }))}
        value={level}
        onChange={(level) => onChange({ level })}
      />
      <Pulse
        isSet={from !== null || to !== null}
        onRemove={() => onChange({ from: null, to: null })}
        problem={isPulseWrong(draft) ? t('endurance.pulseOrder') : null}
      >
        {(round) => (
          <div key={round} className={grid}>
            {pulseRuler('from')}
            {pulseRuler('to')}
          </div>
        )}
      </Pulse>
      {isIntervals && (
        <div className={`border-t-2 border-ink pt-4 ${grid}`}>
          <div className="flex min-w-0 flex-col gap-1">
            <span aria-hidden className="font-semibold">
              {t('endurance.restBetween')}
            </span>
            <MinutesRuler
              name="rest"
              label={t('endurance.restBetween')}
              scale={SHORT_MINUTES}
              seconds={restSeconds}
              last={last?.intervals?.restSeconds}
              planned={USUAL_REST}
              onChange={(restSeconds) => onChange({ restSeconds })}
            />
          </div>
          <Options
            label={t('endurance.restKind')}
            options={(['walk', 'jog'] as const).map((value) => ({ value, label: t(`endurance.restKinds.${value}`) }))}
            value={rest}
            onChange={(rest) => onChange({ rest })}
          />
        </div>
      )}
    </div>
  )
}

/** The pulse range, which can be left empty or emptied again. */
function Pulse({
  isSet,
  onRemove,
  problem,
  children,
}: {
  isSet: boolean
  onRemove: () => void
  problem: string | null
  /** Given a number that changes when the rulers have to start again. */
  children: (round: number) => ReactNode
}) {
  const { t } = useTranslation()
  const [round, setRound] = useState(0)
  return (
    <div role="group" aria-label={t('endurance.pulse')} className="flex flex-col gap-3">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span aria-hidden className="font-semibold md:text-xl">
          {t('endurance.pulse')}
        </span>
        {isSet && (
          <button
            type="button"
            aria-label={`${t('endurance.removePulse')}: ${t('endurance.quantities.pulse')}`}
            onClick={() => {
              onRemove()
              setRound(round + 1)
            }}
            className="min-h-11 cursor-pointer font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            {t('endurance.removePulse')}
          </button>
        )}
      </div>
      {children(round)}
      {problem && <Alert>{problem}</Alert>}
    </div>
  )
}
