import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { CalendarClock, ChevronDown, ChevronUp, Download } from 'lucide-react'
import { documentUrls } from '@/api/endpoints'
import type { DocumentSummary } from '@/api/types'
import { buttonClass } from '@/components/ui/Button'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Segmented } from '@/components/ui/Segmented'
import { Loading } from '@/components/ui/Spinner'
import { useDebounced } from '@/hooks/useDebounced'
import { useDocument } from '@/hooks/useDocuments'
import { useStoredFlag } from '@/hooks/useStoredFlag'
import { cn } from '@/lib/cn'
import { readingError } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { scrollBehavior } from '@/lib/motion'
import { Amount } from './Amount'
import { CategoryLabel, FlagChips, KindLabel } from './labels'
import { ScanView } from './ScanView'

// The Markdown renderer is the heavy part of the document view; it comes when Text is first chosen.
const PageText = lazy(() => import('./PageText').then((m) => ({ default: m.PageText })))

const ICON_BUTTON =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-sunken hover:text-ink ' +
  'disabled:pointer-events-none disabled:opacity-40'

function Chip({ children }: { children: ReactNode }) {
  return <span className="tabular inline-flex items-center rounded-md border border-line px-2 py-0.5 text-xs font-medium text-ink-soft">{children}</span>
}

interface ArchivePaneProps {
  id: number
  /** The same document as the list has it, so its head is there before the rest has loaded. */
  summary: DocumentSummary | undefined
  /** Where it stands in the list; null when it is not in it (a link to a document further down). */
  position: { n: number; total: number } | null
  /** Left out at either end of the list. */
  onPrevious?: () => void
  onNext?: () => void
}

/**
 * The document beside the list: what it says and what it looks like, for going through many in a
 * row. It only shows, and turns a page that lies wrong. Correcting, filing and deleting stay on
 * the document's own page, one click (or Enter) away.
 */
export function ArchivePane({ id, summary, position, onPrevious, onNext }: ArchivePaneProps) {
  const { t } = useTranslation()
  const query = useDocument(id)
  // Kept per browser, and from one document to the next: reading forty letters as text is one choice, not forty.
  const [asText, setAsText] = useStoredFlag('paperwork-archive-text', false)
  const [target, setTarget] = useState<{ page: number; tick: number } | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // Arrowing through the list should not fetch every full page on the way.
  const settled = useDebounced(id, 250) === id

  const detail = query.data?.id === id ? query.data : undefined
  const doc = detail ?? summary

  useEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [id])

  // A page chosen in the text is brought into view in the scan, once the scan is on screen.
  useEffect(() => {
    if (target) document.getElementById(`pane-page-${target.page}`)?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
  }, [target])

  const ready = doc?.status === 'ready'
  const date = formatDate(doc?.documentDate)

  return (
    <section aria-label={t('archive:pane.label')} className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-13 shrink-0 items-center gap-1 border-b border-line px-2.5">
        <button type="button" disabled={!onPrevious} onClick={onPrevious} aria-label={t('archive:pane.previous')} title={t('archive:pane.previous')} className={ICON_BUTTON}>
          <ChevronUp aria-hidden className="size-5" />
        </button>
        <button type="button" disabled={!onNext} onClick={onNext} aria-label={t('archive:pane.next')} title={t('archive:pane.next')} className={ICON_BUTTON}>
          <ChevronDown aria-hidden className="size-5" />
        </button>
        <span className="tabular min-w-0 flex-1 truncate px-1 text-sm text-ink-soft">{position && t('archive:pane.position', position)}</span>
        <Segmented
          label={t('document:tabs.label')}
          value={asText ? 'text' : 'scan'}
          onChange={(next) => setAsText(next === 'text')}
          className="shrink-0 [&_button]:min-h-8 [&_button]:px-3 lg:[&_button]:min-h-8"
          options={[
            { value: 'scan', label: t('document:tabs.scan') },
            { value: 'text', label: t('document:tabs.text') },
          ]}
        />
        <a href={documentUrls.file(id, true)} download aria-label={t('document:actions.download')} title={t('document:actions.download')} className={ICON_BUTTON}>
          <Download aria-hidden className="size-[1.15rem]" />
        </a>
        <Link to={`/documents/${id}`} title={t('archive:pane.openHint')} className={buttonClass('primary', 'sm')}>
          {t('archive:pane.open')}
        </Link>
      </div>

      <div ref={scroller} data-scroll className="min-h-0 flex-1 overflow-y-auto px-5 py-5 xl:px-7 xl:py-6">
        {!doc ? (
          query.isError ? (
            <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
          ) : (
            <Loading label={t('common:loading')} />
          )
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-5">
              <div className="min-w-0 flex-1">
                <h2 className="font-serif text-2xl font-semibold leading-tight tracking-tight">{doc.title || doc.originalName}</h2>
                <p className="tabular mt-1.5 text-ink-soft">{[doc.correspondent?.name, date].filter(Boolean).join(' · ')}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <KindLabel kind={doc.kind} />
                  <CategoryLabel category={doc.category} />
                  {doc.pageCount > 0 && <Chip>{t('archive:pane.pages', { count: doc.pageCount })}</Chip>}
                  {doc.state === 'inbox' && <Chip>{t('archive:stillInInbox')}</Chip>}
                </div>
              </div>
              <Amount doc={doc} align="end" className="shrink-0 [&>span:last-child]:text-xl" />
            </div>

            {(doc.dueDate || doc.action) && (
              <p className="flex items-start gap-2 rounded-lg bg-accent-soft px-3 py-2 text-sm">
                <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-soft" strokeWidth={1.75} />
                <span>
                  {/* Filed papers are mostly settled, so a past date is stated, not flagged. */}
                  {doc.dueDate && <span className="tabular font-medium">{t('common:doc.due', { date: formatDate(doc.dueDate) })}</span>}
                  {doc.dueDate && doc.action && ' · '}
                  {doc.action}
                </span>
              </p>
            )}

            <FlagChips flags={doc.flags} />
            {doc.summary && <p className="leading-relaxed">{doc.summary}</p>}

            {detail && detail.references.length > 0 && (
              <dl className="divide-y divide-line border-y border-line text-sm" aria-label={t('document:facts.references')}>
                {detail.references.map((ref, i) => (
                  <div key={i} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
                    <dt className="text-ink-soft">{ref.label}</dt>
                    <dd className="tabular select-all break-all font-medium">{ref.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            {detail?.notes && (
              <div className="text-sm">
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t('document:facts.notes')}</h3>
                <p className="whitespace-pre-wrap leading-relaxed">{detail.notes}</p>
              </div>
            )}

            {!ready && (
              <p role="status" className={cn('rounded-lg px-3 py-2 text-sm', doc.status === 'failed' ? 'bg-danger-soft' : 'bg-accent-soft')}>
                {doc.status === 'failed'
                  ? `${t('document:failed.title')}${doc.error ? `: ${readingError(doc.error)}` : ''}`
                  : t(doc.status === 'queued' ? 'document:reading.queued' : 'document:reading.title')}
              </p>
            )}

            {asText && ready ? (
              detail ? (
                <Suspense fallback={<Loading label={t('common:loading')} />}>
                  <div className="rounded-xl border border-line bg-surface px-5 py-5">
                    <PageText
                      pages={detail.pages}
                      onSelect={(page) => {
                        setAsText(false)
                        setTarget((prev) => ({ page, tick: (prev?.tick ?? 0) + 1 }))
                      }}
                    />
                  </div>
                </Suspense>
              ) : query.isError ? (
                <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
              ) : (
                <Loading label={t('common:loading')} />
              )
            ) : (
              doc.pageCount > 0 && <ScanView doc={doc} version={doc.status} settled={settled} />
            )}
          </div>
        )}
      </div>
    </section>
  )
}
