import { useConvexAuth, useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../convex/_generated/api'
import { Message } from './components/Message'
import { ChooseRole } from './screens/ChooseRole'
import { Home } from './screens/Home'
import { SignIn } from './screens/SignIn'

function SignedIn() {
  const { t } = useTranslation()
  const me = useQuery(api.users.me)
  if (me === undefined) return <Message>{t('backend.connecting')}</Message>
  if (me === null) return <SignIn />
  if (me.role === null) return <ChooseRole isAdmin={me.isAdmin} />
  return <Home name={me.name} role={me.role} isAdmin={me.isAdmin} />
}

function Online() {
  const { t } = useTranslation()
  const { isLoading, isAuthenticated } = useConvexAuth()
  if (isLoading) return <Message>{t('backend.connecting')}</Message>
  return isAuthenticated ? <SignedIn /> : <SignIn />
}

export default function App({ online }: { online: boolean }) {
  const { t } = useTranslation()
  return online ? <Online /> : <Message>{t('backend.missing')}</Message>
}
