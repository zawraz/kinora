import { useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../convex/_generated/dataModel'
import { api } from '../../convex/_generated/api'
import { Blocks } from '../components/Block'
import { Connecting } from '../components/Connecting'
import { Page } from '../components/Page'
import { Title } from '../components/Title'
import { WaysIn } from '../components/WayIn'
import { currentLanguage } from '../i18n'
import { formatWeek, weekStart } from '../lib/dates'
import { BODY, goTo, HOME, MEASUREMENTS, REMARKS, TESTS } from '../lib/path'
import { hasTrainings } from '../lib/plan'
import { useDoneDraftsEnd } from '../lib/useDoneDraft'
import { useKept } from '../lib/useKept'
import { useToday } from '../lib/useToday'
import { BodyWayIn } from './client/BodyWayIn'
import { GoalsNow } from './client/Goals'
import { Plan } from './client/Plan'
import { LastVisit } from './client/Visits'
import { TestsWayIn } from './client/TestsWayIn'
import { WeightWayIn } from './client/WeightWayIn'
import { CoachToast } from './CoachToast'
import { UnfinishedTimers } from './UnfinishedTimers'
import { WeekAndBody } from './WeekAndBody'

type Place = NonNullable<FunctionReturnType<typeof api.comments.placeOf>>

/**
 * Where a client lands: their trainings, or how to get them. A notification about an answer opens the
 * `comment` it is to. One without a place there is among all of their remarks.
 */
export function ClientHome({ comment = null, ...client }: { id: Id<'users'>; firstName: string | null; comment?: string | null }) {
  const place = useQuery(api.comments.placeOf, comment ? { id: comment } : 'skip')
  useEffect(() => {
    if (comment && place === null) goTo(REMARKS, { replace: true })
  }, [comment, place])
  // What is on the screen stays until the place is known, and also once the comment is closed.
  const [shown, setShown] = useState<{ comment: string | null; place?: Place; times: number }>({ comment: null, times: 0 })
  if (comment !== shown.comment && (comment === null || place)) {
    setShown({ comment, place: place ?? undefined, times: shown.times + (comment === null ? 0 : 1) })
  }
  if (comment && shown.times === 0) return <Connecting />
  return <Trainings key={shown.times} {...client} place={shown.place} />
}

function Trainings({ id, firstName, place }: { id: Id<'users'>; firstName: string | null; place?: Place }) {
  const { t } = useTranslation()
  const week = weekStart(useToday())
  const [step, setStep] = useState(place?.step ?? undefined)
  const page = useKept(useQuery(api.trainings.ofClient, { clientId: id, weekStart: week, step }))
  useDoneDraftsEnd(page)
  const coach = useQuery(api.coachings.coach)
  const greeting = <Title>{firstName ? t('home.greeting', { name: firstName }) : t('home.greetingNoName')}</Title>
  const yourCoach = coach && (
    <p>
      {t('home.yourCoach')}: <strong>{coach.name ?? t('home.noName')}</strong>
    </p>
  )

  if (page && !hasTrainings(page)) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6 md:max-w-5xl md:justify-center md:gap-8">
        {/* On a phone it takes the whole first screen, less the page's padding, and the rest comes below. */}
        <div className="flex flex-col gap-6 max-lg:min-h-[calc(100dvh-var(--spacing-header)-3rem)] md:justify-center md:gap-8">
          {greeting}
          {coach !== undefined && (
            <section className="flex flex-col gap-2 slab bg-card-b p-6 text-lg md:p-10 md:text-2xl">
              <p>{t(coach ? 'home.client' : 'home.noCoach')}</p>
              {yourCoach}
            </section>
          )}
          <UnfinishedTimers client={page} />
          <CoachToast />
        </div>
        {coach && <WeekAndBody clientId={id} hasCoach />}
        {/* Without a coach there is no one to tell anything, but the weight, the body map, the goals and the visits are still theirs. */}
        {coach === null && (
          <>
            <WaysIn>
              <WeightWayIn clientId={id} path={MEASUREMENTS} />
              <BodyWayIn clientId={id} path={BODY} />
              <TestsWayIn clientId={id} path={TESTS} />
            </WaysIn>
            <Blocks>
              <GoalsNow clientId={id} />
              <LastVisit />
            </Blocks>
          </>
        )}
      </main>
    )
  }
  return (
    // On a phone the page is as tall as the window, and the first screen in it too, so that the deck of
    // trainings reaches its footer. The rest comes below.
    <Page className="max-lg:h-[calc(100dvh-var(--spacing-header))] max-lg:flex-none max-lg:overflow-y-auto max-lg:pb-0">
      <div className="flex flex-col gap-6 max-lg:min-h-full max-lg:flex-none md:gap-8">
        <div>
          {/* A phone has no room for the greeting; screen readers still get the page's heading. */}
          <div className="max-lg:sr-only">{greeting}</div>
          {page && (
            <div className="flex flex-wrap gap-x-6 pt-1 text-lg md:text-2xl">
              <p>{t('client.week', { week: formatWeek(week, currentLanguage()) })}</p>
              {yourCoach}
            </div>
          )}
        </div>
        {page && page.current === null && (
          <p className="slab bg-card-b p-6 text-lg md:p-8 md:text-2xl">{t(coach ? 'home.cycleOver' : 'home.cycleOverNoCoach')}</p>
        )}
        {page && <UnfinishedTimers client={page} />}
        <CoachToast hasPlan />
        {page && (
          <Plan
            client={page}
            onShow={setStep}
            first={place && { at: 'comments', ...place }}
            onFirstClosed={() => goTo(HOME, { replace: true })}
          />
        )}
      </div>
      {page && <WeekAndBody clientId={id} hasCoach={!!coach} />}
    </Page>
  )
}
