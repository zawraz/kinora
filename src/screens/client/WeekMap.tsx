import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BODY_PARTS, type BodyPart } from '../../../convex/model/bodyParts'
import { BodyMap, BodyMapLegend } from '../../components/BodyMap'
import { levelOf, setsInWords } from '../../lib/bodyMap'
import { staying, type ClientPage } from '../../lib/progress'
import { TRAINING_COLORS } from '../../lib/trainingColors'
import { SeeSummary } from './SeeSummary'

/** The sets of the week, or of the round just finished, for each body part, and the map's label that says them in words. */
function useWeek({ week, summary }: Pick<ClientPage, 'week' | 'summary'>) {
  const { t } = useTranslation()
  const { bodyParts } = summary ?? week
  const sets = new Map(bodyParts.map((each) => [each.part, each.sets]))
  const setsOf = (part: BodyPart) => sets.get(part) ?? 0
  const worked = BODY_PARTS.filter((part) => setsOf(part) > 0)
  const parts = setsInWords(bodyParts, t)
  const mapLabel = summary
    ? parts
      ? t('review.mapLabel', { parts })
      : t('body.noneText')
    : parts
      ? t('client.mapLabel', { parts })
      : t('client.mapEmpty')
  return { setsOf, worked, mapLabel }
}

/**
 * Which body parts the client has worked this week, and which training still brings the others.
 * Brief, at the end of a training: only the map and its legend.
 */
export function WeekMap({ client, isBrief = false }: { client: ClientPage; isBrief?: boolean }) {
  const { t } = useTranslation()
  const { week, summary } = client
  // A finished round shows only its map and the way on.
  const isShort = isBrief || !!summary
  const trainings = staying(client)
  const { setsOf, worked, mapLabel } = useWeek(client)

  // Each part still to do is listed once, under the first training that works it.
  let left = BODY_PARTS.filter((part) => setsOf(part) === 0)
  const groups = trainings.map(({ id, name, color, exercises }) => {
    const parts = left.filter((part) => exercises.some(({ bodyParts }) => bodyParts.includes(part)))
    left = left.filter((part) => !parts.includes(part))
    return { id: id as string, name, color: TRAINING_COLORS[color], parts }
  })
  groups.push({ id: 'none', name: t('client.notInPlan'), color: 'bg-quiet', parts: left })

  return (
    <section className="flex flex-col gap-5 lg:w-88 lg:flex-none">
      <h2 className="text-2xl font-bold md:text-3xl">
        {summary ? t(`summary.title.${summary.kind}`, { number: summary.number, all: summary.all }) : t('client.thisWeek')}
      </h2>
      {summary && (
        <div className="flex flex-col">
          <SeeSummary summary={summary} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-6 lg:flex-col lg:items-stretch">
        <div className="mx-auto">
          <BodyMap label={mapLabel} fillOf={(part) => levelOf(setsOf(part))} className="h-56 md:h-80" />
        </div>
        <div className="flex flex-auto flex-col gap-4">
          <BodyMapLegend title={t('client.legend')} />
          {!isShort && (
            <dl className="grid grid-cols-2 gap-3">
              <Count label={t('client.setsDone')} value={String(week.sets)} />
              <Count
                label={t('client.partsWorked')}
                value={t('client.ofAll', { done: worked.length, all: BODY_PARTS.length })}
              />
            </dl>
          )}
        </div>
      </div>
      {!isShort && trainings.length > 0 && worked.length < BODY_PARTS.length && (
        <div className="flex flex-col gap-3">
          <h3 className="text-xl font-bold">{t('client.stillToDo')}</h3>
          {groups.map(
            ({ id, name, color, parts }) =>
              parts.length > 0 && (
                <div key={id} className="flex flex-col gap-1.5">
                  <h4 className="font-semibold wrap-anywhere">{name}</h4>
                  <ul className="flex flex-wrap gap-1.5">
                    {parts.map((part) => (
                      <li key={part} className={`rounded-xl px-3 py-1.5 font-medium ${color}`}>
                        {t(`bodyParts.${part}`)}
                      </li>
                    ))}
                  </ul>
                </div>
              ),
          )}
        </div>
      )}
    </section>
  )
}

/** The week, or the round just finished, as the last card of the deck on a phone. `action` is what to go on with. */
export function WeekCard({ client, action }: { client: ClientPage; action: ReactNode }) {
  const { t } = useTranslation()
  const { summary } = client
  const { setsOf, mapLabel } = useWeek(client)
  return (
    <article className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto slab bg-panel p-4">
      <h3 className="font-display text-2xl wrap-anywhere">
        {summary ? t(`summary.title.${summary.kind}`, { number: summary.number, all: summary.all }) : t('client.thisWeek')}
      </h3>
      {/* As at the end of a training: the map straight on the card, at most as tall as there. */}
      <div className="flex justify-center py-2">
        <BodyMap
          label={mapLabel}
          fillOf={(part) => levelOf(setsOf(part))}
          className="h-[clamp(8rem,28dvh,14rem)] min-[23rem]:h-[clamp(8rem,38dvh,19rem)]"
        />
      </div>
      <BodyMapLegend title={t('client.legend')} />
      <div className="mt-auto flex flex-wrap gap-3 empty:hidden">{action}</div>
    </article>
  )
}

function Count({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse justify-end rounded-2xl bg-panel p-4">
      <dt>{label}</dt>
      <dd className="text-2xl font-extrabold md:text-3xl">{value}</dd>
    </div>
  )
}
