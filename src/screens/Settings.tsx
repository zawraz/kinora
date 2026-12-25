import { useMutation, useQuery } from 'convex/react'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { EffortScale } from '../../convex/model/effort'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Title } from '../components/Title'
import { currentLanguage, LANGUAGES, setLanguage, type Language } from '../i18n'
import { SCALE_NAMES, useEffortScale } from '../lib/effort'
import { goBack } from '../lib/path'
import { useSaving } from '../lib/useSaving'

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
        {online && <EffortSetting />}
      </div>
      <Button look="quiet" className="self-start" onClick={goBack}>
        {t('settings.back')}
      </Button>
    </main>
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

/** A row of the panel: the setting's name, and its choices beside it. */
function Setting({ name, hint, hasFailed, children }: { name: string; hint?: string; hasFailed?: boolean; children: ReactNode }) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="flex flex-col gap-2.5 p-4 md:px-6 md:py-5">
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
          aria-describedby={hint && `${id}-hint`}
          className={`flex w-46 min-[22rem]:col-start-2 min-[22rem]:row-start-1 gap-1 bg-quiet p-1 md:w-60 ${hint ? 'md:row-span-2' : ''}`}
        >
          {children}
        </div>
      </div>
      {hasFailed && <Alert>{t('client.failed')}</Alert>}
    </div>
  )
}

function Choice({
  lang,
  isChosen,
  onChoose,
  children,
}: {
  lang?: string
  isChosen: boolean
  onChoose: () => void
  children: string
}) {
  return (
    <button
      type="button"
      lang={lang}
      aria-pressed={isChosen}
      onClick={onChoose}
      className="min-h-11 min-w-0 flex-1 cursor-pointer px-2 font-semibold focus-visible:outline-3 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white md:text-lg"
    >
      {children}
    </button>
  )
}
