import { useConvexAuth, useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../convex/_generated/api'
import { Header } from './components/Header'
import { Message } from './components/Message'
import { RoleSwitch } from './components/RoleSwitch'
import { clientId, INVITE, invitationCode, SETTINGS, trainingId, usePath } from './lib/path'
import { Client } from './screens/client/Client'
import { ChooseRole } from './screens/ChooseRole'
import { ClientHome } from './screens/ClientHome'
import { Home } from './screens/Home'
import { Invite } from './screens/Invite'
import { Join } from './screens/Join'
import { Settings } from './screens/Settings'
import { SignIn } from './screens/SignIn'
import { Workout } from './screens/Workout'

function SignedIn() {
  const { t } = useTranslation()
  const path = usePath()
  const me = useQuery(api.users.me)
  if (me === undefined) return <Message>{t('backend.connecting')}</Message>
  if (me === null) return <SignIn />
  if (me.role === null) return <ChooseRole isAdmin={me.isAdmin} />
  if (path === INVITE && me.role === 'coach') return <Invite />
  const client = clientId(path)
  if (client && me.role === 'coach') return <Client key={client} id={client} />
  if (me.role === 'coach') return <Home name={me.name} />
  const training = trainingId(path)
  if (training) return <Workout key={training} id={training} clientId={me.id} />
  return <ClientHome id={me.id} name={me.name} />
}

function Online() {
  const { t } = useTranslation()
  const { isLoading, isAuthenticated } = useConvexAuth()
  const code = invitationCode(usePath())
  if (isLoading) return <Message>{t('backend.connecting')}</Message>
  if (code) return <Join code={code} />
  return isAuthenticated ? <SignedIn /> : <SignIn />
}

/** On top of every screen, for admins only. */
function AdminTools() {
  const me = useQuery(api.users.me)
  return me?.isAdmin && me.role ? <RoleSwitch role={me.role} /> : null
}

export default function App({ online }: { online: boolean }) {
  const { t } = useTranslation()
  const path = usePath()

  return (
    <div className="flex min-h-dvh flex-col pt-header">
      <Header online={online} />
      {path === SETTINGS ? <Settings /> : online ? <Online /> : <Message>{t('backend.missing')}</Message>}
      {online && <AdminTools />}
    </div>
  )
}
