import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import type { Category } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { useCategories, useDeleteCategory } from '@/hooks/useCatalog'
import { errorMessage } from '@/lib/errors'
import { CategoryDialog } from './CategoryDialog'
import { Section } from './Section'

/** The folders of the archive. Their descriptions are what the model sorts by. */
export function CategoriesSection() {
  const { t } = useTranslation()
  const categories = useCategories()
  const remove = useDeleteCategory()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)

  return (
    <Section id="categories" title={t('settings:categories.title')} description={t('settings:categories.description')}>
      {categories.isError && <ErrorNote error={categories.error} onRetry={() => void categories.refetch()} />}
      {categories.data && (
        <>
          {categories.data.length === 0 ? (
            <p className="mb-4 text-ink-soft">{t('settings:categories.empty')}</p>
          ) : (
            <ul className="mb-4 divide-y divide-line rounded-xl border border-line bg-surface">
              {categories.data.map((category) => (
                <li key={category.id} className="flex items-start gap-3 px-4 py-3">
                  <span
                    aria-hidden
                    className="mt-1.5 size-3 shrink-0 rounded-full border border-line-strong"
                    style={category.color ? { background: category.color, borderColor: category.color } : undefined}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {category.name}{' '}
                      <span className="tabular text-sm font-normal text-ink-faint">
                        · {t('settings:documentCount', { count: category.count })}
                      </span>
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-soft">
                      {category.description || t('settings:categories.noDescription')}
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setEditing(category)} aria-label={t('settings:categories.editNamed', { name: category.name })}>
                    {t('common:edit')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden className="size-4" />
            {t('settings:categories.add')}
          </Button>
        </>
      )}

      {editing && (
        <CategoryDialog
          category={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDelete={(category) => {
            setEditing(null)
            setDeleting(category)
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('settings:categories.deleteTitle', { name: deleting?.name ?? '' })}
        confirmLabel={t('common:delete')}
        cancelLabel={t('common:cancel')}
        danger
        busy={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => setDeleting(null),
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      >
        <p>{t('settings:categories.deleteBody', { count: deleting?.count ?? 0 })}</p>
      </ConfirmDialog>
    </Section>
  )
}
