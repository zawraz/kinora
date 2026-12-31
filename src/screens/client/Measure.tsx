import { useMutation, useQuery } from 'convex/react'
import { ArrowDown, ArrowRight, ArrowUp, ChevronLeft, Pencil } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { countSizes, isSize, MAX_SIZE, MEASURES, MIN_SIZE, type Measure as MeasureName, type Sizes } from '../../../convex/model/sizes'
import { Alert } from '../../components/Alert'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { MeasureFigure } from '../../components/MeasureFigure'
import { Page, PageHeader } from '../../components/Page'
import { ProgressBar } from '../../components/ProgressBar'
import { QuestionCard } from '../../components/QuestionCard'
import { Ruler } from '../../components/Ruler'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { goBackOr } from '../../lib/path'
import { historyOf, listSizes, SIZE_RESTS, SIZE_SCALE, sizesProblem, sizeText } from '../../lib/sizes'
import { draftsByClient } from '../../lib/unsaved'
import { useRulerStart } from '../../lib/useRulerStart'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { useWhileHere } from '../../lib/useWhileHere'
import { DateField } from './DateField'

/** What was done on a card: a size was set, it was skipped, or what is entered is no size (null). */
type Answer = number | 'skipped' | null

/** Measurements being entered: the card it is at, what was set and the day, once one is picked. */
type Draft = {
  step: number
  sizes: Partial<Record<MeasureName, Answer>>
  chosen: string | null
  /** Today when something was entered first. */
  began: string | null
}
const EMPTY: Draft = { step: 0, sizes: {}, chosen: null, began: null }

/** Measurements that aren't saved yet, by client, so that leaving the cards doesn't lose them. */
const drafts = draftsByClient<Draft>(({ sizes, chosen }) => Object.keys(sizes).length > 0 || chosen !== null)

const LOOKS = ['bg-card-a', 'bg-card-c', 'bg-card-b']

/** A deck of cards for measuring a client's body, one measurement on each, for them or their coach. */
export function Measure({
  clientId,
  name,
  sizesPath,
  onSaid,
}: {
  clientId: Id<'users'>
  /** The client's, for their coach. */
  name?: string
  /** Where the measurements are shown, once these are saved. */
  sizesPath: string
  /** Gets what has just happened, for a screen reader; said by the page, which stays when the cards are left. */
  onSaid: (text: string) => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const graph = useQuery(api.sizes.graph, { clientId })
  const [draft, setDraft] = useState<Draft>(() => drafts.get(clientId) ?? EMPTY)
  const [hasMoved, setHasMoved] = useState(false)
  const { step, sizes, chosen, began } = draft
  const date = chosen ?? now
  /** The day that was tried to be saved last. */
  const [tried, setTried] = useState(date)
  const taken = useQuery(api.sizes.onDay, date === '' ? 'skip' : { clientId, date })
  const create = useMutation(api.sizes.save)
  /** Until the screen is left, which takes the browser a moment. */
  const [isSaved, setIsSaved] = useState(false)
  // Whoever left while it was being saved stays where they went.
  const leave = useWhileHere(() => {
    setIsSaved(true)
    goBackOr(sizesPath)
  })

  const change = (changes: (before: Draft) => Partial<Draft>) => setDraft((before) => ({ ...before, ...changes(before) }))
  useEffect(() => {
    if (draft !== EMPTY) drafts.set(clientId, draft)
  }, [clientId, draft])
  const go = (to: number) => {
    setHasMoved(true)
    change(() => ({ step: to }))
  }
  const set = (measure: MeasureName, size: Answer) => {
    forget()
    change((before) => ({ sizes: { ...before.sizes, [measure]: size }, began: before.began ?? now }))
  }

  const measured: Sizes = Object.fromEntries(MEASURES.flatMap((measure) => (typeof sizes[measure] === 'number' ? [[measure, sizes[measure]]] : [])))
  const { save, state, problem, forget } = useSaving(
    async () => {
      onSaid('')
      await create({ clientId, date, sizes: measured, seen: taken ? { id: taken.id, sizes: taken.sizes } : null })
      if (drafts.get(clientId) === draft) drafts.delete(clientId)
      onSaid(t('sizes.saved', { date: formatPastDay(date, now, language) }))
      leave()
    },
    (error) => sizesProblem(error, t),
  )
  const isSaving = state === 'saving' || isSaved
  const failure = problem ?? (state === 'failed' ? t('client.failed') : null)

  const cards = [
    ...MEASURES.map((measure, index) => ({ name: t(`sizes.names.${measure}`), look: LOOKS[index % LOOKS.length]! })),
    { name: t('sizes.check'), look: 'bg-panel' },
  ]
  const card = cards[step]!
  const measure = MEASURES[step]
  const history = graph && historyOf(graph.points)
  const last = measure && history?.[measure]?.last
  const next = (size: number | 'skipped') => {
    set(measure!, size)
    go(step + 1)
  }

  // Where a card doesn't fit, as for a coach on a small phone, they stay in sight over its end.
  const buttons = (canGoOn: boolean) => (
    <div
      className={`flex flex-none gap-3 pt-2 ${measure ? 'sticky bottom-(--footer) z-10 -mx-2 -mb-2 bg-concrete px-2 pb-2' : ''}`}
    >
      {step > 0 && (
        <Button look="quiet" aria-label={t('report.previous')} className="flex-none px-4!" disabled={isSaving} onClick={() => go(step - 1)}>
          <ChevronLeft aria-hidden className="size-6" />
        </Button>
      )}
      {measure && (
        <Button look="quiet" className="flex-none" onClick={() => next('skipped')}>
          {t('sizes.skip')}
        </Button>
      )}
      <Button type="submit" look="action" className="flex-1" disabled={!canGoOn}>
        {t(measure ? 'report.next' : 'client.save')}
      </Button>
    </div>
  )

  return (
    <Page isCompact>
      <PageHeader isCompact title={t('sizes.measuring')} text={name && <span className="tiny:hidden">{name}</span>} />
      <div className="flex items-center gap-4 md:-my-2">
        <ProgressBar label={t('report.progress')} done={step} all={cards.length} className="flex-none" />
        {name && <p className="hidden min-w-0 truncate leading-none tiny:block">{name}</p>}
      </div>
      <p aria-live="polite" className="sr-only">
        {t('report.card', { number: step + 1, all: cards.length, name: card.name })}
      </p>
      {graph === undefined && <p role="status">{t('backend.connecting')}</p>}
      {graph && measure && (
        <MeasureCard
          key={step}
          measure={measure}
          card={card}
          under={cards.slice(step + 1)}
          isNext={hasMoved}
          set={sizes[measure]}
          last={last}
          onSet={(size) => set(measure, size)}
          onNext={next}
          buttons={buttons}
        />
      )}
      {graph && !measure && (
        <form
          key={step}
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
                    taken && !isSaving && t('sizes.replaces', { sizes: listSizes(taken.sizes, t, language) }),
                  ]
                    .filter(Boolean)
                    .join(' ') || null
                }
              />
              <ul className="grid gap-2 lg:grid-cols-2">
                {MEASURES.map((each, index) => (
                  <li key={each}>
                    <button
                      type="button"
                      onClick={() => go(index)}
                      className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 bg-white px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
                    >
                      <span className="min-w-0">
                        <span className="flex h-6 items-center gap-2">
                          <strong className="text-lg leading-snug">
                            {measured[each] === undefined ? t('sizes.skipped') : sizeText(measured[each], language)}
                          </strong>{' '}
                          <SizeTrend cm={measured[each]} before={history?.[each]?.last.cm} />
                        </span>{' '}
                        {t(`sizes.names.${each}`)}
                      </span>{' '}
                      <Pencil role="img" aria-hidden={false} aria-label={t('measurements.changeEntry')} className="size-5 flex-none" />
                    </button>
                  </li>
                ))}
              </ul>
              {countSizes(measured) === 0 && <p className="text-lg">{t('sizes.allSkipped')}</p>}
            </div>
          </QuestionCard>
          {/* It may come when another day is chosen already. */}
          {failure && <Alert>{tried === date ? failure : `${formatPastDay(tried, now, language)}: ${failure}`}</Alert>}
          {buttons(!isSaving && countSizes(measured) > 0)}
        </form>
      )}
    </Page>
  )
}

const TRENDS = { up: ArrowUp, down: ArrowDown, same: ArrowRight }

/**
 * Whether a size is more, less or the same as the last one: going on without touching the ruler takes
 * the last value, which may not have been measured now. Always white, as neither way is better or worse.
 */
function SizeTrend({ cm, before }: { cm: number | undefined; before: number | undefined }) {
  const { t } = useTranslation()
  if (cm === undefined || before === undefined) return null
  const trend = cm > before ? 'up' : cm < before ? 'down' : 'same'
  return <Badge icon={TRENDS[trend]} label={t(`sizes.trend.${trend}`)} />
}

/** One measurement: where to take it, and the ruler, which starts at the last one. */
function MeasureCard({
  measure,
  card,
  under,
  isNext,
  set,
  last,
  onSet,
  onNext,
  buttons,
}: {
  measure: MeasureName
  card: { name: string; look: string }
  under: { name: string; look: string }[]
  isNext: boolean
  /** What was done here before. */
  set: Answer | undefined
  /** The last real value, which may be in an older entry than the newest one. */
  last: { day: string; cm: number } | undefined
  /** Whenever something is set, so that it isn't lost by leaving; null for what isn't a size. */
  onSet: (size: number | null) => void
  onNext: (size: number) => void
  buttons: (canGoOn: boolean) => ReactNode
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  // What was skipped stays so until something is set: it never becomes the last value by going on.
  const { value, isTouched, ruler } = useRulerStart(set === undefined ? (last?.cm ?? null) : typeof set === 'number' ? set : null)
  const isRight = value !== null && isSize(value)
  const isSkipped = set === 'skipped' && !isTouched

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (isRight) onNext(value)
      }}
      className="flex min-w-0 flex-1 flex-col gap-3 md:gap-4"
    >
      <QuestionCard card={card} under={under} isNext={isNext} isTight>
        <div className="grid flex-1 content-start items-center gap-5 short:gap-3 tiny:gap-2 md:grid-cols-[auto_minmax(0,1fr)] md:content-center md:gap-12">
          <div className="flex items-center gap-4">
            {/* As large as the rest of the card leaves room for. */}
            <MeasureFigure
              measure={measure}
              className="h-[clamp(5rem,100dvh-37rem-var(--footer),16rem)] md:h-[clamp(12rem,100dvh-36.5rem,30rem)]"
            />
            <p className="min-w-0 text-lg leading-snug tiny:text-base tiny:leading-snug md:hidden">{t(`sizes.places.${measure}`)}</p>
          </div>
          <div className="flex min-w-0 flex-col gap-6 short:gap-3 tiny:gap-2 md:max-w-xl">
            <p className="text-2xl leading-snug max-md:hidden">{t(`sizes.places.${measure}`)}</p>
            <Ruler
              name={measure}
              label={card.name}
              unit="cm"
              rulerLabel={t('workout.ruler', { what: card.name })}
              scale={SIZE_SCALE}
              precision={SIZE_SCALE.step}
              rest={ruler.start ?? last?.cm ?? SIZE_RESTS[measure]}
              start={ruler.start ?? undefined}
              round={ruler.round}
              onTouch={ruler.onTouch}
              onChange={(size) => {
                ruler.onChange(size)
                if (isTouched) onSet(size !== null && isSize(size) ? size : null)
              }}
            />
            {last && (
              <p>
                {t('sizes.lastTime', { date: formatPastDay(last.day, now, language) })} <strong>{sizeText(last.cm, language)}</strong>
              </p>
            )}
            {/* Always there, so that a screen reader says what comes. */}
            <p
              role="status"
              // Beside the card's name, where it takes no room from the ruler on a low screen.
              className={isRight ? 'sr-only' : isSkipped ? 'absolute top-4 right-4 text-lg leading-8 font-semibold tiny:top-3 md:top-8 md:right-8 md:short:top-5' : ''}
            >
              {!isRight && (isSkipped ? t('sizes.skipped') : t('sizes.setOrSkip', { min: MIN_SIZE, max: MAX_SIZE }))}
            </p>
          </div>
        </div>
      </QuestionCard>
      {buttons(isRight)}
    </form>
  )
}
