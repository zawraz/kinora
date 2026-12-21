import { useTranslation } from 'react-i18next'
import { Button } from '../components/Button'
import { Title } from '../components/Title'
import { currentLanguage, LANGUAGES, setLanguage, type Language } from '../i18n'
import { goBack } from '../lib/path'

/** Each language in its own words, so people find theirs whatever the app is showing. */
const LANGUAGE_NAMES: Record<Language, string> = { pl: 'Polski', en: 'English' }

/** Open to everyone, signed in or not. */
export function Settings() {
  const { t } = useTranslation()

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6 md:max-w-5xl md:gap-8">
      <Title>{t('settings.title')}</Title>
      <LanguageSetting />
      <Button look="quiet" className="self-start" onClick={goBack}>
        {t('settings.back')}
      </Button>
    </main>
  )
}

function LanguageSetting() {
  const { t } = useTranslation()

  return (
    <fieldset>
      <legend className="pb-4 text-2xl font-bold md:text-3xl">{t('settings.language')}</legend>
      <div className="grid gap-3 md:grid-cols-2 md:gap-4">
        {LANGUAGES.map((language) => (
          <label
            key={language}
            lang={language}
            className="flex min-h-16 cursor-pointer items-center gap-4 rounded-3xl bg-quiet px-6 text-xl font-semibold has-checked:bg-card-a has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-action md:min-h-24 md:px-8 md:text-2xl"
          >
            <input
              type="radio"
              name="language"
              checked={currentLanguage() === language}
              onChange={() => setLanguage(language)}
              className="size-6 accent-ink outline-none"
            />
            {LANGUAGE_NAMES[language]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
