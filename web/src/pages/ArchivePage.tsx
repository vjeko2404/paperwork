import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Archive, ArrowDownUp, Search, SearchX, SlidersHorizontal, X } from 'lucide-react'
import { KINDS, type DocSort, type DocumentFilter, type Kind } from '@/api/types'
import { ArchiveFilters, FILTER_KEYS, filterLabel, type ArchiveFilterValues } from '@/components/doc/ArchiveFilters'
import { ArchiveList } from '@/components/doc/ArchiveList'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Input } from '@/components/ui/Input'
import { Menu } from '@/components/ui/Menu'
import { Loading } from '@/components/ui/Spinner'
import { useDebounced } from '@/hooks/useDebounced'
import { useDocumentPages, useListFacets } from '@/hooks/useDocuments'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useStoredFlag } from '@/hooks/useStoredFlag'
import { cn } from '@/lib/cn'

// The document beside the list exists only on wide screens; a phone never fetches its code.
const ArchivePane = lazy(() => import('@/components/doc/ArchivePane').then((m) => ({ default: m.ArchivePane })))

const SORTS: DocSort[] = ['date', 'newest', 'oldest', 'title']
// From `lg` the list and the chosen document stand side by side; from 90rem the filters get a column too.
const SPLIT = '(min-width: 64rem)'
const WIDE = '(min-width: 90rem)'

const positiveInt = (s: string | null) => (s && /^\d+$/.test(s) && Number(s) > 0 ? Number(s) : undefined)

/** The end of what is loaded: fetches the next stretch when it scrolls into view, or on a click. */
function LoadMore({ loaded, busy, onMore }: { loaded: number; busy: boolean; onMore: () => void }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const more = useRef(onMore)
  useEffect(() => {
    more.current = onMore
  })
  // Watched anew after every stretch, so a list that is still short of the screen keeps filling.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) more.current()
    })
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [loaded])
  return (
    <div ref={ref} className="flex justify-center py-4">
      <Button size="sm" busy={busy} onClick={onMore}>
        {t('archive:list.more')}
      </Button>
    </div>
  )
}

export function ArchivePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const split = useMediaQuery(SPLIT)
  const wide = useMediaQuery(WIDE)
  const [columnOpen, setColumnOpen] = useStoredFlag('paperwork-archive-filters', true)
  const [sheetOpen, setSheetOpen] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const listBox = useRef<HTMLDivElement>(null)

  // The URL is the state. Anything that changes the list also lets go of the document chosen in it.
  const update = (change: Record<string, string>) => {
    const next = new URLSearchParams(params)
    if (!('doc' in change)) next.delete('doc')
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
  }
  const chosenSort = SORTS.find((s) => s === params.get('sort'))
  // Without a chosen order, a search is left to the server's ranking.
  const sort = chosenSort ?? (q ? undefined : 'date')

  const filter: DocumentFilter = {
    // Searching looks through everything, so a paper still in the inbox can be found too.
    state: q ? undefined : 'filed',
    q: q || undefined,
    categoryId: positiveInt(values.category),
    correspondentId: positiveInt(values.correspondent),
    kind: KINDS.find((k) => k === values.kind) as Kind | undefined,
    year: positiveInt(values.year),
  }
  const list = useDocumentPages({ ...filter, sort })
  const facets = useListFacets(filter)

  const items = useMemo(() => {
    // A document filed while the list is open shifts the stretches; no row may show twice.
    const seen = new Set<number>()
    return (list.data?.pages ?? []).flatMap((page) => page.items).filter((doc) => !seen.has(doc.id) && seen.add(doc.id))
  }, [list.data])
  const total = list.data?.pages.at(-1)?.total ?? 0

  const active = FILTER_KEYS.filter((key) => values[key])
  const clearFilters = () => update({ category: '', correspondent: '', kind: '', year: '' })
  const columnShown = wide && columnOpen

  // Beside the list a document is always on show: the chosen one, or else the first.
  const selectedId = split ? (positiveInt(params.get('doc')) ?? items[0]?.id ?? null) : null
  const index = selectedId === null ? -1 : items.findIndex((doc) => doc.id === selectedId)
  const select = (id: number) => update({ doc: String(id) })
  const loadMore = () => {
    if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage()
  }
  const move = (step: 1 | -1) => {
    const next = items[index + step]
    if (next) select(next.id)
    if (step > 0 && index + step >= items.length - 3) loadMore()
  }

  const listKey = JSON.stringify([filter, sort])
  useEffect(() => {
    listBox.current?.scrollTo(0, 0)
  }, [listKey])

  // The chosen row stays in sight, and keeps the keyboard focus if a row had it.
  const anyRows = items.length > 0
  useEffect(() => {
    if (selectedId === null) return
    const row = listBox.current?.querySelector<HTMLElement>(`[data-doc-id="${selectedId}"]`)
    if (!row) return
    row.scrollIntoView({ block: 'nearest' })
    if (document.activeElement?.closest('[data-doc-id]')) row.focus({ preventScroll: true })
  }, [selectedId, anyRows])

  // Keys for the whole page: / to search; with a document beside the list, ↑ ↓ or J K to walk
  // the list and Enter to open what is chosen. Typing, dialogs, menus and the full-screen scan
  // keep their keys to themselves.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keys.current = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      if (document.querySelector('dialog[open], [role="menu"], [data-scan-full]')) return
      const at = e.target instanceof HTMLElement ? e.target : document.body
      if (at.closest('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === '/') {
        e.preventDefault()
        searchInput.current?.focus()
        searchInput.current?.select()
        return
      }
      if (selectedId === null) return
      const step = e.key === 'ArrowDown' || e.key === 'j' ? 1 : e.key === 'ArrowUp' || e.key === 'k' ? -1 : 0
      if (step) {
        e.preventDefault()
        move(step)
        return
      }
      // Enter on another row chooses that row, as a click would; on the chosen one, or nowhere, it opens.
      const row = at.closest<HTMLElement>('[data-doc-id]')
      const elsewhere = at.closest('a, button') !== null && !row
      if (e.key === 'Enter' && !elsewhere && (!row || row.dataset.docId === String(selectedId))) {
        e.preventDefault()
        void navigate(`/documents/${selectedId}`)
      }
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const sortItems = [
    ...(q ? [{ label: t('archive:sort.relevance'), checked: !chosenSort, onSelect: () => update({ sort: '' }) }] : []),
    ...SORTS.map((s) => ({ label: t(`archive:sort.${s}`), checked: sort === s, onSelect: () => update({ sort: s }) })),
  ]
  const filters = (layout: 'list' | 'chips') => (
    <ArchiveFilters facets={facets.data} values={values} onChange={(change) => update(change)} layout={layout} />
  )

  return (
    <div className="lg:flex lg:h-[calc(100dvh-3rem)]">
      {columnShown && (
        <aside aria-label={t('archive:filters.button')} className="w-60 shrink-0 overflow-y-auto border-r border-line px-2.5 pb-6 pt-4">
          {filters('list')}
        </aside>
      )}

      <section aria-label={t('archive:list.label')} className="flex min-w-0 flex-col bg-surface lg:w-96 lg:shrink-0 lg:border-r lg:border-line xl:w-[28.5rem]">
        <div className="flex flex-col gap-2.5 border-b border-line px-4 pb-2.5 pt-5 lg:px-3.5 lg:pt-3">
          <div className="flex items-center gap-1.5">
            <h1 className="min-w-0 flex-1 truncate font-serif text-3xl font-semibold tracking-tight lg:text-2xl">{t('archive:title')}</h1>
            <Button
              aria-expanded={wide ? columnOpen : sheetOpen}
              onClick={() => (wide ? setColumnOpen(!columnOpen) : setSheetOpen(true))}
              className="lg:min-h-9 lg:px-3"
            >
              <SlidersHorizontal aria-hidden className="size-4" />
              {t('archive:filters.button')}
              {active.length > 0 && !columnShown && (
                <span className="tabular min-w-5 rounded-full bg-accent px-1.5 text-center text-xs font-semibold leading-5 text-on-accent">{active.length}</span>
              )}
            </Button>
            <Menu label={t('archive:sort.label')} items={sortItems}>
              <ArrowDownUp aria-hidden className="size-5" strokeWidth={1.75} />
            </Menu>
          </div>

          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-faint lg:left-3 lg:size-[1.15rem]" />
            <Input
              ref={searchInput}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('archive:searchPlaceholder')}
              aria-label={t('archive:searchLabel')}
              enterKeyHint="search"
              className="h-12 rounded-xl bg-paper pl-11 pr-11 text-base lg:h-10 lg:rounded-lg lg:pl-9.5 lg:pr-10 lg:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t('archive:clearSearch')}
                className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft hover:bg-sunken hover:text-ink lg:size-8"
              >
                <X aria-hidden className="size-5 lg:size-4" />
              </button>
            )}
          </div>

          {/* With the filter column folded away or not there at all, what is chosen shows here. */}
          {active.length > 0 && !columnShown && (
            <ul className="flex flex-wrap gap-1.5">
              {active.map((key) => {
                const name = filterLabel(key, values[key], facets.data, (kind) => t(`common:kinds.${kind}`)) ?? '…'
                return (
                  <li key={key} className="max-w-full">
                    <button
                      type="button"
                      onClick={() => update({ [key]: '' })}
                      aria-label={t('archive:filters.remove', { name })}
                      className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-accent bg-accent-soft pl-3 pr-2 text-sm font-medium lg:min-h-7"
                    >
                      <span className="truncate">{name}</span>
                      <X aria-hidden className="size-3.5 shrink-0" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="flex min-h-5 items-center justify-between gap-3 text-sm lg:text-[0.8125rem]">
            <p role="status" className="tabular text-ink-soft">
              {list.isSuccess && (q ? t('archive:resultsFor', { count: total, q }) : t('archive:count', { count: total }))}
            </p>
            {active.length > 0 && (
              <button type="button" onClick={clearFilters} className="shrink-0 rounded font-semibold text-accent hover:underline">
                {t('archive:filters.clear')}
              </button>
            )}
          </div>
        </div>

        <div ref={listBox} className={cn('transition-opacity lg:min-h-0 lg:flex-1 lg:overflow-y-auto', list.isPlaceholderData && 'opacity-60')}>
          {list.isPending ? (
            <Loading label={t('common:loading')} />
          ) : list.isError ? (
            <div className="p-4">
              <ErrorNote error={list.error} onRetry={() => void list.refetch()} />
            </div>
          ) : items.length === 0 ? (
            q || active.length > 0 ? (
              <EmptyState icon={SearchX} title={t('archive:empty.noMatchTitle')}>
                <p>{t(q ? 'archive:empty.noMatchSearch' : 'archive:empty.noMatchFilters', { q })}</p>
                {active.length > 0 && (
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
            <>
              <ArchiveList
                items={items}
                byMonth={sort === 'date'}
                complete={!list.hasNextPage}
                selectedId={selectedId}
                onSelect={split ? select : undefined}
              />
              {list.hasNextPage && <LoadMore loaded={items.length} busy={list.isFetchingNextPage} onMore={loadMore} />}
            </>
          )}
        </div>
        {anyRows && <p className="hidden border-t border-line px-3.5 py-2 text-xs text-ink-soft lg:block">{t('archive:list.keys')}</p>}
      </section>

      {split &&
        (selectedId !== null ? (
          <Suspense fallback={<div className="flex-1" />}>
            <ArchivePane
              id={selectedId}
              summary={items[index]}
              position={index >= 0 ? { n: index + 1, total } : null}
              onPrevious={index > 0 ? () => move(-1) : undefined}
              onNext={index + 1 < items.length || (index >= 0 && list.hasNextPage) ? () => move(1) : undefined}
            />
          </Suspense>
        ) : (
          <div className="flex-1" />
        ))}

      <Dialog
        open={sheetOpen && !wide}
        onClose={() => setSheetOpen(false)}
        title={t('archive:filters.button')}
        footer={
          <>
            {active.length > 0 && (
              <Button variant="quiet" onClick={clearFilters}>
                {t('archive:filters.clear')}
              </Button>
            )}
            <Button variant="primary" onClick={() => setSheetOpen(false)}>
              {t('archive:filters.show', { count: total })}
            </Button>
          </>
        }
      >
        {filters('chips')}
      </Dialog>
    </div>
  )
}
