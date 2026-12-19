import { useNavigate, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ChartNoAxesColumn, ScrollText } from 'lucide-react'
import { Page } from '@/components/layout/Page'
import { CostsSection } from '@/components/status/CostsSection'
import { LogList } from '@/components/status/LogList'
import { DocumentsSection, StorageSection } from '@/components/status/StorageSection'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Loading } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { useStatus } from '@/hooks/useStatus'

const TABS = [
  { value: 'overview', icon: ChartNoAxesColumn },
  { value: 'log', icon: ScrollText },
] as const
type TabId = (typeof TABS)[number]['value']

/**
 * How the archive is doing: what reading has cost, how much disk it takes, and what happened
 * lately. Like the settings, the tab is part of the address (/status/log).
 */
export function StatusPage() {
  const { t } = useTranslation()
  const status = useStatus()
  const navigate = useNavigate()
  const { tab: param } = useParams()
  const tab: TabId = TABS.find((x) => x.value === param)?.value ?? 'overview'

  return (
    <Page title={t('status:title')} className="max-w-4xl">
      <Tabs
        label={t('status:title')}
        value={tab}
        onChange={(next) => void navigate(next === 'overview' ? '/status' : `/status/${next}`, { replace: true })}
        options={TABS.map(({ value, icon }) => ({ value, icon, label: t(`status:tabs.${value}`) }))}
        className="-mx-4 px-4 md:mx-0 md:px-0"
      />
      <div role="tabpanel" aria-label={t(`status:tabs.${tab}`)} className="[&>section:first-child]:border-t-0">
        {tab === 'overview' &&
          (status.isPending ? (
            <Loading label={t('common:loading')} />
          ) : status.isError ? (
            <div className="pt-6">
              <ErrorNote error={status.error} onRetry={() => void status.refetch()} />
            </div>
          ) : (
            <>
              <CostsSection usage={status.data.usage} />
              <StorageSection storage={status.data.storage} />
              <DocumentsSection documents={status.data.documents} />
            </>
          ))}
        {tab === 'log' && <LogList />}
      </div>
    </Page>
  )
}
