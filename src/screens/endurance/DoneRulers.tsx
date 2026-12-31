import { useTranslation } from 'react-i18next'
import { effortsOf, plannedSeconds, type Done, type Effort, type EffortDone, type Paces } from '../../../convex/model/endurance'
import type { LevelTests } from '../../../convex/model/tests'
import { Ruler } from '../../components/Ruler'
import { mainLevel, mainPulse, restingAt } from '../../lib/endurance'
import { KM, METERS, PULSE, TOTAL_MINUTES, USUAL_MINUTES } from '../../lib/enduranceScales'
import { ENDURANCE_ICONS } from '../../lib/quantityIcons'
import type { Numbers } from '../../lib/useDoneDraft'
import { MinutesRuler } from './MinutesRuler'

/** What the client can enter about a whole training. Every ruler may stay empty. */
export function DoneRulers({
  planned,
  start,
  last,
  paces = {},
  tests = {},
  onChange,
}: {
  planned: Done['planned']
  /** What is entered already; read once. */
  start: Numbers
  /** The last time, marked on the rulers. */
  last: Numbers | null
  paces?: Paces
  /** What the client’s latest tests say about each level. */
  tests?: LevelTests
  onChange: (numbers: Numbers) => void
}) {
  const { t } = useTranslation()
  const name = t('endurance.quantities.distance')
  return (
    <>
      <Ruler
        name="km"
        label={name}
        icon={ENDURANCE_ICONS.distance}
        unit="km"
        rulerLabel={t('workout.ruler', { what: name })}
        scale={KM}
        start={start.meters === undefined ? undefined : start.meters / 1000}
        rest={restingAt({ what: 'meters', last: last?.meters, efforts: effortsOf(planned), paces, step: 100 }) / 1000}
        last={last?.meters && Number((last.meters / 1000).toFixed(1))}
        lastLabel={t('workout.lastTime')}
        isOptional
        onChange={(km) => onChange({ meters: km === null ? undefined : Math.round(km * 1000) })}
      />
      <MinutesRuler
        name="time"
        label={t('endurance.quantities.time')}
        scale={TOTAL_MINUTES}
        seconds={start.seconds ?? null}
        last={last?.seconds}
        rest={restingAt({ what: 'seconds', last: last?.seconds, planned: plannedSeconds(planned) })}
        isOptional
        starts={USUAL_MINUTES}
        onChange={(seconds) => onChange({ seconds: seconds ?? undefined })}
      />
      <PulseRuler
        start={start.pulse}
        last={last?.pulse}
        rest={restingAt({ what: 'pulse', last: last?.pulse, level: mainLevel(planned), planned: mainPulse(planned), tests })}
        onChange={(pulse) => onChange({ pulse })}
      />
    </>
  )
}

/** The same for one part done with the timer, whose time is known. */
export function PartRulers({
  effort,
  start,
  last,
  paces = {},
  tests = {},
  onChange,
}: {
  effort: Effort
  start: Pick<EffortDone, 'meters' | 'pulse'>
  /** The same part of the last time. */
  last: Pick<EffortDone, 'meters' | 'pulse'> | null
  paces?: Paces
  tests?: LevelTests
  onChange: (numbers: Pick<EffortDone, 'meters' | 'pulse'>) => void
}) {
  const { t } = useTranslation()
  const name = t('endurance.quantities.distance')
  return (
    <>
      <Ruler
        name="meters"
        label={name}
        icon={ENDURANCE_ICONS.distance}
        unit="m"
        rulerLabel={t('workout.ruler', { what: name })}
        scale={METERS}
        start={start.meters}
        rest={restingAt({ what: 'meters', last: last?.meters, efforts: [effort], paces, step: 10 })}
        last={last?.meters}
        lastLabel={t('workout.lastTime')}
        isWhole
        isOptional
        onChange={(meters) => onChange({ meters: meters === null ? undefined : Math.round(meters) })}
      />
      <PulseRuler
        start={start.pulse}
        last={last?.pulse}
        rest={restingAt({ what: 'pulse', last: last?.pulse, level: effort.level, planned: effort.pulse, tests })}
        onChange={(pulse) => onChange({ pulse })}
      />
    </>
  )
}

function PulseRuler({
  start,
  last,
  rest,
  onChange,
}: {
  start: number | undefined
  last: number | undefined
  rest: number
  onChange: (pulse: number | undefined) => void
}) {
  const { t } = useTranslation()
  const name = t('endurance.totals.pulse')
  return (
    <Ruler
      name="pulse"
      label={name}
      icon={ENDURANCE_ICONS.pulse}
      unit="bpm"
      rulerLabel={t('workout.ruler', { what: name })}
      scale={PULSE}
      start={start}
      rest={rest}
      last={last}
      lastLabel={t('workout.lastTime')}
      isWhole
      isOptional
      onChange={(pulse) => onChange(pulse === null ? undefined : Math.round(pulse))}
    />
  )
}
