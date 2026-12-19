import { useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CheckCheck, Inbox, Plus } from 'lucide-react'
import type { DocumentSummary } from '@/api/types'
import { InboxRow } from '@/components/doc/InboxRow'
import { Page } from '@/components/layout/Page'
import { useUpload } from '@/components/layout/Upload'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Loading } from '@/components/ui/Spinner'
import { useFacets } from '@/hooks/useCatalog'
import { isBusy, useDocumentList, useReprocess, useSetDocumentState } from '@/hooks/useDocuments'
import { errorMessage } from '@/lib/errors'

const LIMIT = 200

function InboxEmpty() {
  const { t } = useTranslation()
  const { pick, uploading } = useUpload()
  const { data: facets } = useFacets()
  const firstTime = facets ? facets.filed === 0 : false
  return (
    // With a mouse the whole area reads as the place to drop files (dropping works anywhere).
    <div className="md:rounded-3xl md:border-2 md:border-dashed md:border-line-strong">
      <EmptyState icon={Inbox} title={t(firstTime ? 'inbox:empty.welcomeTitle' : 'inbox:empty.clearTitle')}>
        <p>{t(firstTime ? 'inbox:empty.welcomeBody' : 'inbox:empty.clearBody')}</p>
        <div className="flex justify-center">
          <Button variant="primary" busy={uploading} onClick={pick}>
            {!uploading && <Plus aria-hidden className="size-4" />}
            {t('common:upload.add')}
          </Button>
        </div>
        <p className="text-sm">
          <span className="max-md:hidden">{t('inbox:empty.dropHint')} </span>
          {t('inbox:empty.phoneHint')}{' '}
          <Link to="/settings/iphone" className="font-medium text-accent underline underline-offset-2">
            {t('inbox:empty.phoneLink')}
          </Link>
        </p>
      </EmptyState>
    </div>
  )
}

export function InboxPage() {
  const { t } = useTranslation()
  const list = useDocumentList({ state: 'inbox', sort: 'newest', limit: LIMIT })
  const setState = useSetDocumentState()
  const retry = useReprocess('retry')
  const [pendingId, setPendingId] = useState<number | null>(null)

  const items = list.data?.items ?? []
  const ready = items.filter((d) => d.status === 'ready')
  const reading = items.filter(isBusy).length

  const file = (docs: DocumentSummary[], all = false) => {
    const ids = docs.map((d) => d.id)
    if (!all) setPendingId(ids[0])
    setState.mutate(
      { ids, state: 'filed' },
      {
        onSuccess: () =>
          toast.success(t('common:doc.filedToast', { count: ids.length }), {
            action: { label: t('common:undo'), onClick: () => setState.mutate({ ids, state: 'inbox' }) },
          }),
        onError: (e) => toast.error(errorMessage(e)),
        onSettled: () => setPendingId(null),
      },
    )
  }

  const retryOne = (doc: DocumentSummary) => {
    setPendingId(doc.id)
    retry.mutate(doc.id, { onError: (e) => toast.error(errorMessage(e)), onSettled: () => setPendingId(null) })
  }

  const subtitle = list.data
    ? [
        items.length > 0 && t('inbox:waiting', { count: list.data.total }),
        reading > 0 && t('inbox:reading', { count: reading }),
      ]
        .filter(Boolean)
        .join(' · ')
    : null

  return (
    <Page
      title={t('inbox:title')}
      subtitle={subtitle || undefined}
      actions={
        ready.length > 1 && (
          <Button busy={setState.isPending && pendingId === null} onClick={() => file(ready, true)}>
            <CheckCheck aria-hidden className="size-4" />
            {t('inbox:fileAll', { count: ready.length })}
          </Button>
        )
      }
    >
      {list.isPending ? (
        <Loading label={t('common:loading')} />
      ) : list.isError ? (
        <ErrorNote error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <InboxEmpty />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {items.map((doc) => (
              <InboxRow
                key={doc.id}
                doc={doc}
                onFile={(d) => file([d])}
                onRetry={retryOne}
                pending={pendingId === doc.id}
              />
            ))}
          </ul>
          {list.data.total > items.length && (
            <p className="mt-4 text-center text-sm text-ink-faint">
              {t('inbox:more', { count: list.data.total - items.length })}
            </p>
          )}
        </>
      )}
    </Page>
  )
}
