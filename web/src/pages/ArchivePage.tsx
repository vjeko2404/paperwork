import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Archive, Search, SearchX, X } from 'lucide-react'
import { KINDS, type DocSort, type DocumentQuery, type Kind } from '@/api/types'
import { ArchiveFilters, type ArchiveFilterValues } from '@/components/doc/ArchiveFilters'
import { ArchiveList } from '@/components/doc/ArchiveList'
import { Page } from '@/components/layout/Page'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Input } from '@/components/ui/Input'
import { Loading } from '@/components/ui/Spinner'
import { useDebounced } from '@/hooks/useDebounced'
import { useDocumentList } from '@/hooks/useDocuments'
import { cn } from '@/lib/cn'

const PAGE_SIZE = 50
const SORTS: DocSort[] = ['newest', 'oldest', 'date', 'title']
const FILTER_KEYS = ['category', 'correspondent', 'kind', 'year'] as const

const positiveInt = (s: string | null) => (s && /^\d+$/.test(s) && Number(s) > 0 ? Number(s) : undefined)

export function ArchivePage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()

  // The URL is the state. Any change other than paging starts again at page one.
  const update = (change: Record<string, string>) => {
    const next = new URLSearchParams(params)
    if (!('page' in change)) next.delete('page')
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  const q = params.get('q') ?? ''
  const [search, setSearch] = useState(q)
  const [seenQ, setSeenQ] = useState(q)
  if (q !== seenQ) {
    // The URL changed underneath us (back button, a link): follow it.
    setSeenQ(q)
    setSearch(q)
  }
  const settled = useDebounced(search, 300)
  useEffect(() => {
    const text = settled.trim()
    if (settled === search && text !== q) update({ q: text })
    // Runs only when the typed term settles; the URL itself is read fresh each time.
  }, [settled])

  const values: ArchiveFilterValues = {
    category: params.get('category') ?? '',
    correspondent: params.get('correspondent') ?? '',
    kind: params.get('kind') ?? '',
    year: params.get('year') ?? '',
    sort: params.get('sort') ?? '',
  }
  const page = positiveInt(params.get('page')) ?? 1
  const sort = SORTS.find((s) => s === values.sort)

  const query: DocumentQuery = {
    // Searching looks through everything, so a paper still in the inbox can be found too.
    state: q ? undefined : 'filed',
    q: q || undefined,
    categoryId: positiveInt(values.category),
    correspondentId: positiveInt(values.correspondent),
    kind: KINDS.find((k) => k === values.kind) as Kind | undefined,
    year: positiveInt(values.year),
    // Without a chosen order, a search is left to the server's ranking.
    sort: sort ?? (q ? undefined : 'date'),
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  }
  const list = useDocumentList(query)
  // Braces matter: Chromium's scrollTo returns a promise, and whatever an effect returns
  // React later calls as its cleanup.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page])
  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const filtered = FILTER_KEYS.some((key) => values[key])
  const clearFilters = () => update({ category: '', correspondent: '', kind: '', year: '' })

  return (
    <Page title={t('archive:title')}>
      <div className="relative mb-3">
        <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-faint" />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('archive:searchPlaceholder')}
          aria-label={t('archive:searchLabel')}
          enterKeyHint="search"
          className="h-13 rounded-xl pl-11 pr-11 text-base lg:h-12 lg:text-base [&::-webkit-search-cancel-button]:hidden"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label={t('archive:clearSearch')}
            className="absolute right-1.5 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft hover:bg-sunken hover:text-ink"
          >
            <X aria-hidden className="size-5" />
          </button>
        )}
      </div>

      <ArchiveFilters
        values={{ ...values, sort: sort ?? (q ? '' : 'date') }}
        searching={Boolean(q)}
        onChange={(change) => update(change)}
        onClear={clearFilters}
      />

      <div className="mt-5">
        {list.isPending ? (
          <Loading label={t('common:loading')} />
        ) : list.isError ? (
          <ErrorNote error={list.error} onRetry={() => void list.refetch()} />
        ) : items.length === 0 ? (
          q || filtered ? (
            <EmptyState icon={SearchX} title={t('archive:empty.noMatchTitle')}>
              <p>{t(q ? 'archive:empty.noMatchSearch' : 'archive:empty.noMatchFilters', { q })}</p>
              {filtered && (
                <div className="flex justify-center">
                  <Button onClick={clearFilters}>{t('archive:filters.clear')}</Button>
                </div>
              )}
            </EmptyState>
          ) : (
            <EmptyState icon={Archive} title={t('archive:empty.title')}>
              <p>{t('archive:empty.body')}</p>
              <p>
                <Link to="/" className="font-medium text-accent underline underline-offset-2">
                  {t('archive:empty.toInbox')}
                </Link>
              </p>
            </EmptyState>
          )
        ) : (
          <div className={cn('transition-opacity', list.isPlaceholderData && 'opacity-60')}>
            <p className="tabular mb-2 text-sm text-ink-soft" role="status">
              {q ? t('archive:resultsFor', { count: total, q }) : t('archive:count', { count: total })}
            </p>
            <ArchiveList items={items} />
            {pages > 1 && (
              <nav aria-label={t('archive:paging.label')} className="mt-4 flex items-center justify-between gap-3">
                <Button disabled={page <= 1} onClick={() => update({ page: page > 2 ? String(page - 1) : '' })}>
                  {t('archive:paging.previous')}
                </Button>
                <span className="tabular text-sm text-ink-soft">{t('archive:paging.status', { page, pages })}</span>
                <Button disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>
                  {t('archive:paging.next')}
                </Button>
              </nav>
            )}
          </div>
        )}
      </div>
    </Page>
  )
}
