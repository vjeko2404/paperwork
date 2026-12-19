import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ArrowLeft, ChevronDown, CircleAlert, FileQuestion, RotateCw } from 'lucide-react'
import type { DocumentDetail } from '@/api/types'
import { ApiError } from '@/api/client'
import { DocActions, FileButton } from '@/components/doc/DocActions'
import { FactsPanel } from '@/components/doc/FactsPanel'
import { PageImages } from '@/components/doc/PageImages'
import { PageText } from '@/components/doc/PageText'
import { ReadInfo } from '@/components/doc/ReadInfo'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Segmented } from '@/components/ui/Segmented'
import { Loading, Spinner } from '@/components/ui/Spinner'
import { isBusy, useDocument, useReprocess } from '@/hooks/useDocuments'
import { useStoredFlag } from '@/hooks/useStoredFlag'
import { cn } from '@/lib/cn'
import { errorMessage, readingError } from '@/lib/errors'
import { scrollBehavior } from '@/lib/motion'

type Tab = 'scan' | 'details' | 'text'

/** Shown instead of the facts while the model is still reading, or when reading failed. */
function ReadingState({ doc }: { doc: DocumentDetail }) {
  const { t } = useTranslation()
  const retry = useReprocess('retry')
  if (doc.status === 'failed') {
    return (
      <div role="alert" className="rounded-xl bg-danger-soft px-4 py-4">
        <p className="font-medium text-danger">{t('document:failed.title')}</p>
        {doc.error && <p className="mt-1 text-sm text-ink-soft">{readingError(doc.error)}</p>}
        <Button
          className="mt-3"
          busy={retry.isPending}
          onClick={() => retry.mutate(doc.id, { onError: (e) => toast.error(errorMessage(e)) })}
        >
          {!retry.isPending && <RotateCw aria-hidden className="size-4" />}
          {t('document:failed.retry')}
        </Button>
      </div>
    )
  }
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl bg-accent-soft px-4 py-4">
      <Spinner className="mt-0.5 shrink-0 text-accent" />
      <div>
        <p className="font-medium">{t(doc.status === 'queued' ? 'document:reading.queued' : 'document:reading.title')}</p>
        <p className="mt-0.5 text-sm text-ink-soft">{t('document:reading.body')}</p>
      </div>
    </div>
  )
}

function DocumentView({ doc }: { doc: DocumentDetail }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('details')
  const [target, setTarget] = useState<{ column: 'scan' | 'text'; page: number; tick: number } | null>(null)
  // Side by side (from `lg` up) the details can be folded away to bring the text up. Phones have tabs for that.
  const [detailsOpen, setDetailsOpen] = useStoredFlag('paperwork-details-open', true)
  const ready = doc.status === 'ready'
  const title = doc.title || doc.originalName

  // Selecting a page in one column brings the same page into view in the other.
  // On a phone the other column is another tab, so switch first and scroll once it is shown.
  const show = (column: 'scan' | 'text', page: number) => {
    setTab(column)
    setTarget((prev) => ({ column, page, tick: (prev?.tick ?? 0) + 1 }))
  }
  useEffect(() => {
    if (!target) return
    document
      .getElementById(`${target.column}-page-${target.page}`)
      ?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
  }, [target])

  const back = () => {
    if (window.history.state?.idx > 0) void navigate(-1)
    else void navigate(doc.state === 'filed' ? '/archive' : '/')
  }

  const version = doc.readAt ?? doc.status

  return (
    // Side by side, the two columns scroll on their own in what the top bar (3rem) leaves of the screen.
    <div className="lg:flex lg:h-[calc(100dvh-3rem)] lg:flex-col">
      <header className="sticky top-0 z-10 border-b border-line bg-paper/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur lg:static lg:px-6 lg:py-4">
        <div className="flex items-center gap-2 lg:gap-4">
          <Button variant="quiet" onClick={back} className="-ml-2 px-2 lg:px-3">
            <ArrowLeft aria-hidden className="size-5" />
            <span className="max-lg:sr-only">{t('document:back')}</span>
          </Button>
          <h1 className="min-w-0 flex-1 truncate font-serif text-lg font-semibold lg:text-2xl">{title}</h1>
          <FileButton doc={doc} />
          <DocActions doc={doc} className="max-xl:hidden" />
        </div>
        <Segmented
          label={t('document:tabs.label')}
          value={tab}
          onChange={(next) => {
            setTab(next)
            setTarget(null)
            window.scrollTo(0, 0)
          }}
          className="mt-3 flex lg:hidden"
          options={[
            { value: 'scan', label: t('document:tabs.scan') },
            { value: 'details', label: t('document:tabs.details') },
            { value: 'text', label: t('document:tabs.text') },
          ]}
        />
      </header>

      <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-2">
        <section
          aria-label={t('document:tabs.scan')}
          className={cn('bg-sunken px-4 py-5 lg:overflow-y-auto lg:border-r lg:border-line lg:px-6', tab !== 'scan' && 'max-lg:hidden')}
        >
          <PageImages id={doc.id} pageCount={doc.pageCount} version={version} onSelect={(n) => ready && show('text', n)} />
        </section>

        <div className="lg:overflow-y-auto">
          <section
            aria-label={t('document:tabs.details')}
            className={cn('px-4 py-5 lg:px-8 lg:py-6', tab !== 'details' && 'max-lg:hidden')}
          >
            <h2 className="max-lg:hidden">
              <button
                type="button"
                aria-expanded={detailsOpen}
                aria-controls="document-details"
                onClick={() => setDetailsOpen(!detailsOpen)}
                className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-sunken"
              >
                <span className="font-serif text-xl font-semibold">{t('document:tabs.details')}</span>
                {!detailsOpen && doc.flags.length > 0 && (
                  <span className="tabular inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn">
                    <CircleAlert aria-hidden className="size-3.5" />
                    {doc.flags.length}
                  </span>
                )}
                <span className="ml-auto text-sm text-ink-faint group-hover:text-ink-soft">
                  {t(detailsOpen ? 'document:details.hide' : 'document:details.show')}
                </span>
                <ChevronDown aria-hidden className={cn('size-5 text-ink-soft transition-transform', detailsOpen && 'rotate-180')} />
              </button>
            </h2>
            <div id="document-details" className={cn('lg:mt-4', !detailsOpen && 'lg:hidden')}>
              {ready ? <FactsPanel key={`${doc.id}:${doc.readAt}`} doc={doc} /> : <ReadingState doc={doc} />}
              <DocActions doc={doc} className="mt-8 border-t border-line pt-5 xl:hidden" />
              <div className="mt-6">
                <ReadInfo doc={doc} />
              </div>
            </div>
          </section>

          {ready && (
            <section
              aria-label={t('document:tabs.text')}
              className={cn('border-line px-4 py-5 lg:border-t lg:px-8 lg:py-6', tab !== 'text' && 'max-lg:hidden')}
            >
              <h2 className="mb-1 font-serif text-xl font-semibold max-lg:hidden">{t('document:text.heading')}</h2>
              <p className="mb-5 text-sm text-ink-faint">{t(doc.readMode === 'text' ? 'document:text.hintExact' : 'document:text.hint')}</p>
              <PageText pages={doc.pages} onSelect={(n) => show('scan', n)} />
            </section>
          )}
          {!ready && tab === 'text' && (
            <p className="px-4 py-5 text-ink-soft lg:hidden">
              {t(isBusy(doc) ? 'document:text.notYet' : 'document:text.empty')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

export function DocumentPage() {
  const { t } = useTranslation()
  const id = Number(useParams().id)
  const query = useDocument(id)

  const validId = Number.isInteger(id) && id > 0

  if (validId && query.isPending) return <Loading label={t('common:loading')} />
  if (!validId || query.isError || !query.data) {
    const missing = !validId || (query.error instanceof ApiError && query.error.status === 404)
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        {missing ? (
          <EmptyState icon={FileQuestion} title={t('document:missing.title')}>
            <p>{t('document:missing.body')}</p>
            <p>
              <Link to="/" className="font-medium text-accent underline underline-offset-2">
                {t('document:missing.toInbox')}
              </Link>
            </p>
          </EmptyState>
        ) : (
          <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
        )}
      </div>
    )
  }
  return <DocumentView key={query.data.id} doc={query.data} />
}
