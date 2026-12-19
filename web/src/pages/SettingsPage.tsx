import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Page } from '@/components/layout/Page'
import { AccountSection } from '@/components/settings/AccountSection'
import { AppearanceSection } from '@/components/settings/AppearanceSection'
import { CategoriesSection } from '@/components/settings/CategoriesSection'
import { CorrespondentsSection } from '@/components/settings/CorrespondentsSection'
import { ProfileSection } from '@/components/settings/ProfileSection'
import { ReadingSection } from '@/components/settings/ReadingSection'
import { TokensSection } from '@/components/settings/TokensSection'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { useSettings } from '@/hooks/useSettings'

/** Everything adjustable, on one page, in the order you are likely to need it. */
export function SettingsPage() {
  const { t } = useTranslation()
  const settings = useSettings()
  const { hash } = useLocation()

  // Links like /settings#iphone land on their section.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <Page title={t('settings:title')} className="max-w-4xl">
      {settings.isError && <ErrorNote error={settings.error} onRetry={() => void settings.refetch()} />}
      <div className="[&>section:first-child]:border-t-0 [&>section:first-child]:pt-2">
        <ReadingSection />
        <ProfileSection />
        <CategoriesSection />
        <CorrespondentsSection />
        <TokensSection />
        <AppearanceSection />
        <AccountSection />
      </div>
    </Page>
  )
}
