import { useTranslation } from 'react-i18next'
import { BODY_PARTS, type BodyPart } from '../../../convex/model/bodyParts'
import { BodyMap, BodyMapLegend, levelOf } from '../../components/BodyMap'
import type { ClientPage } from '../../lib/progress'
import { TRAINING_COLORS } from '../../lib/trainingColors'
import { RoundVolume, SeeSummary } from './RoundVolume'

/** The sets of the week for each body part, and the map's label that says them in words. */
function useWeek({ week }: Pick<ClientPage, 'week'>) {
  const { t } = useTranslation()
  const sets = new Map(week.bodyParts.map((each) => [each.part, each.sets]))
  const setsOf = (part: BodyPart) => sets.get(part) ?? 0
  const worked = BODY_PARTS.filter((part) => setsOf(part) > 0)
  const mapLabel =
    worked.length > 0
      ? t('client.mapLabel', { parts: worked.map((part) => `${t(`bodyParts.${part}`)}: ${setsOf(part)}`).join(', ') })
      : t('client.mapEmpty')
  return { setsOf, worked, mapLabel }
}

/** The trainings of the round the client is at that are neither completed nor skipped yet. */
export const leftOf = ({ trainings, current, shown }: Pick<ClientPage, 'trainings' | 'current' | 'shown'>) =>
  current !== null && current === shown ? trainings.filter(({ decision }) => !decision).map(({ name }) => name) : []

/**
 * Which body parts the client has worked this week, and which training still brings the others.
 * Brief, at the end of a training: only the map and its legend.
 */
export function WeekMap({ client, isBrief = false }: { client: ClientPage; isBrief?: boolean }) {
  const { t } = useTranslation()
  const { trainings, week, summary } = client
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
        <div className="flex flex-col gap-3">
          <RoundVolume summary={summary} kind={summary.kind} left={[]} />
          <SeeSummary summary={summary} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-6 lg:flex-col lg:items-stretch">
        <div className="mx-auto">
          <BodyMap label={mapLabel} fillOf={(part) => levelOf(setsOf(part))} className="h-56 md:h-80" />
        </div>
        <div className="flex flex-auto flex-col gap-4">
          <BodyMapLegend title={t('client.legend')} />
          {!isBrief && (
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
      {!isBrief && trainings.length > 0 && worked.length < BODY_PARTS.length && (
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

/**
 * The week as the last card of the deck on a phone: the body map, and the volume of the round
 * against the one before once it is over.
 */
export function WeekCard({ client }: { client: ClientPage }) {
  const { t } = useTranslation()
  const { summary, cycle } = client
  const { setsOf, mapLabel } = useWeek(client)
  return (
    <article className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto slab bg-panel p-4">
      <h3 className="font-display text-2xl wrap-anywhere">
        {summary ? t(`summary.title.${summary.kind}`, { number: summary.number, all: summary.all }) : t('client.thisWeek')}
      </h3>
      {/* As at the end of a training: the map straight on the card, at most as tall as there. */}
      <div className="flex justify-center py-2">
        <BodyMap label={mapLabel} fillOf={(part) => levelOf(setsOf(part))} className="h-[clamp(8rem,28dvh,14rem)]" />
      </div>
      <BodyMapLegend title={t('client.legend')} />
      <RoundVolume summary={summary} kind={cycle.kind} left={leftOf(client)} />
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
