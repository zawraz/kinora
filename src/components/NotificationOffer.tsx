import { Bell } from 'lucide-react'
import { Moving } from './Moving'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNotifications } from '../lib/notifications'
import { useSaving } from '../lib/useSaving'
import { Alert } from './Alert'
import { Button } from './Button'
import { Leaving } from './Leaving'

const BUTTON = 'min-h-12! flex-1 py-2 text-lg!'

/**
 * Offers to turn notifications on at this device. On an iPhone where they need the app on the home screen,
 * it says how to put it there instead. `onAnswered` is for any answer but an unanswered permission.
 */
export function NotificationOffer({ onAnswered, isCoach = false }: { onAnswered: () => void; isCoach?: boolean }) {
  const { t } = useTranslation()
  const id = useId()
  const notifications = useNotifications()
  const [showsHow, setShowsHow] = useState(false)
  const { save, state } = useSaving(async () => {
    const isOn = await notifications?.turnOn()
    if (isOn || Notification.permission === 'denied') onAnswered()
  })
  return (
    <Moving as="section" aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <Bell aria-hidden className="mt-0.5 size-6 flex-none" />
        <div className="min-w-0">
          <h2 id={id} className="font-sans! text-lg leading-snug font-bold!">
            {t('notifications.offer')}
          </h2>
          <p aria-live="polite">{t(showsHow ? 'notifications.onHomeScreen' : isCoach ? 'notifications.whenCoach' : 'notifications.offerText')}</p>
        </div>
      </div>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <div className="flex gap-3">
        {showsHow ? (
          <Button look="action" className={BUTTON} onClick={onAnswered}>
            {t('unsaved.lostSeen')}
          </Button>
        ) : (
          <>
            <Button
              look="action"
              className={BUTTON}
              disabled={state === 'saving'}
              onClick={() => (notifications?.state === 'onHomeScreen' ? setShowsHow(true) : void save())}
            >
              {t('notifications.turnOn')}
            </Button>
            <Button look="quiet" className={BUTTON} disabled={state === 'saving'} onClick={onAnswered}>
              {t('notifications.notNow')}
            </Button>
          </>
        )}
      </div>
    </Moving>
  )
}

/** For an offer among other things: it comes in once it is open, and what is below slides back once it is not. */
export function InlineOffer({ isOpen, children }: { isOpen: boolean; children: ReactNode }) {
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen && !wasOpen) setWasOpen(true)
  return (
    wasOpen && (
      <Leaving isGone={!isOpen} isNew>
        {children}
      </Leaving>
    )
  )
}
