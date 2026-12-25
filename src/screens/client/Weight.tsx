import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Pencil } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import { Block } from '../../components/Block'
import { Choice } from '../../components/Choice'
import { Said } from '../../components/Said'
import { ShowMore } from '../../components/ShowMore'
import { TrendChart } from '../../components/TrendChart'
import { currentLanguage } from '../../i18n'
import { formatPastDay, formatShortPastDay } from '../../lib/dates'
import { formatNumber } from '../../lib/progress'
import { levelsAround } from '../../lib/trend'
import { useFocusAfterLeaving } from '../../lib/useFocusAfterLeaving'
import { useIsPhone } from '../../lib/useIsPhone'
import { useKept } from '../../lib/useKept'
import { useOpenItem, withOpen } from '../../lib/useOpenItem'
import { useToday } from '../../lib/useToday'
import { firstDayOf, GRAPH_TIMES, weightText, type GraphTime } from '../../lib/weights'
import { WeightForm, WeightSheet } from './WeightForm'

type Entry = FunctionReturnType<typeof api.weights.entries>['page'][number]

/** How many entries the list begins with, and how many more come at a time. */
const AT_FIRST = 4
const MORE = 10

/**
 * A client's body weight: the form for a day, the graph and every entry, for the client and their
 * coach alike. The graph is beside the rest where there is room for both, which also depends on
 * whether the coach's pane is open. Below each other, the client, who enters it every day, has the
 * form first, and the coach the graph.
 */
export function Weight({
  clientId,
  viewer,
  firstName,
}: {
  clientId: Id<'users'>
  viewer: Role
  /** The client's, as their coach calls them; null when unknown, or for the client. */
  firstName: string | null
}) {
  const { t } = useTranslation()
  const isPhone = useIsPhone()
  const last = useQuery(api.weights.last, { clientId })
  if (last === undefined) return <p role="status">{t('backend.connecting')}</p>

  const forCoach = firstName
    ? { title: t('weights.enterFor', { name: firstName }), hint: t('weights.seen', { name: firstName }) }
    : { title: t('weights.enterForNoName'), hint: t('weights.seenNoName') }
  const form = (
    <div key="form" className="min-w-0 lg:@min-[51.25rem]:col-start-2">
      <WeightForm
        clientId={clientId}
        last={last}
        {...(viewer === 'coach' ? forCoach : { title: t('weights.yours'), hint: t('weights.hint') })}
      />
    </div>
  )
  const graph = (
    <div key="graph" className="min-w-0 lg:@min-[51.25rem]:col-start-1 lg:@min-[51.25rem]:row-span-2 lg:@min-[51.25rem]:row-start-1">
      <WeightGraph clientId={clientId} hasAny={last !== null} />
    </div>
  )
  return (
    <div className="@container">
      <div className="grid gap-6 lg:@min-[51.25rem]:grid-cols-[minmax(0,1fr)_22rem] lg:@min-[51.25rem]:grid-rows-[auto_1fr] lg:@min-[51.25rem]:items-start lg:@min-[51.25rem]:gap-x-10">
        {/* In the order they are read, which is also the keyboard's. */}
        {viewer === 'client' && isPhone ? [form, graph] : [graph, form]}
        <div className="min-w-0 lg:@min-[51.25rem]:col-start-2">
          <Entries clientId={clientId} />
        </div>
      </div>
    </div>
  )
}

/** The weight over the time chosen. A day without an entry has no dot, and the line goes straight on to the next one. */
function WeightGraph({ clientId, hasAny }: { clientId: Id<'users'>; hasAny: boolean }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const [time, setTime] = useState<GraphTime>('month')
  const [hasChosen, setHasChosen] = useState(false)
  const graph = useKept(useQuery(api.weights.graph, { clientId, from: firstDayOf(time, now) }))
  const points = graph?.points ?? []
  const [first, last] = [points[0], points.at(-1)]
  const dayOf = (day: string) => formatPastDay(day, now, language)

  const title =
    graph === undefined
      ? t('weights.weight')
      : !first || !last
        ? t(hasAny ? 'weights.noneInTime' : 'weights.none')
        : points.length === 1
          ? weightText(last.kg, language)
          : t('weights.change', { from: formatNumber(first.kg, language), to: formatNumber(last.kg, language) })
  const label =
    !first || !last
      ? title
      : points.length === 1
        ? t('weights.graphOfOne', { day: dayOf(last.day), weight: weightText(last.kg, language) })
        : t('weights.graph', {
            count: points.length,
            from: dayOf(first.day),
            to: dayOf(last.day),
            first: weightText(first.kg, language),
            last: weightText(last.kg, language),
          })

  return (
    <Block title={title}>
      {/* A screen reader hears what the graph has changed to. */}
      <Said text={hasChosen ? label : ''} />
      <Choice
        label={t('weights.time')}
        options={GRAPH_TIMES.map((value) => ({ value, label: t(`weights.times.${value}`) }))}
        value={time}
        onChange={(value) => {
          setTime(value)
          setHasChosen(true)
        }}
        isTight
      />
      {graph === undefined && <p role="status">{t('backend.connecting')}</p>}
      {graph && points.length === 0 && (
        <p className="text-lg">{t(hasAny ? 'weights.noneInTimeText' : 'weights.noneText')}</p>
      )}
      {graph?.isAll === false && <p>{t('weights.newestOnly', { number: formatNumber(points.length, language) })}</p>}
      {first && last && (
        <TrendChart
          label={label}
          points={points.map(({ day, kg }) => ({ day, value: kg }))}
          levels={levelsAround(points.map(({ kg }) => kg), 1).map((value) => ({ value, label: formatNumber(value, language) }))}
          from={formatShortPastDay(first.day, now, language)}
          to={formatShortPastDay(last.day, now, language)}
          isLarge
        />
      )}
    </Block>
  )
}

/** Every entry, a few at a time, each a button that opens it. One whose form is open stays until it is closed. */
function Entries({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const { results, status, loadMore } = usePaginatedQuery(api.weights.entries, { clientId }, { initialNumItems: AT_FIRST })
  const { list, rest, leave, keep } = useFocusAfterLeaving<HTMLElement>()
  const [openId, setOpenId] = useState<Id<'weights'> | null>(null)
  const [said, setSaid] = useState('')
  const open = useOpenItem(results, openId)
  const shown = withOpen(results, open, 'newest')
  const update = useMutation(api.weights.update)
  const remove = useMutation(api.weights.remove)
  // All that came may be deleted while there are more.
  const isUsedUp = results.length === 0 && status === 'CanLoadMore'
  useEffect(() => {
    if (isUsedUp) loadMore(MORE)
  }, [isUsedUp, loadMore])

  const about = ({ date, addedBy }: Entry) => {
    const day = formatPastDay(date, now, language)
    if (!addedBy) return day
    return addedBy.isMe
      ? t('weights.byMe', { date: day })
      : t('weights.by', { date: day, name: addedBy.name ?? t('home.noName') })
  }

  return (
    <section ref={rest} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      <Said text={said} />
      <h2 className="text-xl font-extrabold md:text-2xl">{t('weights.entries')}</h2>
      {shown.length === 0 && status === 'Exhausted' && <p className="text-lg">{t('weights.none')}</p>}
      {shown.length > 0 && (
        <ul ref={list} className="flex flex-col gap-2">
          {shown.map((entry) => (
            <li key={entry.id} data-id={entry.id} tabIndex={-1} className="outline-none">
              <button
                type="button"
                data-opener
                onClick={() => setOpenId(entry.id)}
                className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 bg-quiet px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
              >
                <span className="min-w-0 wrap-anywhere">
                  <strong className="block text-lg leading-snug">{weightText(entry.kg, language)}</strong> {about(entry)}
                </span>{' '}
                <Pencil role="img" aria-hidden={false} aria-label={t('weights.changeEntry')} className="size-5 flex-none" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ShowMore list={list} status={status} onMore={() => loadMore(MORE)} />
      {open && (
        <WeightSheet
          key={open.id}
          clientId={clientId}
          entry={open}
          onSave={async (changes, seen) => {
            setSaid('')
            await update({ id: open.id, ...changes, seen })
            const { date, kg } = { ...seen, ...changes }
            setSaid(t('weights.saved', { weight: weightText(kg, language), date: formatPastDay(date, now, language) }))
          }}
          onRemove={async () => {
            setSaid('')
            await leave(open.id, () => remove({ id: open.id }))
            setSaid(t('weights.wasRemoved'))
          }}
          onClose={() => {
            keep(open.id)
            setOpenId(null)
          }}
        />
      )}
    </section>
  )
}
