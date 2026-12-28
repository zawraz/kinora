import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import { Block } from '../../components/Block'
import { Choice } from '../../components/Choice'
import { Said } from '../../components/Said'
import { TrendChart } from '../../components/TrendChart'
import { currentLanguage } from '../../i18n'
import { formatPastDay, formatShortPastDay } from '../../lib/dates'
import { ENTRIES_AT_FIRST } from '../../lib/entries'
import { authorName } from '../../lib/names'
import { formatNumber } from '../../lib/progress'
import { levelsAround } from '../../lib/trend'
import { useIsPhone } from '../../lib/useIsPhone'
import { useKept } from '../../lib/useKept'
import { useToday } from '../../lib/useToday'
import { firstDayOf, GRAPH_TIMES, weightText, type GraphTime } from '../../lib/weights'
import { EntryList } from './EntryList'
import { WeightForm, WeightSheet } from './WeightForm'

type Entry = FunctionReturnType<typeof api.weights.entries>['page'][number]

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
  time,
  onTime,
  draft,
  onDraft,
}: {
  clientId: Id<'users'>
  viewer: Role
  /** The client's, as their coach calls them; null when unknown, or for the client. */
  firstName: string | null
  /** What the graph shows. */
  time: GraphTime
  onTime: (time: GraphTime) => void
} & Pick<ComponentProps<typeof WeightForm>, 'draft' | 'onDraft'>) {
  const { t } = useTranslation()
  const isPhone = useIsPhone()
  const last = useQuery(api.weights.last, { clientId })
  if (last === undefined) return <p role="status">{t('backend.connecting')}</p>

  const forCoach = firstName
    ? { title: t('measurements.enterFor', { name: firstName }), hint: t('weights.seen', { name: firstName }) }
    : { title: t('measurements.enterForNoName'), hint: t('weights.seenNoName') }
  const form = (
    <div key="form" className="min-w-0 lg:@min-[51.25rem]:col-start-2">
      <WeightForm
        clientId={clientId}
        last={last}
        draft={draft}
        onDraft={onDraft}
        {...(viewer === 'coach' ? forCoach : { title: t('weights.yours'), hint: t('weights.hint') })}
      />
    </div>
  )
  const graph = (
    <div key="graph" className="min-w-0 lg:@min-[51.25rem]:col-start-1 lg:@min-[51.25rem]:row-span-2 lg:@min-[51.25rem]:row-start-1">
      <WeightGraph clientId={clientId} hasAny={last !== null} time={time} onTime={onTime} />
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
function WeightGraph({
  clientId,
  hasAny,
  time,
  onTime,
}: {
  clientId: Id<'users'>
  hasAny: boolean
  time: GraphTime
  onTime: (time: GraphTime) => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const [hasChosen, setHasChosen] = useState(false)
  const graph = useKept(useQuery(api.weights.graph, { clientId, from: firstDayOf(time, now) }))
  const points = graph?.points ?? []
  const [first, last] = [points[0], points.at(-1)]
  const dayOf = (day: string) => formatPastDay(day, now, language)

  const title =
    graph === undefined
      ? t('weights.weight')
      : !first || !last
        ? t(hasAny ? 'weights.noneInTime' : 'measurements.none')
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
          onTime(value)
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

/** Every entry of the weight. */
function Entries({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const paged = usePaginatedQuery(api.weights.entries, { clientId }, { initialNumItems: ENTRIES_AT_FIRST })
  const update = useMutation(api.weights.update)
  const remove = useMutation(api.weights.remove)

  const about = ({ date, addedBy }: Entry) => {
    const day = formatPastDay(date, now, language)
    if (!addedBy) return day
    return addedBy.isMe
      ? t('weights.byMe', { date: day })
      : t('weights.by', { date: day, name: authorName(t, addedBy.name, addedBy.isAuthorGone) })
  }

  return (
    <EntryList
      paged={paged}
      textOf={(entry) => ({ title: weightText(entry.kg, language), about: about(entry) })}
      remove={(id) => remove({ id })}
      sheetOf={(entry, { onSave, ...actions }) => (
        <WeightSheet
          key={entry.id}
          clientId={clientId}
          entry={entry}
          onSave={(changes, seen) =>
            onSave(async () => {
              await update({ id: entry.id, ...changes, seen })
              const { date, kg } = { ...seen, ...changes }
              return t('weights.saved', { weight: weightText(kg, language), date: formatPastDay(date, now, language) })
            })
          }
          {...actions}
        />
      )}
    />
  )
}
