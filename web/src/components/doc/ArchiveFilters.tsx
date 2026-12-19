import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { KINDS, type DocSort, type Kind } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Input'
import { useCategories, useCorrespondents, useFacets } from '@/hooks/useCatalog'

export interface ArchiveFilterValues {
  category: string
  correspondent: string
  kind: string
  year: string
  sort: string
}

interface ArchiveFiltersProps {
  values: ArchiveFilterValues
  searching: boolean
  onChange: (change: Partial<ArchiveFilterValues>) => void
  onClear: () => void
}

const SORTS: DocSort[] = ['date', 'newest', 'oldest', 'title']

/**
 * Narrowing the archive. Every choice lives in the URL, so a filtered view can be bookmarked.
 * Only choices that lead somewhere are offered: the archive lists filed documents, a search looks
 * through all of them, so a sender whose last document was deleted drops out of the list.
 */
export function ArchiveFilters({ values, searching, onChange, onClear }: ArchiveFiltersProps) {
  const { t } = useTranslation()
  const { data: categories = [] } = useCategories()
  const { data: correspondents = [] } = useCorrespondents()
  const { data: facets } = useFacets()

  const inUse = (x: { count: number; filed: number }) => (searching ? x.count : x.filed) > 0
  // A choice already made (a bookmark, say) stays in its list even when nothing matches it now.
  const categoryOptions = categories.filter((c) => inUse(c) || String(c.id) === values.category)
  const correspondentOptions = correspondents.filter((c) => inUse(c) || String(c.id) === values.correspondent)
  const kinds: Kind[] = KINDS.filter((kind) => kind === values.kind || facets?.kinds.some((k) => k.kind === kind && inUse(k)))
  const years = (facets?.years ?? []).filter(inUse).map((y) => y.year)
  const active = Boolean(values.category || values.correspondent || values.kind || values.year)

  return (
    <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
      <Select aria-label={t('archive:filters.category')} value={values.category} onChange={(e) => onChange({ category: e.target.value })} className="md:w-44">
        <option value="">{t('archive:filters.allCategories')}</option>
        {categoryOptions.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <Select aria-label={t('archive:filters.correspondent')} value={values.correspondent} onChange={(e) => onChange({ correspondent: e.target.value })} className="md:w-44">
        <option value="">{t('archive:filters.allCorrespondents')}</option>
        {correspondentOptions.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <Select aria-label={t('archive:filters.kind')} value={values.kind} onChange={(e) => onChange({ kind: e.target.value })} className="md:w-40">
        <option value="">{t('archive:filters.allKinds')}</option>
        {kinds.map((kind) => (
          <option key={kind} value={kind}>
            {t(`common:kinds.${kind}`)}
          </option>
        ))}
      </Select>
      <Select aria-label={t('archive:filters.year')} value={values.year} onChange={(e) => onChange({ year: e.target.value })} className="md:w-32">
        <option value="">{t('archive:filters.allYears')}</option>
        {years.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
        {values.year && !years.includes(Number(values.year)) && <option value={values.year}>{values.year}</option>}
      </Select>
      <Select aria-label={t('archive:sort.label')} value={values.sort} onChange={(e) => onChange({ sort: e.target.value })} className="col-span-2 md:ml-auto md:w-52">
        {searching && <option value="">{t('archive:sort.relevance')}</option>}
        {SORTS.map((sort) => (
          <option key={sort} value={sort}>
            {t(`archive:sort.${sort}`)}
          </option>
        ))}
      </Select>
      {active && (
        <Button variant="quiet" size="sm" onClick={onClear} className="col-span-2 justify-self-start">
          <X aria-hidden className="size-4" />
          {t('archive:filters.clear')}
        </Button>
      )}
    </div>
  )
}
