import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en } from './en'
import { pl } from './pl'

export type Language = 'pl' | 'en'
export const LANGUAGES: readonly Language[] = ['pl', 'en']

export const LANGUAGE_STORAGE_KEY = 'kinora:language:v1'

/** The language chosen in the app; before any choice, Polish on a Polish phone and English elsewhere. */
export function loadLanguage(
  storage: Storage | undefined = globalThis.localStorage,
  languages: readonly string[] = globalThis.navigator?.languages ?? [],
): Language {
  try {
    const stored = storage?.getItem(LANGUAGE_STORAGE_KEY)
    if (stored === 'pl' || stored === 'en') return stored
  } catch {
    // Private mode or blocked storage: fall back to the phone's language.
  }
  return languages.some((tag) => tag.toLowerCase().startsWith('pl')) ? 'pl' : 'en'
}

/** Switches every text in the app at once, and keeps the choice across restarts. */
export function setLanguage(language: Language, storage: Storage | undefined = globalThis.localStorage): void {
  void i18n.changeLanguage(language)
  try {
    storage?.setItem(LANGUAGE_STORAGE_KEY, language)
  } catch {
    // Storage full or unavailable: the choice lasts until the app closes.
  }
}

/** The language every text is in right now. */
export const currentLanguage = (): Language => (i18n.language === 'en' ? 'en' : 'pl')

// Both languages ship in the bundle, so the first render already has every text: no loading state.
void i18n.use(initReactI18next).init({
  resources: { pl: { translation: pl }, en: { translation: en } },
  lng: loadLanguage(),
  fallbackLng: 'pl',
  supportedLngs: LANGUAGES,
  initAsync: false,
  // React escapes what it renders.
  interpolation: { escapeValue: false },
  returnNull: false,
})

// The page's language and title follow the app's: screen readers pronounce it right, the tab names it.
const markDocument = (language: string) => {
  if (typeof document === 'undefined') return
  document.documentElement.lang = language
  document.title = i18n.t('appTitle')
}
markDocument(i18n.language)
i18n.on('languageChanged', markDocument)

export default i18n
