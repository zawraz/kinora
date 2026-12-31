import { useMutation, useQuery } from 'convex/react'
import { ChevronLeft, Pencil } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { isMax, type LiftId, type Max } from '../../../convex/model/maxes'
import { Alert } from '../../components/Alert'
import { Barbell } from '../../components/Barbell'
import { BodyMap } from '../../components/BodyMap'
import { Button } from '../../components/Button'
import { MaxChange } from '../../components/MaxChange'
import { Moving } from '../../components/Moving'
import { Page, PageHeader } from '../../components/Page'
import { ProgressBar } from '../../components/ProgressBar'
import { QuestionCard } from '../../components/QuestionCard'
import { Ruler } from '../../components/Ruler'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { canEnter, lastMax, listMaxes, MAX_REST, MAX_SCALE, maxesProblem, type Maxes } from '../../lib/maxes'
import { goBackOr } from '../../lib/path'
import { draftsByClient } from '../../lib/unsaved'
import { useRulerStart } from '../../lib/useRulerStart'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { useWhileHere } from '../../lib/useWhileHere'
import { weightText } from '../../lib/weights'
import { DateField } from '../client/DateField'

/** What was done on a card: a max was set, it was skipped, or what is entered is no max (null). */
type Answer = number | 'skipped' | null

/** Maxes being entered: the card it is at, what was set and the day, once one is picked. */
type Draft = {
  /** Null for the first card. The coach may change the list meanwhile, so it isn't a number. */
  at: LiftId | 'check' | null
  kgs: Partial<Record<LiftId, Answer>>
  chosen: string | null
  /** Today when something was entered first. */
  began: string | null
}
const EMPTY: Draft = { at: null, kgs: {}, chosen: null, began: null }

/** Maxes that aren't saved yet, by client, so that leaving the cards doesn't lose them. */
const drafts = draftsByClient<Draft>(({ kgs, chosen }) => Object.keys(kgs).length > 0 || chosen !== null)

const LOOKS = ['bg-card-a', 'bg-card-c', 'bg-card-b']

type Entered = Maxes['exercises'][number]

/** A deck of cards for a client's max lifts, one exercise on each, for them or their coach. */
export function EnterMaxes({
  clientId,
  name,
  maxes: { how, exercises: chosenLifts, points },
  home,
  onSaid,
}: {
  clientId: Id<'users'>
  /** The client's, for their coach. */
  name?: string
  /** With at least one exercise to enter. */
  maxes: Maxes
  /** The address of the tests, to go to once these are saved. */
  home: string
  /** Gets what has just happened, for a screen reader; said by the page, which stays when the cards are left. */
  onSaid: (text: string) => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const exercises = chosenLifts.filter(canEnter)
  const isFirstTime = exercises.some(({ id }) => !lastMax(points, id))
  const heaviest = useQuery(api.maxes.heaviest, isFirstTime ? { clientId } : 'skip')
  const [draft, setDraft] = useState<Draft>(() => drafts.get(clientId) ?? EMPTY)
  const [hasMoved, setHasMoved] = useState(false)
  const { at, kgs, chosen, began } = draft
  const step = at === 'check' ? exercises.length : Math.max(0, exercises.findIndex(({ id }) => id === at))
  const date = chosen ?? now
  /** The day that was tried to be saved last. */
  const [tried, setTried] = useState(date)
  const taken = useQuery(api.maxes.onDay, date === '' ? 'skip' : { clientId, date })
  const create = useMutation(api.maxes.save)
  /** Until the screen is left, which takes the browser a moment. */
  const [isSaved, setIsSaved] = useState(false)
  // Whoever left while it was being saved stays where they went.
  const leave = useWhileHere(() => {
    setIsSaved(true)
    goBackOr(home)
  })

  const change = (changes: (before: Draft) => Partial<Draft>) => setDraft((before) => ({ ...before, ...changes(before) }))
  useEffect(() => {
    if (draft !== EMPTY) drafts.set(clientId, draft)
  }, [clientId, draft])
  const go = (to: number) => {
    setHasMoved(true)
    change(() => ({ at: exercises[to]?.id ?? 'check' }))
  }
  const set = (id: LiftId, kg: Answer) => {
    forget()
    change((before) => ({ kgs: { ...before.kgs, [id]: kg }, began: before.began ?? now }))
  }

  const entered: Max[] = exercises.flatMap(({ id }) => {
    const kg = kgs[id]
    return typeof kg === 'number' ? [{ exercise: id, kg }] : []
  })
  const { save, state, problem, forget } = useSaving(
    async () => {
      onSaid('')
      await create({ clientId, date, maxes: entered, seen: taken ? { id: taken.id, maxes: taken.maxes } : null })
      if (drafts.get(clientId) === draft) drafts.delete(clientId)
      onSaid(t('sizes.saved', { date: formatPastDay(date, now, language) }))
      leave()
    },
    (error) => maxesProblem(error, t),
  )
  const isSaving = state === 'saving' || isSaved
  const failure = problem ?? (state === 'failed' ? t('client.failed') : null)

  const cards = [
    ...exercises.map((exercise, index) => ({ name: exercise.name, look: LOOKS[index % LOOKS.length]! })),
    { name: t('sizes.check'), look: 'bg-panel' },
  ]
  const card = cards[step]!
  const exercise = exercises[step]
  const last = exercise && lastMax(points, exercise.id)
  const isReady = !isFirstTime || heaviest !== undefined
  // Only what saving would replace: the rest of the day stays.
  const replaced = taken ? listMaxes(taken.maxes, exercises, t, language) : ''
  const next = (kg: number | 'skipped') => {
    set(exercise!.id, kg)
    go(step + 1)
  }

  // Where a card doesn't fit, they stay in sight over its end.
  const buttons = (canGoOn: boolean) => (
    <div
      className={`flex flex-none gap-3 pt-2 ${exercise ? 'sticky bottom-(--footer) z-10 -mx-2 -mb-2 bg-concrete px-2 pb-2' : ''}`}
    >
      {step > 0 && (
        <Button look="quiet" aria-label={t('report.previous')} className="flex-none px-4!" disabled={isSaving} onClick={() => go(step - 1)}>
          <ChevronLeft aria-hidden className="size-6" />
        </Button>
      )}
      {exercise && (
        <Button look="quiet" className="flex-none" onClick={() => next('skipped')}>
          {t('sizes.skip')}
        </Button>
      )}
      <Button type="submit" look="action" className="flex-1" disabled={!canGoOn}>
        {t(exercise ? 'report.next' : 'client.save')}
      </Button>
    </div>
  )

  return (
    <Page isCompact>
      <PageHeader isCompact title={t('maxes.name')} text={name && <span className="tiny:hidden">{name}</span>} />
      <div className="flex items-center gap-4 md:-my-2">
        <ProgressBar label={t('report.progress')} done={step} all={cards.length} className="flex-none" />
        {name && <p className="hidden min-w-0 truncate leading-none tiny:block">{name}</p>}
      </div>
      <p aria-live="polite" className="sr-only">
        {t('report.card', { number: step + 1, all: cards.length, name: card.name })}
      </p>
      {!isReady && <p role="status">{t('backend.connecting')}</p>}
      {isReady && exercise && (
        <MaxCard
          key={exercise.id}
          exercise={exercise}
          how={how ?? t('maxes.how')}
          card={card}
          under={cards.slice(step + 1)}
          isNext={hasMoved}
          set={kgs[exercise.id]}
          last={last}
          rest={heaviest?.find((each) => each.exercise === exercise.id)?.kg ?? MAX_REST}
          onSet={(kg) => set(exercise.id, kg)}
          onNext={next}
          buttons={buttons}
        />
      )}
      {isReady && !exercise && (
        <Moving
          as="form"
          key="check"
          onSubmit={(event) => {
            event.preventDefault()
            setTried(date)
            void save()
          }}
          className="flex min-w-0 flex-1 flex-col gap-3 md:gap-4"
        >
          <QuestionCard card={card} under={[]} isNext={hasMoved}>
            {/* What would be changed while it is being saved would be lost once it is. */}
            <div inert={isSaving} className="flex min-w-0 flex-col gap-5 md:gap-7">
              <DateField
                date={date}
                onChange={(day) => {
                  change(() => ({ chosen: day }))
                  forget()
                }}
                note={
                  [
                    chosen === null && began !== null && began !== now && t('measurements.newDay', { date: formatPastDay(date, now, language) }),
                    // While it is being saved, the entry there is this one.
                    replaced && !isSaving && t('maxes.replaces', { maxes: replaced }),
                  ]
                    .filter(Boolean)
                    .join(' ') || null
                }
              />
              <ul className="grid gap-2 lg:grid-cols-2">
                {exercises.map(({ id, name }, index) => {
                  const kg = entered.find(({ exercise }) => exercise === id)?.kg
                  return (
                    <li key={id} className="flex">
                      <button
                        type="button"
                        onClick={() => go(index)}
                        className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 bg-white px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
                      >
                        <span className="min-w-0 wrap-anywhere">
                          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <strong className="text-lg leading-snug">{kg === undefined ? t('sizes.skipped') : weightText(kg, language)}</strong>{' '}
                            {kg !== undefined && <MaxChange kg={kg} before={lastMax(points, id, date)?.kg} />}
                          </span>{' '}
                          {name}
                        </span>{' '}
                        <Pencil role="img" aria-hidden={false} aria-label={t('measurements.changeEntry')} className="size-5 flex-none" />
                      </button>
                    </li>
                  )
                })}
              </ul>
              {entered.length === 0 && <p className="text-lg">{t('sizes.allSkipped')}</p>}
            </div>
          </QuestionCard>
          {/* It may come when another day is chosen already. */}
          {failure && <Alert>{tried === date ? failure : `${formatPastDay(tried, now, language)}: ${failure}`}</Alert>}
          {buttons(!isSaving && entered.length > 0)}
        </Moving>
      )}
    </Page>
  )
}

/**
 * One exercise: what it works, how to do the test, and the ruler. It rests at the last max with nothing
 * filled in, so that only what the person set is saved, also when it is the same again.
 */
function MaxCard({
  exercise,
  how,
  card,
  under,
  isNext,
  set,
  last,
  rest,
  onSet,
  onNext,
  buttons,
}: {
  exercise: Entered
  how: string
  card: { name: string; look: string }
  under: { name: string; look: string }[]
  isNext: boolean
  /** What was done here before. */
  set: Answer | undefined
  /** The newest max, which may be in an older result than the newest one. */
  last: { day: string; kg: number } | undefined
  /** Where the ruler rests the first time. */
  rest: number
  /** Whenever something is set, so that it isn't lost by leaving; null for what can't be a max. */
  onSet: (kg: number | null) => void
  onNext: (kg: number) => void
  buttons: (canGoOn: boolean) => ReactNode
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const { value, isTouched, ruler } = useRulerStart(typeof set === 'number' ? set : null)
  const isRight = value !== null && isMax(value)
  const isSkipped = set === 'skipped' && !isTouched
  const label = t('maxes.ruler', { name: exercise.name })

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (isRight) onNext(value)
      }}
      className="flex min-w-0 flex-1 flex-col gap-3 md:gap-4"
    >
      <QuestionCard
        card={card}
        under={under}
        isNext={isNext}
        isTight
        // The status below says it to a screen reader.
        aside={
          isSkipped && (
            <span aria-hidden className="float-right ml-3 text-lg leading-7 font-semibold md:leading-10">
              {t('sizes.skipped')}
            </span>
          )
        }
      >
        <div className="flex flex-1 flex-col gap-2 md:grid md:items-center md:grid-cols-[auto_minmax(0,1fr)] md:content-center md:gap-12">
          {/* As large as the rest of the card leaves room for: on a phone it takes what is left, so that nothing below it is hidden. */}
          <div className="relative max-md:max-h-52 max-md:min-h-14 max-md:flex-1">
            <div className="flex justify-center max-md:absolute max-md:inset-0">
              <BodyMap
                fillOf={(part) => (exercise.bodyParts.includes(part) ? 'fill-signal' : 'fill-white')}
                className="max-md:h-full md:h-[clamp(12rem,100dvh-36.5rem,26rem)]"
              />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-2 md:max-w-xl md:gap-6 md:short:gap-3 md:tiny:gap-2">
            <p className="text-lg leading-snug wrap-anywhere whitespace-pre-line tiny:text-base tiny:leading-snug md:text-2xl md:leading-snug">{how}</p>
            <Ruler
              name="kg"
              label={label}
              icon={Barbell}
              unit="kg"
              rulerLabel={t('workout.ruler', { what: label })}
              scale={MAX_SCALE}
              precision={MAX_SCALE.step}
              rest={ruler.start ?? last?.kg ?? rest}
              last={last?.kg}
              lastLabel={t('workout.lastTime')}
              start={ruler.start ?? undefined}
              round={ruler.round}
              isSetInPlace
              onTouch={ruler.onTouch}
              onChange={(kg) => {
                ruler.onChange(kg)
                if (isTouched) onSet(kg !== null && isMax(kg) ? kg : null)
              }}
            />
            <div>
              {last && (
                <p>
                  {t('sizes.lastTime', { date: formatPastDay(last.day, now, language) })} <strong>{weightText(last.kg, language)}</strong>
                </p>
              )}
              {/* Always there, so that a screen reader says what comes, and as tall when empty, so that nothing moves under the finger. */}
              <p role="status" className="min-h-[1lh]">
                {!isRight && (isSkipped ? <span className="sr-only">{t('sizes.skipped')}</span> : t('maxes.setOrSkip'))}
              </p>
            </div>
          </div>
        </div>
      </QuestionCard>
      {buttons(isRight)}
    </form>
  )
}
