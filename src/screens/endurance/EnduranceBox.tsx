import { Check, History, Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { paceOfDone, plannedSeconds, type Part } from '../../../convex/model/endurance'
import { EffortBlocks } from '../../components/EffortBlocks'
import { EnduranceFact, LevelName } from '../../components/EnduranceFacts'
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

/** The endurance on a training's card: all of an endurance training, or the section at the end of a strength one. */
export function EnduranceBox({
  endurance: { parts, done, last },
  isSection,
  onChange,
  onDone,
}: {
  endurance: Endurance
  isSection: boolean
  /** Changes a section; an endurance training is changed from the card's own button. */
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
  return (
    <section
      aria-label={isSection ? t('endurance.short') : undefined}
      className={`flex flex-none flex-col gap-3 border-ink bg-white ${isSection ? 'border-3 p-4' : 'border-2 p-3 md:p-4'}`}
    >
      {isSection ? (
        <div className="flex min-h-12 items-center justify-between gap-3">
          <h4 className="flex min-w-0 items-center gap-2.5 text-xl font-bold">
            <Runner className="size-6 flex-none" />
            {t('endurance.short')}
          </h4>
          {onChange && (
            <button type="button" aria-label={t('endurance.changeSection')} onClick={onChange} className={`size-12 flex-none ${SMALL_BUTTON}`}>
              <Pencil aria-hidden className="size-5" />
            </button>
          )}
        </div>
      ) : (
        <p className="font-bold md:text-lg">{headlineOf(parts, t)}</p>
      )}
      <EffortBlocks parts={parts} className={isSection ? 'h-10' : 'h-24'} />
      {facts}
      {done && (
        <>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t-2 border-ink pt-3 font-semibold md:text-lg">
            <Check role="img" aria-label={t('client.done')} strokeWidth={4} className="size-5 flex-none" />
            <DoneFacts done={done} />
          </span>
          {onDone && (
            <button type="button" onClick={onDone} className={`min-h-12 px-4 ${SMALL_BUTTON}`}>
              {t('endurance.howItWent')}
            </button>
          )}
        </>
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
