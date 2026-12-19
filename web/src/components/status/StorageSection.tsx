import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { Status } from '@/api/types'
import { Section } from '@/components/settings/Section'
import { formatBytes, formatNumber, formatShare } from '@/lib/format'

// Fixed order, fixed colours: a part keeps its colour whatever the others weigh.
const PARTS = [
  { key: 'originals', field: 'originalsBytes', color: 'var(--viz-1)' },
  { key: 'pageImages', field: 'pageImagesBytes', color: 'var(--viz-2)' },
  { key: 'thumbnails', field: 'thumbnailsBytes', color: 'var(--viz-3)' },
  { key: 'database', field: 'databaseBytes', color: 'var(--viz-4)' },
  { key: 'other', field: 'otherBytes', color: 'var(--line-strong)' },
] as const

const SUBHEAD = 'mb-3 text-sm font-semibold'

/** How much disk the archive takes, what that is made of, and which documents weigh most. */
export function StorageSection({ storage }: { storage: Status['storage'] }) {
  const { t } = useTranslation()
  const parts = PARTS.map((p) => ({ ...p, name: t(`status:storage.parts.${p.key}`), bytes: storage[p.field] })).filter((p) => p.bytes > 0)

  return (
    <Section id="storage" title={t('status:storage.title')} description={t('status:storage.description')}>
      <div className="flex flex-col gap-8">
        <div>
          <p className="text-sm text-ink-soft">{t('status:storage.used')}</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight">{formatBytes(storage.totalBytes)}</p>
          {storage.diskFreeBytes !== null && storage.diskTotalBytes !== null && (
            <p className="mt-1 text-sm text-ink-soft">
              {t('status:storage.free', { free: formatBytes(storage.diskFreeBytes), total: formatBytes(storage.diskTotalBytes) })}
            </p>
          )}

          {/* One whole split into its parts: a thin bar, with names and sizes in the list below. */}
          <div
            role="img"
            aria-label={`${t('status:storage.barLabel')}: ${parts.map((p) => `${p.name} ${formatBytes(p.bytes)}`).join(', ')}`}
            className="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full"
          >
            {parts.map((p) => (
              <span
                key={p.key}
                title={`${p.name}: ${formatBytes(p.bytes)}`}
                className="min-w-1 basis-0"
                style={{ flexGrow: p.bytes, background: p.color }}
              />
            ))}
          </div>
          <ul className="tabular mt-3 divide-y divide-line text-sm">
            {parts.map((p) => (
              <li key={p.key} className="flex items-center gap-2.5 py-2">
                <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
                <span className="min-w-0 flex-1">{p.name}</span>
                <span className="w-12 text-right text-ink-faint">{formatShare(p.bytes / storage.totalBytes)}</span>
                <span className="w-20 text-right">{formatBytes(p.bytes)}</span>
              </li>
            ))}
          </ul>
        </div>

        {storage.largest.length > 0 && (
          <div>
            <h3 className={SUBHEAD}>{t('status:storage.largest')}</h3>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface text-sm">
              {storage.largest.map((d) => (
                <li key={d.id}>
                  <Link to={`/documents/${d.id}`} className="tabular flex items-baseline gap-3 px-4 py-2.5 transition-colors hover:bg-sunken">
                    <span className="min-w-0 flex-1 truncate font-medium">{d.title}</span>
                    <span className="shrink-0 text-ink-faint max-sm:hidden">{t('status:pages', { count: d.pages })}</span>
                    <span className="w-20 shrink-0 text-right">{formatBytes(d.bytes)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  )
}

/** The archive in plain counts. Trouble (waiting, failed) only shows up when there is some. */
export function DocumentsSection({ documents }: { documents: Status['documents'] }) {
  const { t } = useTranslation()
  const facts = (['count', 'pages', 'text', 'vision', 'phone', 'waiting', 'failed'] as const).filter(
    (key) => (key !== 'waiting' && key !== 'failed') || documents[key] > 0,
  )
  return (
    <Section id="documents" title={t('status:documents.title')} description={t('status:documents.description')}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        {facts.map((key) => (
          <div key={key}>
            <dt className="text-sm text-ink-soft">{t(`status:documents.${key}`)}</dt>
            <dd className="mt-0.5 text-xl font-semibold tracking-tight">{formatNumber(documents[key])}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}
