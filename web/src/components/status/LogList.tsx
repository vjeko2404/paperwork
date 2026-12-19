import { useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { CircleAlert, Info, TriangleAlert } from 'lucide-react'
import type { LogEntry, LogLevel } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Segmented } from '@/components/ui/Segmented'
import { Loading } from '@/components/ui/Spinner'
import { useLog } from '@/hooks/useStatus'
import { cn } from '@/lib/cn'
import { readingError } from '@/lib/errors'
import { formatDateTime, formatMoney } from '@/lib/format'

const LEVELS: Record<LogLevel, { icon: typeof Info; tone: string }> = {
  info: { icon: Info, tone: 'text-ink-faint' },
  warn: { icon: TriangleAlert, tone: 'text-warn' },
  error: { icon: CircleAlert, tone: 'text-danger' },
}

// The events this version knows how to put into words. A newer server's event still shows, as its code.
const EVENTS = new Set([
  'received',
  'duplicate',
  'read',
  'reread',
  'read_failed',
  'model_retry',
  'deleted',
  'signed_in',
  'login_failed',
  'token_created',
  'token_removed',
  'totp_enabled',
  'totp_disabled',
  'recovery_code_used',
  'recovery_codes_renewed',
  'reading_model_changed',
  'reread_model_changed',
  'started',
  'server_error',
  'rate_failed',
])

/** The server logs a code and its facts; this turns them into a sentence in the reader's language. */
function describe(entry: LogEntry, t: TFunction): string {
  const d = entry.detail ?? {}
  if (!EVENTS.has(entry.event)) return [entry.event, entry.detail && JSON.stringify(entry.detail)].filter(Boolean).join(' ')
  const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '')
  return t(`status:log.events.${entry.event}`, {
    count: typeof d.pages === 'number' ? d.pages : 0,
    model: text(d.model),
    name: text(d.name),
    left: text(d.left),
    path: text(d.path),
    seconds: text(d.seconds),
    cost:
      typeof d.costEur === 'number' ? formatMoney(d.costEur, 'EUR') : typeof d.costUsd === 'number' ? formatMoney(d.costUsd, 'USD') : '',
    mode: d.mode === 'text' || d.mode === 'vision' ? t(`status:log.mode.${d.mode}`) : '',
    source: d.source === 'phone' || d.source === 'upload' ? t(`status:log.source.${d.source}`) : '',
    message: typeof d.message === 'string' ? readingError(d.message) : '',
  })
}

function LogRow({ entry }: { entry: LogEntry }) {
  const { t } = useTranslation()
  const { icon: Icon, tone } = LEVELS[entry.level] ?? LEVELS.info
  return (
    <li className="flex gap-3 px-4 py-3">
      <Icon aria-hidden className={cn('mt-0.5 size-4.5 shrink-0', tone)} strokeWidth={1.75} />
      <div className="min-w-0 flex-1 md:flex md:items-baseline md:gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[0.95rem] leading-snug [overflow-wrap:anywhere]">
            <span className="sr-only">{t(`status:log.levels.${entry.level}`)}: </span>
            {describe(entry, t)}
          </p>
          {entry.subject &&
            (entry.documentId !== null && entry.documentExists ? (
              <Link to={`/documents/${entry.documentId}`} className="mt-0.5 block truncate text-sm text-ink-soft underline-offset-2 hover:text-ink hover:underline">
                {entry.subject}
              </Link>
            ) : (
              <p className="mt-0.5 truncate text-sm text-ink-soft">{entry.subject}</p>
            ))}
        </div>
        <time dateTime={entry.at} className="tabular mt-0.5 block shrink-0 whitespace-nowrap text-xs text-ink-faint md:mt-0">
          {formatDateTime(entry.at)}
        </time>
      </div>
    </li>
  )
}

/** What the app has been doing, newest first: arrivals, readings, failures, and the odd server event. */
export function LogList() {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<'all' | 'problems'>('all')
  const log = useLog(filter === 'problems')
  const items = log.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <div className="pt-6">
      <Segmented
        label={t('status:log.filter')}
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: t('status:log.all') },
          { value: 'problems', label: t('status:log.problems') },
        ]}
      />
      <div className="mt-4">
        {log.isPending ? (
          <Loading label={t('common:loading')} />
        ) : log.isError ? (
          <ErrorNote error={log.error} onRetry={() => void log.refetch()} />
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-ink-soft">{t(filter === 'problems' ? 'status:log.emptyProblems' : 'status:log.empty')}</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {items.map((entry) => (
              <LogRow key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </div>
      {log.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button onClick={() => void log.fetchNextPage()} busy={log.isFetchingNextPage}>
            {t('status:log.older')}
          </Button>
        </div>
      )}
    </div>
  )
}
