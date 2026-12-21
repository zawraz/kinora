import { useTranslation } from 'react-i18next'
import { BODY_PARTS, type BodyPart } from '../../../convex/model/bodyParts'
import { BodyMap, levelOf, LEVELS } from '../../components/BodyMap'
import type { ClientPage } from '../../lib/progress'
import { TRAINING_COLORS } from '../../lib/trainingColors'

/** Which body parts the client has worked this week, and which training still brings the others. */
export function WeekMap({ client: { week, trainings } }: { client: ClientPage }) {
  const { t } = useTranslation()
  const sets = new Map(week.bodyParts.map((each) => [each.part, each.sets]))
  const setsOf = (part: BodyPart) => sets.get(part) ?? 0
  const worked = BODY_PARTS.filter((part) => setsOf(part) > 0)
  const mapLabel =
    worked.length > 0
      ? t('client.mapLabel', { parts: worked.map((part) => `${t(`bodyParts.${part}`)}: ${setsOf(part)}`).join(', ') })
      : t('client.mapEmpty')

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
      <h2 className="text-2xl font-bold md:text-3xl">{t('client.thisWeek')}</h2>
      <div className="flex flex-wrap items-center gap-6 lg:flex-col lg:items-stretch">
        <div className="mx-auto">
          <BodyMap label={mapLabel} fillOf={(part) => levelOf(setsOf(part))} className="h-56 md:h-80" />
        </div>
        <div className="flex flex-auto flex-col gap-4">
          <Legend />
          <dl className="grid grid-cols-2 gap-3">
            <Count label={t('client.setsDone')} value={String(week.sets)} />
            <Count
              label={t('client.partsWorked')}
              value={t('client.ofAll', { done: worked.length, all: BODY_PARTS.length })}
            />
          </dl>
        </div>
      </div>
      {trainings.length > 0 && worked.length < BODY_PARTS.length && (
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

function Count({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse justify-end rounded-2xl bg-panel p-4">
      <dt>{label}</dt>
      <dd className="text-2xl font-extrabold md:text-3xl">{value}</dd>
    </div>
  )
}

function Legend() {
  const { t } = useTranslation()
  return (
    <div aria-hidden className="flex flex-wrap items-center justify-center gap-2">
      {t('client.legendNone')}
      <span className="flex gap-1">
        {LEVELS.map((level) => (
          <svg key={level} viewBox="0 0 26 14" className={`h-3.5 ${level} stroke-map-line`}>
            <rect x="0.5" y="0.5" width="25" height="13" rx="4" />
          </svg>
        ))}
      </span>
      {t('client.legendMany')}
    </div>
  )
}
