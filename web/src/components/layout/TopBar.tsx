import { lazy, Suspense, useState } from 'react'
import { NavLink } from 'react-router'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Activity, CircleUserRound, KeyRound, Languages, LogOut, Monitor, Moon, ShieldCheck, Sun, type LucideIcon } from 'lucide-react'
import type { Language } from '@/api/types'
import { Menu } from '@/components/ui/Menu'
import { usePatchSettings } from '@/hooks/useSettings'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { setLanguage } from '@/locales/i18n'
import { LANGUAGES } from '@/locales/languages'
import { useAuth } from '@/providers/AuthProvider'
import { useTheme, type Theme } from '@/providers/ThemeProvider'
import { PasswordDialog } from './PasswordDialog'

// Loaded when first opened: it brings the QR code generator, which nothing else needs.
const TwoStepDialog = lazy(() => import('./TwoStepDialog').then((m) => ({ default: m.TwoStepDialog })))

const THEMES: { value: Theme; icon: LucideIcon }[] = [
  { value: 'system', icon: Monitor },
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
]

/**
 * The strip above every screen: language (saved with the archive, applied at once), light or
 * dark (kept per browser) and the account. On phones it also carries the name of the app and
 * the way to Status, which has no slot in the tab bar there.
 * It is exactly 3rem tall from `md` up; the document view counts on that.
 */
export function TopBar({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const { theme, setTheme } = useTheme()
  const patch = usePatchSettings()
  const auth = useAuth()
  const [changingPassword, setChangingPassword] = useState(false)
  const [twoStep, setTwoStep] = useState(false)

  const changeLanguage = (language: Language) => {
    setLanguage(language) // immediately, and remembered for the login screen
    patch.mutate({ language }, { onError: (e) => toast.error(errorMessage(e)) })
  }
  const ThemeIcon = THEMES.find((x) => x.value === theme)?.icon ?? Monitor

  return (
    <header className={cn('border-b border-line pt-[env(safe-area-inset-top)] md:pt-0', className)}>
      <div className="flex h-12 items-center gap-0.5 px-2 md:h-[calc(3rem-1px)] md:px-4">
        <p className="px-2 font-serif text-lg font-semibold tracking-tight md:hidden">{t('common:appName')}</p>
        <NavLink
          to="/status"
          aria-label={t('common:nav.status')}
          title={t('common:nav.status')}
          className={({ isActive }) =>
            cn(
              'ml-auto inline-flex size-10 items-center justify-center rounded-lg transition-colors md:hidden',
              isActive ? 'bg-accent-soft text-accent' : 'text-ink-soft hover:bg-sunken hover:text-ink',
            )
          }
        >
          <Activity aria-hidden className="size-5" strokeWidth={1.75} />
        </NavLink>
        <Menu
          label={t('common:language')}
          className="md:ml-auto"
          items={LANGUAGES.map((l) => ({
            label: l.label,
            checked: l.code === i18n.language,
            onSelect: () => changeLanguage(l.code),
          }))}
        >
          <Languages aria-hidden className="size-5" strokeWidth={1.75} />
          <span className="uppercase">{i18n.language}</span>
        </Menu>
        <Menu
          label={t('settings:appearance.theme')}
          items={THEMES.map(({ value, icon }) => ({
            label: t(`settings:appearance.themes.${value}`),
            icon,
            checked: value === theme,
            onSelect: () => setTheme(value),
          }))}
        >
          <ThemeIcon aria-hidden className="size-5" strokeWidth={1.75} />
        </Menu>
        <Menu
          label={t('settings:account.menu')}
          items={[
            { label: t('settings:account.change'), icon: KeyRound, onSelect: () => setChangingPassword(true) },
            { label: t('settings:account.twoStep.menu'), icon: ShieldCheck, onSelect: () => setTwoStep(true) },
            {
              label: t('settings:account.signOut'),
              icon: LogOut,
              onSelect: () => void auth.logout().catch((e: unknown) => toast.error(errorMessage(e))),
            },
          ]}
        >
          <CircleUserRound aria-hidden className="size-5" strokeWidth={1.75} />
        </Menu>
      </div>
      {changingPassword && <PasswordDialog onClose={() => setChangingPassword(false)} />}
      {twoStep && (
        <Suspense fallback={null}>
          <TwoStepDialog onClose={() => setTwoStep(false)} />
        </Suspense>
      )}
    </header>
  )
}
