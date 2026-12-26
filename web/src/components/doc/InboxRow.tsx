import { readingError } from '@/lib/errors'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { CalendarClock, Check, RotateCw } from 'lucide-react'
import type { DocumentSummary } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { isBusy } from '@/hooks/useDocuments'
import { cn } from '@/lib/cn'
import { formatDate, isPast } from '@/lib/format'
import { Amount } from './Amount'
import { CategoryLabel, FlagChips, KindLabel } from './labels'
import { Thumb } from './Thumb'

interface InboxRowProps {
  doc: DocumentSummary
  onFile: (doc: DocumentSummary) => void
  onRetry: (doc: DocumentSummary) => void
  pending: boolean
}

const ROW = 'flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 sm:flex-row sm:gap-5 sm:p-4'

/** One paper waiting on the desk: what it is, what it wants from you, and one button to put it away. */
export function InboxRow({ doc, onFile, onRetry, pending }: InboxRowProps) {
  const { t } = useTranslation()
  const href = `/documents/${doc.id}`
  const title = doc.title || doc.originalName

  if (isBusy(doc)) {
    return (
      <li className={cn(ROW, 'items-start sm:items-center')}>
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
          <Thumb id={doc.id} turn={doc.pageTurns[1]} version={doc.status} className="w-12 shrink-0 opacity-70" />
          <div className="min-w-0">
            <p className="truncate font-medium">{doc.originalName}</p>
            <p role="status" className="mt-1 flex items-center gap-2 text-sm text-ink-soft">
              <Spinner className="size-4" />
              {t(doc.status === 'queued' ? 'inbox:row.queued' : 'inbox:row.reading')}
            </p>
          </div>
        </div>
      </li>
    )
  }

  if (doc.status === 'failed') {
    return (
      <li className={ROW}>
        <div className="flex min-w-0 flex-1 gap-3 sm:gap-4">
          <Link to={href} tabIndex={-1} aria-hidden className="shrink-0">
            <Thumb id={doc.id} turn={doc.pageTurns[1]} version={doc.status} className="w-12" />
          </Link>
          <div className="min-w-0">
            <Link to={href} className="font-medium hover:underline">
              {doc.originalName}
            </Link>
            <p className="mt-1 text-sm font-medium text-danger">{t('inbox:row.failed')}</p>
            {doc.error && <p className="mt-0.5 text-sm text-ink-soft">{readingError(doc.error)}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end">
          <Button busy={pending} onClick={() => onRetry(doc)}>
            {!pending && <RotateCw aria-hidden className="size-4" />}
            {t('inbox:row.retry')}
          </Button>
        </div>
      </li>
    )
  }

  const meta = [doc.correspondent?.name, formatDate(doc.documentDate)].filter(Boolean).join(' · ')
  const overdue = doc.amountDirection === 'owe' && isPast(doc.dueDate)

  return (
    <li className={ROW}>
      <div className="flex min-w-0 flex-1 gap-3 sm:gap-4">
        <Link to={href} tabIndex={-1} aria-hidden className="shrink-0">
          <Thumb id={doc.id} turn={doc.pageTurns[1]} className="w-14 sm:w-16" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={href} className="font-serif text-lg font-semibold leading-snug hover:underline">
            {title}
          </Link>
          {meta && <p className="tabular mt-0.5 text-sm text-ink-soft">{meta}</p>}
          {(doc.kind || doc.category) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <KindLabel kind={doc.kind} />
              <CategoryLabel category={doc.category} />
            </div>
          )}
          {(doc.dueDate || doc.action) && (
            <p className="mt-2 flex items-start gap-1.5 text-sm">
              <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-faint" strokeWidth={1.75} />
              <span>
                {doc.dueDate && (
                  <span className={cn('tabular font-medium', overdue && 'text-owe')}>
                    {t(overdue ? 'common:doc.wasDue' : 'common:doc.due', { date: formatDate(doc.dueDate) })}
                  </span>
                )}
                {doc.dueDate && doc.action && <span className="text-ink-faint"> · </span>}
                {doc.action && <span className="text-ink-soft">{doc.action}</span>}
              </span>
            </p>
          )}
          <FlagChips flags={doc.flags} className="mt-2" />
        </div>
      </div>
      <div className="flex shrink-0 items-end justify-between gap-3 sm:w-36 sm:flex-col sm:items-end">
        <Amount doc={doc} className="sm:hidden" />
        <Amount doc={doc} align="end" className="max-sm:hidden" />
        <Button variant="primary" busy={pending} onClick={() => onFile(doc)} className="ml-auto sm:ml-0">
          {!pending && <Check aria-hidden className="size-4" />}
          {t('common:doc.file')}
        </Button>
      </div>
    </li>
  )
}
