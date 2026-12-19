import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { NAMESPACES, resources } from './resources'
import { DEFAULT_LANGUAGE, isSupported } from './languages'

export const LANG_STORAGE_KEY = 'paperwork-lang'

/** Before login we only know what this browser used last; after login the saved setting wins. */
function initialLanguage(): string {
  const stored = localStorage.getItem(LANG_STORAGE_KEY)
  if (isSupported(stored)) return stored
  const browser = navigator.language.slice(0, 2)
  return isSupported(browser) ? browser : DEFAULT_LANGUAGE
}

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  ns: NAMESPACES,
  defaultNS: 'common',
  interpolation: { escapeValue: false }, // React already escapes
})

document.documentElement.lang = i18n.language
i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng
})

/** Switch the UI language and remember it for the next visit (including the login screen). */
export function setLanguage(code: string) {
  if (!isSupported(code)) return
  localStorage.setItem(LANG_STORAGE_KEY, code)
  if (i18n.language !== code) void i18n.changeLanguage(code)
}

export default i18n
