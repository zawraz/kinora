import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Ruler } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import { countSizes, MAX_SIZES_ON_GRAPH, MEASURES, type Measure } from '../../../convex/model/sizes'
import { Block } from '../../components/Block'
import { Button } from '../../components/Button'
import { SizesChart } from '../../components/SizesChart'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { ENTRIES_AT_FIRST } from '../../lib/entries'
import { authorName } from '../../lib/names'
import { formatNumber } from '../../lib/progress'
import { historyOf, MEASURE_COLORS, placeSizes, sizeText, weeksSince, type SizeHistory } from '../../lib/sizes'
import { useToday } from '../../lib/useToday'
import { EntryList } from './EntryList'
import { SizesSheet } from './SizesSheet'

type Entry = FunctionReturnType<typeof api.sizes.entries>['page'][number]

/**
 * A client's body measurements: when they were last taken, with the way to enter new ones, then the
 * graph of those chosen in the list beside it, and every entry. For the client and their coach alike.
 */
export function Sizes({
  clientId,
  viewer,
  firstName,
  hidden,
  onHidden,
  onMeasure,
}: {
  clientId: Id<'users'>
  viewer: Role
  /** The client's, as their coach calls them; null when unknown, or for the client. */
  firstName: string | null
  /** Those taken off the graph. */
  hidden: readonly Measure[]
  onHidden: (hidden: Measure[]) => void
  onMeasure: () => void
}) {
  const { t } = useTranslation()
  const last = useQuery(api.sizes.last, { clientId })
  const graph = useQuery(api.sizes.graph, { clientId })
  if (last === undefined || graph === undefined) return <p role="status">{t('backend.connecting')}</p>
  const history = historyOf(graph.points)
  const shown = MEASURES.filter((measure) => history[measure] && !hidden.includes(measure))
  const placed = placeSizes(graph.points, shown)

  return (
    <>
      <Banner last={last} viewer={viewer} firstName={firstName} onMeasure={onMeasure} />
      <div className="@container">
        <div className="grid gap-6 lg:@min-[51.25rem]:grid-cols-[minmax(0,1fr)_22rem] lg:@min-[51.25rem]:grid-rows-[auto_1fr] lg:@min-[51.25rem]:items-start lg:@min-[51.25rem]:gap-x-10">
          <Graph graph={graph} placed={placed} isAnyShown={shown.length > 0} />
          {last !== null && (
            <div className="min-w-0 lg:@min-[51.25rem]:col-start-2 lg:@min-[51.25rem]:row-span-2 lg:@min-[51.25rem]:row-start-1">
              <Shown history={history} from={placed?.from} hidden={hidden} onHidden={onHidden} />
            </div>
          )}
          <div className="min-w-0 lg:@min-[51.25rem]:col-start-1">
            <Entries clientId={clientId} />
          </div>
        </div>
      </div>
    </>
  )
}

/** When it was measured last. Yellow for the client once that is a week ago, as it is time again. */
function Banner({
  last,
  viewer,
  firstName,
  onMeasure,
}: {
  last: FunctionReturnType<typeof api.sizes.last>
  viewer: Role
  firstName: string | null
  onMeasure: () => void
}) {
  const { t } = useTranslation()
  const now = useToday()
  const isCoach = viewer === 'coach'
  const weeks = last && weeksSince(last.date, now)
  const isDue = !isCoach && weeks !== 0
  const byClient = isCoach ? t('sizes.lastBy', { name: firstName ?? t('home.noName') }) : t('sizes.lastByMe')
  const by = (addedBy: NonNullable<typeof last>['addedBy']) =>
    addedBy === null ? byClient : addedBy.isMe ? t('sizes.lastByMe') : t('sizes.lastBy', { name: authorName(t, addedBy.name, addedBy.isAuthorGone) })
  const button = !isCoach ? t('sizes.measure') : firstName ? t('measurements.enterFor', { name: firstName }) : t('measurements.enterForNoName')

  return (
    <section className={`flex flex-wrap items-center gap-4 slab p-4 md:p-5 ${isDue ? 'bg-signal' : 'bg-panel'}`}>
      <Ruler aria-hidden className="size-7 flex-none" />
      <p className="min-w-0 flex-1 basis-48 text-lg leading-snug wrap-anywhere md:text-xl">
        {isDue && (
          <>
            <strong>{t('sizes.time')}</strong> {weeks === null ? t('sizes.none') : t('sizes.weeksAgo', { count: weeks })}
          </>
        )}
        {!isDue && last && (
          <>
            {t('sizes.lastOn')} <strong>{formatPastDay(last.date, now, currentLanguage())}</strong>
            {by(last.addedBy)}
          </>
        )}
        {!isDue && !last && t('sizes.none')}
      </p>
      <Button look="action" className="flex-auto md:flex-none" onClick={onMeasure}>
        {button}
      </Button>
    </section>
  )
}

/** The lines of the measurements shown, or what there is to say when there are none. */
function Graph({
  graph: { points, isAll },
  placed,
  isAnyShown,
}: {
  graph: FunctionReturnType<typeof api.sizes.graph>
  placed: ReturnType<typeof placeSizes>
  isAnyShown: boolean
}) {
  const { t } = useTranslation()
  return (
    <Block title={t('sizes.title')}>
      {placed ? (
        <>
          <p>{t('sizes.intro')}</p>
          {!isAll && <p>{t('sizes.newestOnly', { number: formatNumber(MAX_SIZES_ON_GRAPH, currentLanguage()) })}</p>}
          <SizesChart {...placed} />
        </>
      ) : (
        <p className="text-lg">{t(points.length === 0 ? 'sizes.noneText' : !isAnyShown ? 'sizes.noneShown' : 'sizes.onceText')}</p>
      )}
    </Block>
  )
}

/** Every measurement with its colour, its first value and its last one. A tap takes it off the graph or puts it back. */
function Shown({
  history,
  from,
  hidden,
  onHidden,
}: {
  history: SizeHistory
  /** The day the graph begins, when there is one: what was first measured later says when. */
  from: string | undefined
  hidden: readonly Measure[]
  onHidden: (hidden: Measure[]) => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-extrabold md:text-2xl">{t('sizes.shown')}</h2>
      <ul className="flex flex-col gap-2">
        {MEASURES.map((measure) => {
          const found = history[measure]
          const name = t(`sizes.names.${measure}`)
          if (!found) {
            return (
              <li key={measure} className="flex min-h-14 flex-col justify-center border-2 border-grid px-4 py-2">
                <strong className="text-lg leading-snug">{name}</strong> {t('sizes.never')}
              </li>
            )
          }
          const isShown = !hidden.includes(measure)
          return (
            <li key={measure}>
              <button
                type="button"
                aria-pressed={isShown}
                onClick={() => onHidden(isShown ? [...hidden, measure] : hidden.filter((each) => each !== measure))}
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 border-2 border-ink bg-panel px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-white"
              >
                <span
                  aria-hidden
                  className="size-6 flex-none border-2 border-ink"
                  style={{ backgroundColor: isShown ? MEASURE_COLORS[measure] : undefined }}
                />
                <span className="min-w-0 flex-1">
                  <strong className="block text-lg leading-snug">{name}</strong>{' '}
                  {t(from !== undefined && found.first.day > from ? 'sizes.firstOn' : 'sizes.first', {
                    // Kept in one piece where the line breaks.
                    size: sizeText(found.first.cm, language).replace(' ', '\u00a0'),
                    date: formatPastDay(found.first.day, now, language),
                  })}
                </span>{' '}
                <strong className="flex-none text-lg">{sizeText(found.last.cm, language)}</strong>
              </button>
            </li>
          )
        })}
      </ul>
      <p>{t('sizes.tap')}</p>
    </section>
  )
}

function Entries({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const paged = usePaginatedQuery(api.sizes.entries, { clientId }, { initialNumItems: ENTRIES_AT_FIRST })
  const update = useMutation(api.sizes.update)
  const remove = useMutation(api.sizes.remove)

  const about = ({ sizes, addedBy }: Entry) => {
    const what = t('sizes.count', { count: countSizes(sizes) })
    if (!addedBy) return what
    return addedBy.isMe ? t('sizes.byMe', { what }) : t('sizes.by', { what, name: authorName(t, addedBy.name, addedBy.isAuthorGone) })
  }

  return (
    <EntryList
      paged={paged}
      textOf={(entry) => ({ title: formatPastDay(entry.date, now, language), about: about(entry) })}
      remove={(id) => remove({ id })}
      sheetOf={(entry, { onSave, ...actions }) => (
        <SizesSheet
          key={entry.id}
          clientId={clientId}
          entry={entry}
          onSave={(changes, seen) =>
            onSave(async () => {
              await update({ id: entry.id, ...changes, seen })
              return t('sizes.saved', { date: formatPastDay(changes.date ?? seen.date, now, language) })
            })
          }
          {...actions}
        />
      )}
    />
  )
}
