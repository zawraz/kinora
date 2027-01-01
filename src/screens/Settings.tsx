import { useAuthActions } from '@convex-dev/auth/react'
import { useMutation, useQuery } from 'convex/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { EffortScale } from '../../convex/model/effort'
import { Back } from '../components/Back'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Moving } from '../components/Moving'
import { Title } from '../components/Title'
import { Warning } from '../components/Warning'
import { currentLanguage, LANGUAGES, setLanguage, type Language } from '../i18n'
import { leaveDeleted } from '../lib/accountDeleted'
import { SCALE_NAMES, useEffortScale } from '../lib/effort'
import { useNotifications } from '../lib/notifications'
import { goBack, goTo, HOME } from '../lib/path'
import { forgetDrafts } from '../lib/unsaved'
import { setTimerSounds, timerSoundsOn } from '../lib/timerSounds'
import { useSaving } from '../lib/useSaving'
import { VERSION } from '../lib/version'
import { DeleteAccount } from './DeleteAccount'

/** Each language in its own words, so people find theirs whatever the app is showing. */
const LANGUAGE_NAMES: Record<Language, string> = { pl: 'Polski', en: 'English' }
const SCALES: readonly EffortScale[] = ['rir', 'rpe']

/** Open to everyone, signed in or not. Without a backend (not `online`) there is only the language. */
export function Settings({ online }: { online: boolean }) {
  const { t } = useTranslation()

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6 md:max-w-5xl md:gap-8">
      <Title>{t('settings.title')}</Title>
      <div className="flex max-w-3xl flex-col slab divide-y-2 divide-ink bg-white">
        <Setting name={t('settings.language')}>
          {LANGUAGES.map((language) => (
            <Choice
              key={language}
              lang={language}
              isChosen={currentLanguage() === language}
              onChoose={() => setLanguage(language)}
            >
              {LANGUAGE_NAMES[language]}
            </Choice>
          ))}
        </Setting>
        {online && <NotificationSetting />}
        {online && <SoundSetting />}
        {online && <EffortSetting />}
        {online && <AccountSetting />}
      </div>
      <Back className="self-start" onBack={goBack} />
      <p className="mt-auto text-sm">
        {t('settings.version', { version: VERSION })}
      </p>
    </main>
  )
}

/** Notifications on this device: a client's, or a coach's about their notes. */
function NotificationSetting() {
  const { t } = useTranslation()
  const notifications = useNotifications()
  const isCoach = useQuery(api.users.me)?.role === 'coach'
  const isOn = notifications?.state === 'on'
  const { save, state } = useSaving(async () => await (isOn ? notifications.turnOff() : notifications?.turnOn()))
  if (!notifications) return null
  const isOff = notifications.state === 'off'
  const isPossible = isOn || isOff
  return (
    <Setting
      name={t('notifications.title')}
      hint={
        <>
          {t(isCoach ? 'notifications.whenCoach' : 'notifications.when')}
          {isOn && ` ${t('notifications.onlyHere')}`}
          {!isPossible && (
            <span className="mt-2 flex items-start gap-2 font-semibold">
              <Warning className="mt-0.5 size-5" />
              <span>{t(`notifications.${notifications.state as 'blocked' | 'onHomeScreen'}`)}</span>
            </span>
          )}
        </>
      }
      hasFailed={state === 'failed'}
    >
      {([false, true] as const).map((each) => (
        <Choice
          key={String(each)}
          isChosen={isOn === each}
          isDisabled={!isPossible}
          onChoose={() => each !== isOn && state !== 'saving' && void save()}
        >
          {t(each ? 'notifications.on' : 'notifications.off')}
        </Choice>
      ))}
    </Setting>
  )
}

/** The sounds of the timers on this device. */
function SoundSetting() {
  const { t } = useTranslation()
  const [isOn, setIsOn] = useState(timerSoundsOn)
  return (
    <Setting name={t('settings.sounds')}>
      {([false, true] as const).map((each) => (
        <Choice
          key={String(each)}
          isChosen={isOn === each}
          onChoose={() => {
            setTimerSounds(each)
            setIsOn(each)
          }}
        >
          {t(each ? 'notifications.on' : 'notifications.off')}
        </Choice>
      ))}
    </Setting>
  )
}

/** The scale a coach and their clients see effort in. It is the coach's to choose, so others have none. */
function EffortSetting() {
  const { t } = useTranslation()
  const isCoach = useQuery(api.users.me)?.role === 'coach'
  const current = useEffortScale()
  const { save, state } = useSaving(useMutation(api.users.setEffortScale))
  if (!isCoach) return null
  return (
    <Setting name={t('settings.effort')} hint={t('settings.effortHint')} hasFailed={state === 'failed'}>
      {SCALES.map((scale) => (
        <Choice key={scale} isChosen={current === scale} onChoose={() => scale !== current && void save({ scale })}>
          {SCALE_NAMES[scale]}
        </Choice>
      ))}
    </Setting>
  )
}

/** The way to delete the account, for everyone signed in, also before they have chosen a role. */
function AccountSetting() {
  const { t } = useTranslation()
  const { signOut } = useAuthActions()
  const me = useQuery(api.users.me)
  const isCoach = me?.role === 'coach'
  const clients = useQuery(api.coachings.clients, isCoach ? {} : 'skip')
  const remove = useMutation(api.accounts.remove)
  const [isOpen, setIsOpen] = useState(false)
  // Here and not in the sheet, which can be closed before the answer.
  const { save, state, forget } = useSaving(async (userId: string) => {
    await remove({})
    leaveDeleted(userId)
    // The server has ended the session; this is for what the device keeps of it. Only then are the
    // screens gone that the drafts are for.
    void Promise.resolve(signOut()).then(forgetDrafts)
  })

  // Deleted on another device or signed out in another tab: the settings are open to everyone, and
  // without this nothing here would seem to change.
  const wasSignedIn = useRef(false)
  useEffect(() => {
    if (me) wasSignedIn.current = true
    else if (me === null && wasSignedIn.current) goTo(HOME)
  }, [me])

  if (!me) return null
  return (
    <Moving className="flex flex-col gap-2.5 p-4 md:px-6 md:py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-sans! text-lg font-bold! md:text-xl">{t('account.title')}</h2>
        <Button
          look="quiet"
          // Nobody confirms without seeing how many clients lose their coach.
          disabled={isCoach && clients === undefined}
          onClick={() => {
            forget()
            setIsOpen(true)
          }}
        >
          {t('account.delete')}
        </Button>
      </div>
      {state === 'failed' && !isOpen && <Alert>{t('client.failed')}</Alert>}
      {isOpen && (
        <DeleteAccount
          isCoach={isCoach}
          clients={clients?.length ?? 0}
          state={state}
          onDelete={() => void save(me.id)}
          onClose={() => {
            forget()
            setIsOpen(false)
          }}
        />
      )}
    </Moving>
  )
}

/** A row of the panel: the setting's name, and its choices beside it. */
function Setting({ name, hint, hasFailed, children }: { name: string; hint?: ReactNode; hasFailed?: boolean; children: ReactNode }) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <Moving className="flex flex-col gap-2.5 p-4 md:px-6 md:py-5">
      <div className="grid items-center gap-x-3 gap-y-2.5 min-[22rem]:grid-cols-[minmax(0,1fr)_auto] md:gap-x-8 md:gap-y-1">
        <h2 id={id} className={`font-sans! text-lg font-bold! md:text-xl ${hint ? 'md:self-end' : ''}`}>
          {name}
        </h2>
        {hint && (
          <p id={`${id}-hint`} className="text-sm min-[22rem]:col-span-2 min-[22rem]:row-start-2 md:col-span-1 md:self-start md:text-base">
            {hint}
          </p>
        )}
        <div
          role="group"
          aria-labelledby={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`flex w-46 min-[22rem]:col-start-2 min-[22rem]:row-start-1 gap-1 bg-quiet p-1 md:w-60 ${hint ? 'md:row-span-2' : ''}`}
        >
          {children}
        </div>
      </div>
      {hasFailed && <Alert>{t('client.failed')}</Alert>}
    </Moving>
  )
}

function Choice({
  lang,
  isChosen,
  isDisabled = false,
  onChoose,
  children,
}: {
  lang?: string
  isChosen: boolean
  isDisabled?: boolean
  onChoose: () => void
  children: string
}) {
  return (
    <button
      type="button"
      lang={lang}
      aria-pressed={isChosen}
      disabled={isDisabled}
      onClick={onChoose}
      className="min-h-11 min-w-0 flex-1 cursor-pointer px-2 font-semibold focus-visible:outline-3 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white disabled:cursor-default disabled:opacity-50 md:text-lg"
    >
      {children}
    </button>
  )
}
