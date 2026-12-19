import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import type { Correspondent } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Input } from '@/components/ui/Input'
import { useCorrespondents } from '@/hooks/useCatalog'
import { CorrespondentDialog } from './CorrespondentDialog'
import { Section } from './Section'

const PREVIEW = 12

/** Who the papers come from. The model adds senders as it meets them; this is where to tidy up. */
export function CorrespondentsSection() {
  const { t } = useTranslation()
  const correspondents = useCorrespondents()
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [editing, setEditing] = useState<Correspondent | null>(null)

  const all = correspondents.data ?? []
  const needle = search.trim().toLocaleLowerCase()
  const matches = needle ? all.filter((c) => c.name.toLocaleLowerCase().includes(needle)) : all
  const shown = showAll || needle ? matches : matches.slice(0, PREVIEW)

  return (
    <Section id="correspondents" title={t('settings:correspondents.title')} description={t('settings:correspondents.description')}>
      {correspondents.isError && <ErrorNote error={correspondents.error} onRetry={() => void correspondents.refetch()} />}
      {correspondents.data &&
        (all.length === 0 ? (
          <p className="text-ink-soft">{t('settings:correspondents.empty')}</p>
        ) : (
          <>
            {all.length > PREVIEW && (
              <div className="relative mb-3">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('settings:correspondents.search')}
                  aria-label={t('settings:correspondents.search')}
                  className="pl-9"
                />
              </div>
            )}
            {shown.length === 0 ? (
              <p className="text-ink-soft">{t('settings:correspondents.noMatch')}</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {shown.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                    <p className="min-w-0 flex-1 truncate font-medium">
                      {c.name}{' '}
                      <span className="tabular text-sm font-normal text-ink-faint">
                        · {t('settings:documentCount', { count: c.count })}
                      </span>
                    </p>
                    <Button size="sm" onClick={() => setEditing(c)} aria-label={t('settings:correspondents.editNamed', { name: c.name })}>
                      {t('common:edit')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {!needle && matches.length > PREVIEW && (
              <Button variant="quiet" size="sm" className="mt-2" onClick={() => setShowAll((v) => !v)}>
                {showAll ? t('settings:correspondents.showFewer') : t('settings:correspondents.showAll', { count: matches.length })}
              </Button>
            )}
          </>
        ))}

      {editing && (
        <CorrespondentDialog
          key={editing.id}
          correspondent={editing}
          others={all.filter((c) => c.id !== editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </Section>
  )
}
