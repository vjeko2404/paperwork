import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { ListFacets } from '@/api/types'
import { Input } from '@/components/ui/Input'
import { cn } from '@/lib/cn'

export interface ArchiveFilterValues {
  category: string
  correspondent: string
  kind: string
  year: string
}

export const FILTER_KEYS = ['year', 'kind', 'category', 'correspondent'] as const
export type FilterKey = (typeof FILTER_KEYS)[number]

/** The name of a chosen filter, as the lists below show it; null while the counts are loading. */
export function filterLabel(key: FilterKey, value: string, facets: ListFacets | undefined, kindName: (kind: string) => string) {
  if (key === 'year') return value
  if (key === 'kind') return kindName(value)
  const list = key === 'category' ? facets?.categories : facets?.correspondents
  return list?.find((x) => String(x.id) === value)?.name ?? null
}

type Layout = 'list' | 'chips'

interface OptionProps {
  layout: Layout
  selected: boolean
  count: number
  onClick: () => void
  children: ReactNode
}

function Option({ layout, selected, count, onClick, children }: OptionProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'items-center gap-2 text-left transition-colors',
        layout === 'list'
          ? 'flex min-h-9 w-full rounded-lg px-2.5 text-sm'
          : 'inline-flex min-h-11 max-w-full rounded-full border px-3.5 text-[0.95rem]',
        selected
          ? cn('bg-accent-soft font-semibold', layout === 'chips' && 'border-accent')
          : layout === 'list'
            ? 'hover:bg-sunken'
            : 'border-line-strong bg-surface hover:bg-sunken',
      )}
    >
      {children}
      <span className={cn('tabular text-xs font-normal text-ink-soft', layout === 'list' && 'ml-auto pl-1')}>{count}</span>
    </button>
  )
}

function Group({ title, layout, children }: { title: string; layout: Layout; children: ReactNode }) {
  return (
    <section>
      <h3 className={cn('mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft', layout === 'list' && 'px-2.5')}>{title}</h3>
      <div className={layout === 'list' ? 'flex flex-col gap-0.5' : 'flex flex-wrap gap-2'}>{children}</div>
    </section>
  )
}

// A long tail of senders stays folded behind its most frequent few; a very long one can be typed into.
const SENDERS_SHOWN = 6
const FIND_FROM = 12

interface ArchiveFiltersProps {
  facets: ListFacets | undefined
  values: ArchiveFilterValues
  onChange: (change: Partial<ArchiveFilterValues>) => void
  /** A column of rows beside the list, or wrapping chips in the sheet a phone shows. */
  layout: Layout
  className?: string
}

/**
 * Narrowing the archive. Every choice lives in the URL, so a filtered view can be bookmarked.
 * The numbers come from the server for exactly the list on screen, so only choices that lead
 * somewhere are offered, and each says how many documents it leaves.
 */
export function ArchiveFilters({ facets, values, onChange, layout, className }: ArchiveFiltersProps) {
  const { t } = useTranslation()
  const [allSenders, setAllSenders] = useState(false)
  const [find, setFind] = useState('')
  if (!facets) return null

  // Choosing what is already chosen takes the filter away again.
  const toggle = (key: FilterKey, value: string) => onChange({ [key]: values[key] === value ? '' : value })

  const senders = facets.correspondents
  const needle = find.trim().toLowerCase()
  const shownSenders = allSenders
    ? senders.filter((c) => !needle || c.name.toLowerCase().includes(needle) || String(c.id) === values.correspondent)
    : senders.filter((c, i) => i < SENDERS_SHOWN || String(c.id) === values.correspondent)
  const name = 'min-w-0 truncate'

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {facets.years.length > 0 && (
        <Group title={t('archive:filters.year')} layout={layout}>
          {facets.years.map((y) => (
            <Option key={y.year} layout={layout} selected={String(y.year) === values.year} count={y.count} onClick={() => toggle('year', String(y.year))}>
              <span className="tabular">{y.year}</span>
            </Option>
          ))}
        </Group>
      )}
      {facets.kinds.length > 0 && (
        <Group title={t('archive:filters.kind')} layout={layout}>
          {facets.kinds.map((k) => (
            <Option key={k.kind} layout={layout} selected={k.kind === values.kind} count={k.count} onClick={() => toggle('kind', k.kind)}>
              <span className={name}>{t(`common:kinds.${k.kind}`)}</span>
            </Option>
          ))}
        </Group>
      )}
      {facets.categories.length > 0 && (
        <Group title={t('archive:filters.category')} layout={layout}>
          {facets.categories.map((c) => (
            <Option key={c.id} layout={layout} selected={String(c.id) === values.category} count={c.count} onClick={() => toggle('category', String(c.id))}>
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full border border-line-strong"
                style={c.color ? { background: c.color, borderColor: c.color } : undefined}
              />
              <span className={name}>{c.name}</span>
            </Option>
          ))}
        </Group>
      )}
      {senders.length > 0 && (
        <Group title={t('archive:filters.correspondent')} layout={layout}>
          {allSenders && senders.length >= FIND_FROM && (
            <Input
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder={t('archive:filters.findSender')}
              aria-label={t('archive:filters.findSender')}
              className={cn('mb-1 lg:h-9', layout === 'chips' && 'w-full')}
            />
          )}
          {shownSenders.map((c) => (
            <Option key={c.id} layout={layout} selected={String(c.id) === values.correspondent} count={c.count} onClick={() => toggle('correspondent', String(c.id))}>
              <span className={name}>{c.name}</span>
            </Option>
          ))}
          {senders.length > SENDERS_SHOWN && (
            <button
              type="button"
              aria-expanded={allSenders}
              onClick={() => {
                setAllSenders(!allSenders)
                setFind('')
              }}
              className={cn(
                'rounded-lg text-left text-sm font-semibold text-accent hover:bg-sunken',
                layout === 'list' ? 'min-h-9 px-2.5' : 'min-h-11 px-2',
              )}
            >
              {allSenders ? t('archive:filters.fewerSenders') : t('archive:filters.allSenders', { count: senders.length })}
            </button>
          )}
        </Group>
      )}
    </div>
  )
}
