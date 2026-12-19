import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { DocumentSummary } from '@/api/types'
import { formatDate } from '@/lib/format'
import { Amount } from './Amount'
import { CategoryLabel, KindLabel, Snippet } from './labels'

// One markup, two shapes: a stacked card on phones, a five-column line from `md` up.
const COLUMNS = 'md:grid md:grid-cols-[5.5rem_minmax(0,1fr)_9.5rem_9.5rem_7.5rem] md:items-start md:gap-4'

function ArchiveRow({ doc }: { doc: DocumentSummary }) {
  const { t } = useTranslation()
  const date = formatDate(doc.documentDate)
  return (
    <li>
      <Link
        to={`/documents/${doc.id}`}
        className={`block px-4 py-3.5 transition-colors hover:bg-sunken md:px-4 md:py-3 ${COLUMNS}`}
      >
        <span className="tabular hidden text-sm text-ink-soft md:block md:pt-0.5">{date || '—'}</span>
        <span className="block min-w-0">
          <span className="block font-serif text-[1.05rem] font-semibold leading-snug md:font-sans md:text-[0.95rem] md:font-medium">
            {doc.title || doc.originalName}
          </span>
          <span className="tabular mt-0.5 block text-sm text-ink-soft">
            {doc.correspondent?.name}
            {date && (
              // The date has its own column on desktop.
              <span className="md:hidden">
                {doc.correspondent && ' · '}
                {date}
              </span>
            )}
            {doc.state === 'inbox' && (
              <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-ink">
                {t('archive:stillInInbox')}
              </span>
            )}
          </span>
          {doc.snippet && <Snippet text={doc.snippet} className="mt-1.5" />}
        </span>
        <span className="mt-2 flex flex-wrap gap-1.5 md:contents">
          <span className="min-w-0 md:block">
            <KindLabel kind={doc.kind} />
          </span>
          <span className="min-w-0 md:block">
            <CategoryLabel category={doc.category} />
          </span>
        </span>
        <span className="mt-2 block md:mt-0">
          <Amount doc={doc} className="md:hidden" />
          <Amount doc={doc} align="end" className="max-md:hidden" />
        </span>
      </Link>
    </li>
  )
}

export function ArchiveList({ items }: { items: DocumentSummary[] }) {
  const { t } = useTranslation()
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className={`hidden border-b border-line bg-sunken/60 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-ink-faint ${COLUMNS}`}>
        <span>{t('archive:columns.date')}</span>
        <span>{t('archive:columns.document')}</span>
        <span>{t('archive:columns.kind')}</span>
        <span>{t('archive:columns.category')}</span>
        <span className="text-right">{t('archive:columns.amount')}</span>
      </div>
      <ul className="divide-y divide-line">
        {items.map((doc) => (
          <ArchiveRow key={doc.id} doc={doc} />
        ))}
      </ul>
    </div>
  )
}
