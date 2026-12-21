import { useConvexAuth, useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../convex/_generated/api'
import { Message } from './components/Message'
import { RoleSwitch } from './components/RoleSwitch'
import { INVITE, invitationCode, usePath } from './lib/path'
import { ChooseRole } from './screens/ChooseRole'
import { Home } from './screens/Home'
import { Invite } from './screens/Invite'
import { Join } from './screens/Join'
import { SignIn } from './screens/SignIn'

function SignedIn() {
  const { t } = useTranslation()
  const path = usePath()
  const me = useQuery(api.users.me)
  if (me === undefined) return <Message>{t('backend.connecting')}</Message>
  if (me === null) return <SignIn />
  if (me.role === null) return <ChooseRole isAdmin={me.isAdmin} />
  return (
    <>
      {path === INVITE && me.role === 'coach' ? <Invite /> : <Home name={me.name} role={me.role} />}
      {me.isAdmin && <RoleSwitch role={me.role} />}
    </>
  )
}

function Online() {
  const { t } = useTranslation()
  const { isLoading, isAuthenticated } = useConvexAuth()
  const code = invitationCode(usePath())
  if (isLoading) return <Message>{t('backend.connecting')}</Message>
  if (code) return <Join code={code} />
  return isAuthenticated ? <SignedIn /> : <SignIn />
}

export default function App({ online }: { online: boolean }) {
  const { t } = useTranslation()
  return online ? <Online /> : <Message>{t('backend.missing')}</Message>
}
