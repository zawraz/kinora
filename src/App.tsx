import { useConvexAuth, useQuery } from 'convex/react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../convex/_generated/api'
import { ClientFooter } from './components/ClientNav'
import { CoachNav } from './components/CoachNav'
import { Header } from './components/Header'
import { Connecting } from './components/Connecting'
import { Message } from './components/Message'
import { RoleSwitch } from './components/RoleSwitch'
import { useDeletedElsewhere } from './lib/accountDeleted'
import { useNotificationsInStep } from './lib/notifications'
import { useDraftsEnd } from './lib/useDraftsEnd'
import {
  EARLIER_REPORTS,
  GOALS,
  goTo,
  HOME,
  INVITE,
  MEASURE,
  MEASUREMENTS,
  NOTES,
  invitationCode,
  openedClient,
  openedComment,
  planId,
  PLANS,
  REMARKS,
  REPORT,
  REVIEWS,
  SETTINGS,
  SIZES,
  TESTS,
  trainingId,
  usePath,
  VISITS,
  isOwnBody,
} from './lib/path'
import { Body, ClientBody } from './screens/client/Body'
import { Client } from './screens/client/Client'
import { ClientGoals, Goals } from './screens/client/Goals'
import { ClientMeasurements, Measurements } from './screens/client/Measurements'
import { ClientRemarks, Remarks } from './screens/client/Remarks'
import { ClientVisits, Visits } from './screens/client/Visits'
import { ChooseRole } from './screens/ChooseRole'
import { ClientHome } from './screens/ClientHome'
import { Home } from './screens/Home'
import { Invite } from './screens/Invite'
import { Join } from './screens/Join'
import { Notebook } from './screens/Notebook'
import { Plans } from './screens/Plans'
import { PreparedPlan } from './screens/PreparedPlan'
import { ClientReport } from './screens/report/ClientReport'
import { EarlierReports } from './screens/report/EarlierReports'
import { Report } from './screens/report/Report'
import { Review } from './screens/Review'
import { Settings } from './screens/Settings'
import { SignIn } from './screens/SignIn'
import { ClientTests, Tests } from './screens/tests/Tests'
import { Workout } from './screens/Workout'

/** At the address of a screen that is gone: opens the one that has what it had. */
function Moved({ to }: { to: string }) {
  useEffect(() => goTo(to, { replace: true }), [to])
  return null
}

function SignedIn() {
  const path = usePath()
  const me = useQuery(api.users.me)
  useDraftsEnd(me)
  if (me === undefined) return <Connecting />
  if (me === null) return <SignIn />
  if (me.role === null) return <ChooseRole isAdmin={me.isAdmin} />
  if (path === INVITE && me.role === 'coach') return <Invite />
  const client = openedClient(path)
  if (client && me.role === 'coach') {
    const { id, page } = client
    if (page === 'review') return <Review key={id} clientId={id} />
    if (page === 'report') return <ClientReport key={id} clientId={id} />
    if (page === 'remarks') return <ClientRemarks key={id} clientId={id} />
    if (page === 'goals') return <ClientGoals key={id} clientId={id} />
    if (page === 'visits') return <ClientVisits key={id} clientId={id} />
    if (page === 'body') return <ClientBody key={id} clientId={id} />
    if (page === 'measurements') return <ClientMeasurements key={id} clientId={id} />
    if (page === 'tests') return <ClientTests key={id} clientId={id} userId={me.id} />
    return <Client key={id} id={id} />
  }
  const plan = planId(path)
  if (plan && me.role === 'coach') return <PreparedPlan key={plan} id={plan} />
  if (path === PLANS && me.role === 'coach') return <Plans />
  if (path === NOTES && me.role === 'coach') return <Notebook />
  if (path === REVIEWS && me.role === 'coach') return <Moved to={HOME} />
  if (me.role === 'coach') return <Home />
  const training = trainingId(path)
  if (training) return <Workout key={training} id={training} clientId={me.id} />
  if (path === REPORT) return <Report clientId={me.id} />
  if (path === EARLIER_REPORTS) return <EarlierReports clientId={me.id} />
  if (path === REMARKS) return <Remarks clientId={me.id} />
  if (path === GOALS) return <Goals clientId={me.id} />
  if (path === VISITS) return <Visits />
  if (isOwnBody(path)) return <Body clientId={me.id} />
  if (path === MEASUREMENTS || path === MEASUREMENTS + SIZES || path === MEASUREMENTS + MEASURE) return <Measurements clientId={me.id} />
  if (path === TESTS || path.startsWith(`${TESTS}/`)) return <Tests clientId={me.id} />
  return <ClientHome id={me.id} firstName={me.firstName} comment={openedComment(path)} />
}

function Online() {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const code = invitationCode(usePath())
  if (isLoading) return <Connecting />
  if (code) return <Join code={code} />
  return isAuthenticated ? <SignedIn /> : <SignIn />
}

/** Beside every screen. Someone opening an invitation is about to be a client. */
function Navigation() {
  const { isAuthenticated } = useConvexAuth()
  const me = useQuery(api.users.me)
  const isJoining = invitationCode(usePath()) !== null
  if (!isAuthenticated || isJoining || !me?.role) return null
  return me.role === 'coach' ? <CoachNav /> : <ClientFooter />
}

/** On top of every screen, for admins only. */
function AdminTools() {
  const me = useQuery(api.users.me)
  return me?.isAdmin && me.role ? <RoleSwitch role={me.role} /> : null
}

/** On every screen, also the settings and an invitation. */
function DeletedElsewhere() {
  useDeletedElsewhere()
  return null
}

/** On every screen, also the settings, where the language is chosen. */
function NotificationLanguage() {
  useNotificationsInStep()
  return null
}

export default function App({ online }: { online: boolean }) {
  const { t } = useTranslation()
  const path = usePath()

  return (
    <div className="app-frame flex min-h-dvh flex-col pt-header pb-(--footer) pl-(--pane)">
      <Header online={online} />
      {path === SETTINGS ? <Settings online={online} /> : online ? <Online /> : <Message>{t('backend.missing')}</Message>}
      {online && <Navigation />}
      {online && <AdminTools />}
      {online && <DeletedElsewhere />}
      {online && <NotificationLanguage />}
    </div>
  )
}
