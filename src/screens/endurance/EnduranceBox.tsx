import { Check, History } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { paceOfDone, plannedSeconds, type Part } from '../../../convex/model/endurance'
import { EffortBlocks } from '../../components/EffortBlocks'
import { EnduranceFact, LevelName } from '../../components/EnduranceFacts'
import { Skipped } from '../../components/ItemMarks'
import { Fact } from '../../components/Quantity'
import { Runner } from '../../components/Runner'
import { currentLanguage } from '../../i18n'
import {
  formatDistance,
  formatPace,
  formatPulse,
  formatTime,
  headlineOf,
  mainLevel,
  mainPulse,
  type Endurance,
  type EnduranceDone,
} from '../../lib/endurance'

const SMALL_BUTTON =
  'flex cursor-pointer items-center justify-center border-2 border-ink bg-white font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

/** The endurance on a training's card: all of an endurance training, or the section of a strength one, in a row of its list. */
export function EnduranceBox({
  endurance: { parts, done, last, isSkipped },
  isSection,
  onChange,
  onDone,
}: {
  endurance: Endurance
  isSection: boolean
  /** Opens a section to change it; an endurance training is changed from the card's own button. */
  onChange?: () => void
  /** Shows how it went. */
  onDone?: () => void
}) {
  const { t } = useTranslation()
  const facts = (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1 md:text-lg">
      <PlannedFacts parts={parts} hasLevel={isSection} />
      {!done && last && <LastTime last={last} />}
    </span>
  )
  const plan = (
    <>
      {isSection ? (
        <span className="flex min-w-0 items-center gap-2.5 text-lg leading-snug font-bold md:text-xl">
          <Runner className="size-6 flex-none" />
          {t('endurance.short')}
          {isSkipped && !done && <Skipped />}
        </span>
      ) : (
        <span className="font-bold md:text-lg">{headlineOf(parts, t)}</span>
      )}
      <EffortBlocks parts={parts} className={isSection ? 'h-10' : 'h-24'} />
      {facts}
    </>
  )
  const inside = isSection ? 'px-4 py-3' : 'p-3 md:p-4'
  return (
    <section
      aria-label={isSection ? t('endurance.short') : undefined}
      className={`flex flex-col ${isSection ? 'min-w-0 flex-1' : 'flex-none border-2 border-ink bg-white'}`}
    >
      {onChange ? (
        <button
          type="button"
          onClick={onChange}
          className={`flex min-w-0 cursor-pointer flex-col gap-2.5 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action ${inside}`}
        >
          {plan}
        </button>
      ) : (
        <div className={`flex min-w-0 flex-col gap-2.5 ${inside}`}>{plan}</div>
      )}
      {done && (
        <div className={`flex flex-col gap-3 pt-0! ${inside}`}>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t-2 border-ink pt-3 font-semibold md:text-lg">
            <Check role="img" aria-label={t('client.done')} strokeWidth={4} className="size-5 flex-none" />
            <DoneFacts done={done} />
          </span>
          {onDone && (
            <button type="button" onClick={onDone} className={`min-h-12 px-4 ${SMALL_BUTTON}`}>
              {t('endurance.howItWent')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/** How long it is and the pulse, with the level where the headline doesn't say it. */
export function PlannedFacts({ parts, hasLevel = false }: { parts: Part[]; hasLevel?: boolean }) {
  const { t } = useTranslation()
  const pulse = mainPulse(parts)
  return (
    <>
      <EnduranceFact what="time">{formatTime(plannedSeconds(parts))}</EnduranceFact>
      {hasLevel && <LevelName level={mainLevel(parts)} />}
      {pulse && <EnduranceFact what="pulse">{formatPulse(pulse, t)}</EnduranceFact>}
    </>
  )
}

/** What was done, as far as it is known. */
export function DoneFacts({ done }: { done: EnduranceDone }) {
  const { t } = useTranslation()
  const pace = paceOfDone(done)
  return (
    <>
      {done.meters !== undefined && <EnduranceFact what="distance">{formatDistance(done.meters, currentLanguage())}</EnduranceFact>}
      {done.seconds !== undefined && <EnduranceFact what="time">{formatTime(done.seconds)}</EnduranceFact>}
      {pace !== null && <EnduranceFact what="pace">{formatPace(pace)}</EnduranceFact>}
      {done.pulse !== undefined && <EnduranceFact what="pulse">{t('endurance.bpm', { number: done.pulse })}</EnduranceFact>}
    </>
  )
}

/** The last time in short: the distance and the pace, or what there is instead. */
function LastTime({ last }: { last: EnduranceDone }) {
  const { t } = useTranslation()
  const pace = paceOfDone(last)
  const known = [
    last.meters !== undefined && formatDistance(last.meters, currentLanguage()),
    pace !== null ? formatPace(pace) : last.seconds !== undefined && formatTime(last.seconds),
    last.meters === undefined && last.pulse !== undefined && t('endurance.bpm', { number: last.pulse }),
  ].filter((each) => each !== false)
  if (known.length === 0) return null
  return (
    <Fact icon={History} label={t('workout.before')}>
      {known.join(', ')}
    </Fact>
  )
}
