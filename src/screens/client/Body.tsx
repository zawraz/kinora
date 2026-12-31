import { useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { BodyPart } from '../../../convex/model/bodyParts'
import type { Role } from '../../../convex/model/roles'
import { AreaConnecting, AreaHeader } from '../../components/Area'
import { Block } from '../../components/Block'
import { BodyMap, BodyMapLegend } from '../../components/BodyMap'
import { Choice } from '../../components/Choice'
import { MapLayout } from '../../components/MapLayout'
import { Page } from '../../components/Page'
import { Said } from '../../components/Said'
import { levelOf, setsInWords } from '../../lib/bodyMap'
import { BODY, BODY_VIEWS, bodyPath, bodyShown, clientPath, goBack, goTo, usePath } from '../../lib/path'
import { useKept } from '../../lib/useKept'
import { BodyLayers } from './BodyLayers'
import { BodyPlanes } from './BodyPlanes'
import { BodyPoints } from './BodyPoints'
import { ClientConnecting, ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'

type Sets = NonNullable<FunctionReturnType<typeof api.body.sets>>
type Time = Sets['time']
type PartSets = NonNullable<Sets['bodyParts']>[number]

/** A client's body map for their coach, with what is behind its colours, and the points marked on it. */
export function ClientBody({ clientId }: { clientId: string }) {
  const { about, content } = useBody(clientId, 'coach', clientPath(clientId, 'body'))
  if (about === undefined) return <ClientConnecting clientId={clientId} page="body" />
  if (about === null) return <ClientNotFound onBack={goBack} />
  return (
    <Page>
      <ClientHeader clientId={clientId} page="body" name={about.name} />
      {content}
    </Page>
  )
}

/** The client's own. */
export function Body({ clientId }: { clientId: Id<'users'> }) {
  const { about, content } = useBody(clientId, 'client', BODY)
  if (!about) return <AreaConnecting page="body" />
  return (
    <Page>
      <AreaHeader page="body" />
      {content}
    </Page>
  )
}

/**
 * What is below the header: the switch, and what the address says, so that
 * going back and reloading return to it. `about` is whose they are; null for no client of the viewer.
 */
function useBody(clientId: string, viewer: Role, address: string) {
  const { t } = useTranslation()
  const shown = bodyShown(usePath())
  // The layers and planes are the same for everyone; there the sets only tell whose page it is.
  const { sets, setTime } = useSets(clientId, shown !== 'points')
  const points = useKept(useQuery(api.bodyPoints.ofClient, shown === 'points' ? { clientId } : 'skip'))
  const answer = shown === 'points' ? points : sets
  const content = (
    <>
      <Choice
        isTight
        label={t('points.shown')}
        options={BODY_VIEWS.map((value) => ({ value, label: t(`points.views.${value}`) }))}
        value={shown}
        // Not a step of its own for "Back", which leaves the page.
        onChange={(view) => goTo(bodyPath(address, view), { replace: true })}
      />
      {!answer && (shown === 'sets' || shown === 'points') && <p role="status">{t('backend.connecting')}</p>}
      {shown === 'sets' && sets && <BodySets sets={sets} onTime={setTime} />}
      {shown === 'points' && points && <BodyPoints points={points} viewer={viewer} />}
      {shown === 'layers' && <BodyLayers />}
      {shown === 'planes' && <BodyPlanes />}
    </>
  )
  // The header stays while what was switched to loads.
  return { about: answer === undefined ? (sets ?? points ?? undefined) : answer, content }
}

/** The sets over the time chosen last. Until they come, those shown stay, with their own time marked. */
function useSets(clientId: string, isShown: boolean) {
  const [time, setTime] = useState<Time>('week')
  const args = { clientId, time }
  return { sets: useKept(useQuery(api.body.sets, isShown ? args : 'skip')), setTime }
}

/** The map, the part chosen on it, and every part as buttons, which is also the keyboard's way to them. */
function BodySets({ sets: { time, kind, hasLast, hasCycle, bodyParts }, onTime }: { sets: Sets; onTime: (time: Time) => void }) {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState<BodyPart | null>(null)
  const times: Time[] = ['week', ...(hasLast ? (['lastWeek'] as const) : []), ...(hasCycle ? (['cycle'] as const) : [])]
  const named = (time: Time) => (time === 'cycle' ? t('body.wholePlan') : t(`${time === 'week' ? 'cycle.this' : 'cycle.last'}.${kind}`))
  const sorted = bodyParts?.toSorted((a, b) => b.sets - a.sets) ?? []
  // The part shown first stays when the time or the numbers change, as one that was tapped does.
  const most = sorted[0]
  if (chosen === null && most && most.sets > 0) setChosen(most.part)
  const shown = sorted.find(({ part }) => part === chosen)

  // A screen reader hears what the card has changed to: a part chosen, or the same one at another time.
  const [said, setSaid] = useState('')
  const [heardTime, setHeardTime] = useState(time)
  const inWords = ({ part, sets }: PartSets) => `${t(`bodyParts.${part}`)}: ${t('body.sets', { count: sets })}`
  const choose = (part: BodyPart) => {
    setChosen(part)
    setSaid(inWords(sorted.find((each) => each.part === part)!))
  }
  if (time !== heardTime) {
    setHeardTime(time)
    const first = most && most.sets > 0 ? most : undefined
    const now = shown ?? first
    setSaid(`${named(time)}. ${now ? inWords(now) : t(bodyParts ? 'body.noneText' : 'body.tooMuch')}`)
  }

  return (
    <>
      <Said text={said} />
      <MapLayout
        map={
          <>
            <Choice
              label={t('body.time')}
              options={times.map((value) => ({ value, label: named(value) }))}
              value={time}
              onChange={onTime}
            />
            {bodyParts ? (
              <>
                <SetsMap time={time} kind={kind} bodyParts={bodyParts} chosen={chosen} onChoose={choose} />
                <BodyMapLegend title={t('client.legend')} />
                <p className="text-center">{t('body.hint')}</p>
              </>
            ) : (
              <p className="text-lg">{t('body.tooMuch')}</p>
            )}
          </>
        }
      >
        {bodyParts && (
          <>
            {shown ? (
              <PartCard of={shown} kind={kind} />
            ) : (
              <Block title={t('body.none')}>
                <p>{t('body.noneText')}</p>
              </Block>
            )}
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-extrabold md:text-2xl">{t('body.every')}</h2>
              <div className="flex flex-wrap gap-2">
                {sorted.map(({ part, sets }) => (
                  <button
                    key={part}
                    type="button"
                    aria-pressed={part === chosen}
                    onClick={() => choose(part)}
                    className="min-h-11 cursor-pointer rounded-xl bg-quiet px-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-action aria-pressed:text-white"
                  >
                    {t(`bodyParts.${part}`)}: {sets}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </MapLayout>
    </>
  )
}

/** The body map with the chosen part in black. Its label says the numbers in words. */
function SetsMap({
  time,
  kind,
  bodyParts,
  chosen,
  onChoose,
}: {
  time: Time
  kind: Sets['kind']
  bodyParts: PartSets[]
  chosen: BodyPart | null
  onChoose: (part: BodyPart) => void
}) {
  const { t } = useTranslation()
  const setsOf = new Map(bodyParts.map(({ part, sets }) => [part, sets]))
  const parts = setsInWords(bodyParts, t)
  const isNow = time === 'week'
  const label = parts
    ? t(isNow ? `client.mapLabel.${kind}` : 'review.mapLabel', { parts })
    : t(isNow ? `client.mapEmpty.${kind}` : 'body.noneText')
  return (
    <div className="flex justify-center py-2">
      <BodyMap
        label={label}
        fillOf={(part) => (part === chosen ? 'fill-action' : levelOf(setsOf.get(part) ?? 0))}
        onToggle={onChoose}
        className="h-80 max-[22rem]:h-64 md:@min-[28rem]:h-120"
      />
    </div>
  )
}

/** One part: its number of sets, the exercises they are of, and how it was the cycle or week before. */
function PartCard({ of: { part, sets, before, exercises }, kind }: { of: PartSets; kind: Sets['kind'] }) {
  const { t } = useTranslation()
  return (
    <Block
      title={t(`bodyParts.${part}`)}
      aside={<strong className="flex-none text-2xl font-extrabold">{t('body.sets', { count: sets })}</strong>}
      look="bg-signal"
    >
      {exercises.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {exercises.map(({ name, missing, training, sets }, index) => (
            <li key={index} className="flex items-center justify-between gap-3 border-2 border-ink bg-white/70 px-4 py-2">
              <span className="min-w-0 wrap-anywhere">
                <strong className="block text-lg leading-snug">{missing ? t(`client.missing.${missing}`) : name}</strong>
                {training}
              </span>
              <strong className="flex-none">{t('body.sets', { count: sets })}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('body.noSets')}</p>
      )}
      {before !== null && (
        <p>
          {sets === before
            ? t(`body.asMany.${kind}`)
            : t(`body.${sets > before ? 'more' : 'fewer'}.${kind}`, { number: Math.abs(sets - before) })}
        </p>
      )}
    </Block>
  )
}
