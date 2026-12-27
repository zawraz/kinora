import { Pencil } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { Barbell } from '../../components/Barbell'
import { Button } from '../../components/Button'
import { ChangeBadge } from '../../components/ChangeBadge'
import { ICON_BUTTON } from '../../components/classes'
import { NumberRow, NumberRows } from '../../components/NumberRows'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { canEnter, lastMax, newestMaxes, type Maxes } from '../../lib/maxes'
import { goTo, newMaxesPath } from '../../lib/path'
import { nameOf } from '../../lib/progress'
import { useToday } from '../../lib/useToday'
import { weightText } from '../../lib/weights'
import { CARD_BUTTON } from './cardButton'
import { ChooseLifts } from './ChooseLifts'
import { EarlierMaxes } from './EarlierMaxes'

/** The most a client can lift: the latest max of each exercise their coach chose. */
export function MaxLiftsCard({
  clientId,
  maxes,
  coaching,
  home,
  onSaid,
}: {
  clientId: Id<'users'>
  maxes: Maxes
  /** Only for the coach, who chooses the exercises. */
  coaching?: { firstName: string | null }
  /** The address of the tests. */
  home: string
  /** Gets what has just happened, for a screen reader. */
  onSaid: (text: string) => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const titleId = useId()
  const pencil = useRef<HTMLButtonElement>(null)
  const [isChoosing, setIsChoosing] = useState(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const { exercises, points } = maxes
  const newest = newestMaxes(maxes)
  // The button that opened the form is gone once there are exercises, and with it the keyboard focus.
  const wasChoosing = useRef(false)
  useEffect(() => {
    if (wasChoosing.current && !isChoosing && document.activeElement === document.body) pencil.current?.focus({ preventScroll: true })
    wasChoosing.current = isChoosing
  }, [isChoosing, exercises.length])
  const title = t('maxes.name')

  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4 slab bg-card-a p-4 md:col-span-2 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="min-w-0 text-xl font-extrabold wrap-anywhere md:text-2xl">
          {title}
        </h2>
        {coaching && (
          <button
            ref={pencil}
            type="button"
            aria-label={
              coaching.firstName ? t('tests.changeFor', { name: coaching.firstName, test: title }) : t('tests.changeForNoName', { test: title })
            }
            onClick={() => setIsChoosing(true)}
            className={`${ICON_BUTTON} h-12`}
          >
            <Pencil aria-hidden className="size-5" />
          </button>
        )}
      </div>
      <p className="wrap-anywhere whitespace-pre-line">{maxes.how ?? t('maxes.how')}</p>
      {exercises.length > 0 ? (
        <>
          <NumberRows className="md:grid md:grid-cols-2">
            {exercises.map((exercise) => {
              const last = lastMax(points, exercise.id)
              return <NumberRow key={exercise.id} icon={Barbell} label={nameOf(exercise, t)} value={last ? weightText(last.kg, language) : '–'} />
            })}
          </NumberRows>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {newest ? formatPastDay(newest.day, now, language) : t('tests.none')}{' '}
            {!!newest?.better && (
              <>
                <ChangeBadge change="better" isWritten />{' '}
                <span className="font-semibold">{t('maxes.better', { number: newest.better, count: newest.all })}</span>
              </>
            )}
          </p>
        </>
      ) : (
        <p>{t('maxes.noneChosen')}</p>
      )}
      <div className="flex flex-wrap gap-3 md:self-start">
        {exercises.some(canEnter) && (
          <Button className={CARD_BUTTON} onClick={() => goTo(newMaxesPath(home))}>
            {t('tests.newResult')}
          </Button>
        )}
        {exercises.length === 0 && (
          <Button className={CARD_BUTTON} onClick={() => setIsChoosing(true)}>
            {t('maxes.choose')}
          </Button>
        )}
        {points.length > 0 && (
          <Button look="quiet" className={CARD_BUTTON} onClick={() => setIsHistoryOpen(true)}>
            {t('tests.earlier')}
          </Button>
        )}
      </div>
      {isHistoryOpen && <EarlierMaxes clientId={clientId} maxes={maxes} onClose={() => setIsHistoryOpen(false)} />}
      {coaching && isChoosing && (
        <ChooseLifts clientId={clientId} firstName={coaching.firstName} maxes={maxes} onSaved={onSaid} onClose={() => setIsChoosing(false)} />
      )}
    </section>
  )
}
