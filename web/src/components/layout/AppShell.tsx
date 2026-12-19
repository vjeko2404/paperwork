import { useEffect } from 'react'
import { NavLink, Outlet, useMatch } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Activity, Archive, Inbox, Plus, Settings, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Spinner } from '@/components/ui/Spinner'
import { useFacets } from '@/hooks/useCatalog'
import { useSettings } from '@/hooks/useSettings'
import { setLanguage } from '@/locales/i18n'
import { TopBar } from './TopBar'
import { DropZone, UploadProvider, useUpload } from './Upload'

interface Destination {
  to: string
  icon: LucideIcon
  label: string
  count?: number
  /** Not in the phone's tab bar, where every slot is for daily use; the top bar links to it there. */
  railOnly?: boolean
}

/** The three everyday places, and Status for the occasional look at costs, disk and the log. */
function useDestinations(): Destination[] {
  const { t } = useTranslation()
  const { data: facets } = useFacets()
  return [
    { to: '/', icon: Inbox, label: t('common:nav.inbox'), count: facets?.inbox },
    { to: '/archive', icon: Archive, label: t('common:nav.archive') },
    { to: '/status', icon: Activity, label: t('common:nav.status'), railOnly: true },
    { to: '/settings', icon: Settings, label: t('common:nav.settings') },
  ]
}

function CountBadge({ count, active }: { count?: number; active: boolean }) {
  if (!count) return null
  return (
    <span
      className={cn(
        'tabular min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold',
        active ? 'bg-accent text-on-accent' : 'bg-sunken text-ink-soft',
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

function Rail() {
  const { t } = useTranslation()
  const destinations = useDestinations()
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-56 flex-col border-r border-line bg-surface px-3 py-5 md:flex">
      <p className="px-3 font-serif text-xl font-semibold tracking-tight">{t('common:appName')}</p>
      <DropZone className="mt-6" />
      <nav aria-label={t('common:nav.label')} className="mt-6 flex flex-col gap-1">
        {destinations.map(({ to, icon: Icon, label, count }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cn(
                'flex min-h-10 items-center gap-3 rounded-lg px-3 text-[0.95rem] font-medium transition-colors',
                isActive ? 'bg-accent-soft text-ink' : 'text-ink-soft hover:bg-sunken hover:text-ink',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon aria-hidden className={cn('size-5', isActive && 'text-accent')} strokeWidth={1.75} />
                <span className="flex-1">{label}</span>
                <CountBadge count={count} active={isActive} />
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </aside>
  )
}

/** Phones: the three places, plus adding as a fourth, filled slot that is always under the thumb. */
function TabBar() {
  const { t } = useTranslation()
  const destinations = useDestinations().filter((d) => !d.railOnly)
  const { pick, progress } = useUpload()
  return (
    <nav
      aria-label={t('common:nav.label')}
      className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {destinations.map(({ to, icon: Icon, label, count }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            cn(
              'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium',
              isActive ? 'text-accent' : 'text-ink-soft',
            )
          }
        >
          {({ isActive }) => (
            <>
              <span className="relative">
                <Icon aria-hidden className="size-6" strokeWidth={isActive ? 2 : 1.6} />
                {!!count && (
                  <span className="tabular absolute -right-3.5 -top-1.5 min-w-5 rounded-full bg-accent px-1 text-center text-[0.68rem] font-semibold leading-5 text-on-accent">
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </span>
              {label}
            </>
          )}
        </NavLink>
      ))}
      <div className="flex flex-1 items-center justify-center px-1.5">
        <button
          type="button"
          onClick={pick}
          aria-busy={progress !== null || undefined}
          aria-label={
            progress ? t('common:upload.progress', { current: progress.file, total: progress.files }) : t('common:upload.add')
          }
          className="tabular flex min-h-11 w-full flex-col items-center justify-center rounded-xl bg-accent text-xs font-semibold text-on-accent"
        >
          {progress ? <Spinner className="size-5" /> : <Plus aria-hidden className="size-5" strokeWidth={2.25} />}
          {progress ? `${progress.file}/${progress.files}` : t('common:upload.addShort')}
        </button>
      </div>
    </nav>
  )
}

export function AppShell() {
  const { data: settings } = useSettings()
  // A document fills a phone's screen with its own header; the strip would only push it down.
  const onDocument = useMatch('/documents/:id') !== null

  // The language saved on the server wins over whatever this browser remembered.
  useEffect(() => {
    if (settings?.language) setLanguage(settings.language)
  }, [settings?.language])

  return (
    <UploadProvider>
      <Rail />
      <div className="min-h-dvh pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-56">
        <TopBar className={cn(onDocument && 'max-md:hidden')} />
        <main>
          <Outlet />
        </main>
      </div>
      <TabBar />
    </UploadProvider>
  )
}
