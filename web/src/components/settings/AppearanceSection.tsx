import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Language } from '@/api/types'
import { Segmented } from '@/components/ui/Segmented'
import { usePatchSettings } from '@/hooks/useSettings'
import { errorMessage } from '@/lib/errors'
import { setLanguage } from '@/locales/i18n'
import { LANGUAGES } from '@/locales/languages'
import { useTheme, type Theme } from '@/providers/ThemeProvider'
import { Section } from './Section'

const THEMES: Theme[] = ['system', 'light', 'dark']

/** Language (saved with the archive, applied at once) and light or dark (kept per browser). */
export function AppearanceSection() {
  const { t, i18n } = useTranslation()
  const { theme, setTheme } = useTheme()
  const patch = usePatchSettings()

  const changeLanguage = (language: Language) => {
    setLanguage(language) // immediately, and remembered for the login screen
    patch.mutate({ language }, { onError: (e) => toast.error(errorMessage(e)) })
  }

  return (
    <Section id="language" title={t('settings:appearance.title')} description={t('settings:appearance.description')}>
      <div className="flex flex-col gap-5">
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-soft">{t('common:language')}</p>
          <Segmented
            label={t('common:language')}
            value={i18n.language as Language}
            onChange={changeLanguage}
            className="flex sm:inline-flex"
            options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
          />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-soft">{t('settings:appearance.theme')}</p>
          <Segmented
            label={t('settings:appearance.theme')}
            value={theme}
            onChange={setTheme}
            className="flex sm:inline-flex"
            options={THEMES.map((value) => ({ value, label: t(`settings:appearance.themes.${value}`) }))}
          />
        </div>
      </div>
    </Section>
  )
}
