import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Check } from 'lucide-react'
import type { Category } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Textarea } from '@/components/ui/Input'
import { useCreateCategory, useUpdateCategory } from '@/hooks/useCatalog'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'

// Muted colours that sit well on paper in both themes. Stored as hex.
const PALETTE = [
  { name: 'rust', hex: '#b4532a' },
  { name: 'ochre', hex: '#b7791f' },
  { name: 'olive', hex: '#6b7f2e' },
  { name: 'green', hex: '#2f7d5b' },
  { name: 'teal', hex: '#1f7a8c' },
  { name: 'blue', hex: '#3d5fa8' },
  { name: 'violet', hex: '#7a52a3' },
  { name: 'rose', hex: '#a8476c' },
  { name: 'grey', hex: '#6f6a63' },
] as const

interface CategoryDialogProps {
  /** The category being edited, or null for a new one. */
  category: Category | null
  onClose: () => void
  /** Offers "Delete" when editing. */
  onDelete?: (category: Category) => void
  /** Called with a newly created category, before the dialog closes. */
  onCreated?: (category: Category) => void
}

/** Create or edit a category. Rendered only while open, so its fields start fresh each time. */
export function CategoryDialog({ category, onClose, onDelete, onCreated }: CategoryDialogProps) {
  const { t } = useTranslation()
  const create = useCreateCategory()
  const update = useUpdateCategory()
  const [name, setName] = useState(category?.name ?? '')
  const [description, setDescription] = useState(category?.description ?? '')
  const [color, setColor] = useState<string | null>(category?.color ?? null)
  const busy = create.isPending || update.isPending
  const swatches: { name: string | null; hex: string }[] = [...PALETTE]
  if (color && !PALETTE.some((p) => p.hex.toLowerCase() === color.toLowerCase())) swatches.push({ name: null, hex: color })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const input = { name: name.trim(), description: description.trim() || null, color }
    if (!input.name) return
    const options = {
      onSuccess: (saved: Category) => {
        toast.success(t('settings:saved'))
        if (!category) onCreated?.(saved)
        onClose()
      },
      onError: (err: unknown) => toast.error(errorMessage(err)),
    }
    if (category) update.mutate({ id: category.id, input }, options)
    else create.mutate(input, options)
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t(category ? 'settings:categories.editTitle' : 'settings:categories.newTitle')}
      footer={
        <>
          {category && onDelete && (
            <Button variant="danger" onClick={() => onDelete(category)} className="sm:mr-auto">
              {t('common:delete')}
            </Button>
          )}
          <Button variant="quiet" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button type="submit" form="category-form" variant="primary" busy={busy} disabled={!name.trim()}>
            {t('common:save')}
          </Button>
        </>
      }
    >
      <form id="category-form" onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t('settings:categories.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus required maxLength={60} />
        </Field>
        <Field label={t('settings:categories.descriptionLabel')} hint={t('settings:categories.descriptionHint')}>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('settings:categories.descriptionPlaceholder')}
          />
        </Field>
        <div>
          <p id="category-color-label" className="mb-1.5 text-sm font-medium text-ink-soft">
            {t('settings:categories.color')}
          </p>
          <div role="radiogroup" aria-labelledby="category-color-label" className="flex flex-wrap gap-2">
            <button
              type="button"
              role="radio"
              aria-checked={color === null}
              onClick={() => setColor(null)}
              className={cn(
                'min-h-10 rounded-lg border px-3 text-sm font-medium',
                color === null ? 'border-accent bg-accent-soft text-ink' : 'border-line-strong text-ink-soft',
              )}
            >
              {t('settings:categories.colors.none')}
            </button>
            {swatches.map((swatch) => {
              const selected = color?.toLowerCase() === swatch.hex.toLowerCase()
              const label = swatch.name ? t(`settings:categories.colors.${swatch.name}`) : swatch.hex
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={label}
                  title={label}
                  onClick={() => setColor(swatch.hex)}
                  className={cn(
                    'flex size-10 items-center justify-center rounded-lg border-2 text-white',
                    selected ? 'border-ink' : 'border-transparent',
                  )}
                  style={{ background: swatch.hex }}
                >
                  {selected && <Check aria-hidden className="size-5" strokeWidth={3} />}
                </button>
              )
            })}
          </div>
        </div>
      </form>
    </Dialog>
  )
}
