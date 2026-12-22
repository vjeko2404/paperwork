import type { MouseEvent } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { DocumentSummary } from '@/api/types'
import { cn } from '@/lib/cn'
import { formatDate, formatMonth } from '@/lib/format'
import { AmountInline } from './Amount'
import { Snippet } from './labels'

interface RowProps {
  doc: DocumentSummary
  selected: boolean
  onSelect?: (id: number) => void
}

/**
 * One document: when, what, from whom, how much, and a line of what it says. A stacked card on
 * phones; from `lg` up the date gets its own column so the eye can run down it.
 */
function ArchiveRow({ doc, selected, onSelect }: RowProps) {
  const { t } = useTranslation()
  const date = formatDate(doc.documentDate)
  const who = [doc.correspondent?.name, doc.kind && t(`common:kinds.${doc.kind}`)].filter(Boolean).join(' · ')

  // Beside the list the document opens in place; a modified click still opens its own page (in a new tab).
  const onClick = (e: MouseEvent) => {
    if (!onSelect || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onSelect(doc.id)
  }

  return (
    <li>
      <Link
        to={`/documents/${doc.id}`}
        data-doc-id={doc.id}
        aria-current={selected ? 'true' : undefined}
        onClick={onClick}
        className={cn(
          'flex scroll-mt-9 gap-3 border-b border-line px-4 py-3 transition-colors lg:px-3.5 lg:py-2.5',
          selected ? 'bg-accent-soft' : 'hover:bg-sunken',
        )}
      >
        <span className="tabular hidden w-11 shrink-0 pt-px text-[0.8125rem] leading-snug text-ink-soft lg:block">
          {date ? (
            <>
              {date.slice(0, 6)}
              <span className="block text-xs">{date.slice(6)}</span>
            </>
          ) : (
            '—'
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-start gap-3">
            <span className="line-clamp-2 min-w-0 flex-1 font-serif text-[1.05rem] font-semibold leading-snug lg:font-sans lg:text-[0.9rem]">
              {doc.title || doc.originalName}
            </span>
            <AmountInline doc={doc} className="shrink-0 text-[0.95rem] lg:text-sm" />
          </span>
          <span className="tabular text-sm lg:truncate lg:text-[0.8125rem]">
            {who}
            {date && (
              // The date has its own column from `lg` up.
              <span className="lg:hidden">
                {who && ' · '}
                {date}
              </span>
            )}
            {doc.state === 'inbox' && (
              <span className="ml-2 rounded bg-surface px-1.5 py-0.5 text-xs font-medium ring-1 ring-line-strong">
                {t('archive:stillInInbox')}
              </span>
            )}
          </span>
          {doc.snippet ? (
            <Snippet text={doc.snippet} className="line-clamp-2 lg:text-[0.8125rem]" />
          ) : (
            doc.summary && <span className="line-clamp-2 text-sm leading-snug text-ink-soft lg:line-clamp-1 lg:text-[0.8125rem]">{doc.summary}</span>
          )}
        </span>
      </Link>
    </li>
  )
}

interface ArchiveListProps {
  items: DocumentSummary[]
  /** Month headings; they only make sense while the list is in order of document date. */
  byMonth: boolean
  /** False while more rows can still be loaded: the last month's count is then not known yet. */
  complete: boolean
  selectedId: number | null
  /** Given when the document is shown beside the list instead of on a page of its own. */
  onSelect?: (id: number) => void
}

interface MonthGroup {
  /** `2026-12`, or empty for documents without a date. */
  month: string
  items: DocumentSummary[]
}

export function ArchiveList({ items, byMonth, complete, selectedId, onSelect }: ArchiveListProps) {
  const { t } = useTranslation()
  const rows = (docs: DocumentSummary[]) => (
    <ul>
      {docs.map((doc) => (
        <ArchiveRow key={doc.id} doc={doc} selected={doc.id === selectedId} onSelect={onSelect} />
      ))}
    </ul>
  )
  if (!byMonth) return rows(items)

  const groups: MonthGroup[] = []
  for (const doc of items) {
    const month = doc.documentDate?.slice(0, 7) ?? ''
    const last = groups[groups.length - 1]
    if (last?.month === month) last.items.push(doc)
    else groups.push({ month, items: [doc] })
  }

  return (
    <>
      {groups.map((group, i) => (
        <section key={group.month || 'none'}>
          <h2 className="tabular sticky top-0 z-[1] flex justify-between border-b border-line bg-sunken px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft lg:px-3.5">
            <span>{group.month ? formatMonth(group.month, 'long') : t('archive:list.noDate')}</span>
            {(complete || i < groups.length - 1) && <span>{group.items.length}</span>}
          </h2>
          {rows(group.items)}
        </section>
      ))}
    </>
  )
}
