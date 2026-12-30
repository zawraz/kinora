import { useMutation, useQuery } from 'convex/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Connecting } from '../components/Connecting'
import { QrCode } from '../components/QrCode'
import { SplitScreen } from '../components/SplitScreen'
import { Title } from '../components/Title'
import { goTo, HOME, invitationLink } from '../lib/path'
import { useSaving } from '../lib/useSaving'

/** The coach's invitation: a QR code to scan on the spot, and the same link to send. */
export function Invite() {
  const { t } = useTranslation()
  const code = useQuery(api.invitations.mine)
  const create = useMutation(api.invitations.create)
  const { save: make, state } = useSaving(() => create())

  // The first visit makes the invitation. A second call would change nothing.
  const missing = code === null
  useEffect(() => {
    if (missing) void make()
  }, [missing])

  if (code) return <Invitation link={invitationLink(code)} />
  if (state !== 'failed') return <Connecting />
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 md:max-w-xl">
      <Alert>{t('invite.failed')}</Alert>
      <Button onClick={() => void make()}>{t('invite.retry')}</Button>
      <Button look="quiet" className="max-md:hidden" onClick={() => goTo(HOME)}>
        {t('invite.back')}
      </Button>
    </main>
  )
}

function Invitation({ link }: { link: string }) {
  const { t } = useTranslation()
  const [copy, setCopy] = useState<{ link: string; worked: boolean } | null>(null)
  const [isReplacing, setIsReplacing] = useState(false)
  // Only what happened to the link on screen counts: a new one has not been copied yet.
  const copied = copy?.link === link ? copy.worked : null

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopy({ link, worked: true })
    } catch (error) {
      console.error('Copying the link failed:', error)
      setCopy({ link, worked: false })
    }
  }

  const shareLink = async () => {
    try {
      await navigator.share({ text: t('invite.shareText'), url: link })
    } catch (error) {
      // Closing the system's share sheet lands here too.
      if ((error as Error).name !== 'AbortError') console.error('Sharing the link failed:', error)
    }
  }

  return (
    <SplitScreen picture={<QrCode text={link} label={t('invite.qrLabel')} />}>
      <Title>{t('invite.title')}</Title>
      <p className="text-lg md:text-2xl">{t('invite.lead')}</p>
      <p className="rounded-2xl bg-quiet p-4 wrap-anywhere select-all md:text-xl">{link}</p>
      {isReplacing ? (
        <ReplaceLink onClose={() => setIsReplacing(false)} />
      ) : (
        <div className="mt-auto flex flex-col gap-4 md:mt-0">
          {copied === false && <Alert>{t('invite.copyFailed')}</Alert>}
          <div className="flex flex-wrap gap-3 *:flex-auto *:basis-36">
            <Button look="action" onClick={() => void copyLink()}>
              <span role="status">{t(copied ? 'invite.copied' : 'invite.copy')}</span>
            </Button>
            {'share' in navigator && <Button onClick={() => void shareLink()}>{t('invite.share')}</Button>}
          </div>
          <div className="flex flex-wrap gap-3 *:flex-auto *:basis-36">
            <Button look="quiet" onClick={() => setIsReplacing(true)}>
              {t('invite.replace')}
            </Button>
            <Button look="quiet" className="max-md:hidden" onClick={() => goTo(HOME)}>
              {t('invite.back')}
            </Button>
          </div>
        </div>
      )}
    </SplitScreen>
  )
}

/** Asks before replacing the link, because the QR codes and links already handed out stop working. */
function ReplaceLink({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const replace = useMutation(api.invitations.replace)
  const { save, state } = useSaving(async () => {
    await replace()
    onClose()
  })

  return (
    <div className="mt-auto flex flex-col gap-4 md:mt-0">
      <Alert>{t(state === 'failed' ? 'invite.replaceFailed' : 'invite.replaceWarning')}</Alert>
      <div className="flex flex-wrap gap-3 *:flex-auto *:basis-36">
        <Button disabled={state === 'saving'} onClick={() => void save()}>
          {t('invite.replace')}
        </Button>
        <Button look="quiet" onClick={onClose}>
          {t('invite.keep')}
        </Button>
      </div>
    </div>
  )
}
