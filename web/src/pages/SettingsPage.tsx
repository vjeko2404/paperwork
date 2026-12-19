import { useNavigate, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { BookOpenText, Bot, FolderOpen, Smartphone, Users } from 'lucide-react'
import { Page } from '@/components/layout/Page'
import { AssistantSection } from '@/components/settings/AssistantSection'
import { CategoriesSection } from '@/components/settings/CategoriesSection'
import { CorrespondentsSection } from '@/components/settings/CorrespondentsSection'
import { ProfileSection } from '@/components/settings/ProfileSection'
import { ReadingSection } from '@/components/settings/ReadingSection'
import { TokensSection } from '@/components/settings/TokensSection'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Tabs } from '@/components/ui/Tabs'
import { useSettings } from '@/hooks/useSettings'

const TABS = [
  { value: 'reading', icon: BookOpenText },
  { value: 'categories', icon: FolderOpen },
  { value: 'correspondents', icon: Users },
  { value: 'iphone', icon: Smartphone },
  { value: 'assistant', icon: Bot },
] as const
type TabId = (typeof TABS)[number]['value']

/**
 * What shapes the archive, one topic per tab. The tab is part of the address (/settings/iphone),
 * so other screens can link straight to one. Language, appearance and the account live in the top bar.
 */
export function SettingsPage() {
  const { t } = useTranslation()
  const settings = useSettings()
  const navigate = useNavigate()
  const { tab: param } = useParams()
  const tab: TabId = TABS.find((x) => x.value === param)?.value ?? 'reading'

  return (
    <Page title={t('settings:title')} className="max-w-4xl">
      {settings.isError && <ErrorNote error={settings.error} onRetry={() => void settings.refetch()} />}
      <Tabs
        label={t('settings:title')}
        value={tab}
        onChange={(next) => void navigate(next === 'reading' ? '/settings' : `/settings/${next}`, { replace: true })}
        options={TABS.map(({ value, icon }) => ({ value, icon, label: t(`settings:tabs.${value}`) }))}
        className="-mx-4 px-4 md:mx-0 md:px-0"
      />
      <div role="tabpanel" aria-label={t(`settings:tabs.${tab}`)} className="[&>section:first-child]:border-t-0">
        {tab === 'reading' && (
          <>
            <ReadingSection />
            <ProfileSection />
          </>
        )}
        {tab === 'categories' && <CategoriesSection />}
        {tab === 'correspondents' && <CorrespondentsSection />}
        {tab === 'iphone' && <TokensSection />}
        {tab === 'assistant' && <AssistantSection />}
      </div>
    </Page>
  )
}
