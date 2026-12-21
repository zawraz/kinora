import { useConvexAuth, useMutation, useQuery } from 'convex/react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { CardFan } from '../components/CardFan'
import { GoogleButton } from '../components/GoogleButton'
import { Message } from '../components/Message'
import { SplitScreen } from '../components/SplitScreen'
import { Title } from '../components/Title'
import { goTo, HOME } from '../lib/path'
import { useSaving } from '../lib/useSaving'

/** Where a coach's link and QR code lead, whether or not the person is signed in. */
export function Join({ code }: { code: string }) {
  const { t } = useTranslation()
  const { isAuthenticated } = useConvexAuth()
  const invitation = useQuery(api.invitations.open, { code })
  const accept = useMutation(api.invitations.accept)
  const { save, state } = useSaving(() => accept({ code }))

  // Right after accepting, and for anyone who opens the link again later.
  const status = invitation === null ? 'invalid' : invitation?.status
  const joined = status === 'joined'
  useEffect(() => {
    if (joined) goTo(HOME, { replace: true })
  }, [joined])

  if (status === undefined || status === 'joined') return <Message>{t('backend.connecting')}</Message>

  const isOpen = status === 'open'
  return (
    <SplitScreen picture={<CardFan />}>
      <strong className="text-2xl font-extrabold md:text-3xl">{t('appTitle')}</strong>
      <Title>
        {!invitation
          ? t('join.invalidTitle')
          : invitation.coachName
            ? t('join.title', { name: invitation.coachName })
            : t('join.titleNoName')}
      </Title>
      <p className="text-lg md:text-2xl">{t(isOpen && isAuthenticated ? 'join.ready' : `join.${status}`)}</p>
      <div className="mt-auto flex flex-col gap-4 md:mt-4">
        {state === 'failed' && <Alert>{t('join.failed')}</Alert>}
        {!isOpen ? (
          <Button onClick={() => goTo(HOME)}>{t('join.home')}</Button>
        ) : isAuthenticated ? (
          <Button disabled={state === 'saving'} onClick={() => void save()}>
            {t('join.accept')}
          </Button>
        ) : (
          <GoogleButton />
        )}
      </div>
    </SplitScreen>
  )
}
