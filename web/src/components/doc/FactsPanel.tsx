import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Check, CircleAlert } from 'lucide-react'
import { KINDS, type AmountDirection, type DocumentDetail, type DocumentPatch, type Kind } from '@/api/types'
import { CategoryDialog } from '@/components/settings/CategoryDialog'
import { Field, Select } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'
import { useCategories, useCorrespondents } from '@/hooks/useCatalog'
import { usePatchDocument } from '@/hooks/useDocuments'
import { errorMessage } from '@/lib/errors'
import { AmountFact, DateFact, TextFact } from './factFields'

const CURRENCIES = ['EUR', 'USD', 'CHF', 'GBP']
const DIRECTIONS: AmountDirection[] = ['owe', 'receive', 'info']
// The last entry of the category list: not a category, but the way to add one without leaving.
const NEW_CATEGORY = 'new'

function SaveStatus({ saving, saved }: { saving: boolean; saved: boolean }) {
  const { t } = useTranslation()
  return (
    <span role="status" className="flex min-h-5 items-center gap-1.5 text-xs text-ink-faint">
      {saving ? (
        <>
          <Spinner className="size-3.5" />
          {t('document:facts.saving')}
        </>
      ) : saved ? (
        <>
          <Check aria-hidden className="size-3.5" />
          {t('document:facts.saved')}
        </>
      ) : (
        t('document:facts.autosave')
      )}
    </span>
  )
}

/** What the model thinks this needs checking, each with a plain explanation. */
function FlagNotes({ doc }: { doc: DocumentDetail }) {
  const { t } = useTranslation()
  if (doc.flags.length === 0) return null
  return (
    <div className="rounded-xl bg-warn-soft px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-warn">
        <CircleAlert aria-hidden className="size-4" />
        {t('common:flags.heading')}
      </p>
      <ul className="mt-2 space-y-2 text-sm leading-snug">
        {doc.flags.map((flag) => (
          <li key={flag.code}>
            <span className="font-medium">{t(`common:flags.${flag.code}.label`)}.</span>{' '}
            <span className="text-ink-soft">{t(`common:flags.${flag.code}.help`)}</span>
            {flag.detail && (
              <span className="mt-0.5 block text-ink-soft">
                {flag.code === 'unreadable' && /^\d+$/.test(flag.detail)
                  ? t('common:flags.places', { count: Number(flag.detail) })
                  : flag.detail}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The facts about a document, each editable in place and saved as soon as you leave the field. */
export function FactsPanel({ doc }: { doc: DocumentDetail }) {
  const { t } = useTranslation()
  const patch = usePatchDocument(doc.id)
  const { data: categories = [] } = useCategories()
  const { data: correspondents = [] } = useCorrespondents()
  const [addingCategory, setAddingCategory] = useState(false)

  const save = (change: DocumentPatch) => patch.mutate(change, { onError: (e) => toast.error(errorMessage(e)) })

  return (
    <div className="flex flex-col gap-5">
      {doc.summary && <p className="font-serif text-[1.05rem] leading-relaxed">{doc.summary}</p>}
      <FlagNotes doc={doc} />

      {/* From `lg` up the section already carries this heading (with its collapse button). */}
      <div className="flex items-center justify-between gap-3 border-b border-line pb-2 lg:justify-end">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-faint lg:hidden">{t('document:facts.heading')}</h2>
        <SaveStatus saving={patch.isPending} saved={patch.isSuccess} />
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-6">
        <TextFact
          label={t('document:facts.title')}
          value={doc.title}
          placeholder={doc.originalName}
          onSave={(title) => save({ title })}
          className="col-span-2 sm:col-span-6"
          inputClassName="font-serif text-lg font-semibold lg:text-base"
        />

        <Field label={t('document:facts.kind')} className="col-span-2 sm:col-span-3">
          <Select value={doc.kind ?? ''} onChange={(e) => save({ kind: (e.target.value || null) as Kind | null })}>
            <option value="">{t('document:facts.notSet')}</option>
            {KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`common:kinds.${kind}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('document:facts.category')} className="col-span-2 sm:col-span-3">
          <Select
            value={doc.category?.id ?? ''}
            onChange={(e) => {
              // Choosing "new" changes nothing yet, so the list snaps back to the saved category.
              if (e.target.value === NEW_CATEGORY) setAddingCategory(true)
              else save({ categoryId: e.target.value ? Number(e.target.value) : null })
            }}
          >
            <option value="">{t('document:facts.noCategory')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            {/* A category that is no longer in the list still has to show. */}
            {doc.category && !categories.some((c) => c.id === doc.category?.id) && (
              <option value={doc.category.id}>{doc.category.name}</option>
            )}
            <hr />
            <option value={NEW_CATEGORY}>{t('document:facts.newCategory')}</option>
          </Select>
        </Field>

        <TextFact
          label={t('document:facts.correspondent')}
          value={doc.correspondent?.name ?? null}
          onSave={(correspondent) => save({ correspondent })}
          suggestions={correspondents.map((c) => c.name)}
          listId="correspondent-suggestions"
          className="col-span-2 sm:col-span-4"
        />
        <DateFact
          label={t('document:facts.documentDate')}
          value={doc.documentDate}
          onSave={(documentDate) => save({ documentDate })}
          className="col-span-2 sm:col-span-2"
        />

        <AmountFact
          label={t('document:facts.amount')}
          value={doc.amount}
          onSave={(amount) => save({ amount })}
          className="sm:col-span-2"
        />
        <TextFact
          label={t('document:facts.currency')}
          value={doc.currency}
          onSave={(currency) => save({ currency })}
          suggestions={CURRENCIES}
          listId="currency-suggestions"
          maxLength={3}
          uppercase
          className="sm:col-span-1"
        />
        <Field label={t('document:facts.direction')} className="col-span-2 sm:col-span-3">
          <Select
            value={doc.amountDirection ?? ''}
            onChange={(e) => save({ amountDirection: (e.target.value || null) as AmountDirection | null })}
          >
            <option value="">{t('document:facts.notSet')}</option>
            {DIRECTIONS.map((d) => (
              <option key={d} value={d}>
                {t(`document:facts.directions.${d}`)}
              </option>
            ))}
          </Select>
        </Field>
        <TextFact
          label={t('document:facts.amountLabel')}
          value={doc.amountLabel}
          placeholder={t('document:facts.amountLabelPlaceholder')}
          onSave={(amountLabel) => save({ amountLabel })}
          className="col-span-2 sm:col-span-6"
        />

        <DateFact
          label={t('document:facts.dueDate')}
          value={doc.dueDate}
          onSave={(dueDate) => save({ dueDate })}
          className="col-span-2 sm:col-span-2"
        />
        <TextFact
          label={t('document:facts.action')}
          value={doc.action}
          placeholder={t('document:facts.actionPlaceholder')}
          onSave={(action) => save({ action })}
          className="col-span-2 sm:col-span-4"
        />

        <TextFact
          label={t('document:facts.recipient')}
          value={doc.recipient}
          onSave={(recipient) => save({ recipient })}
          className="col-span-2 sm:col-span-6"
        />
      </div>

      {doc.references.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-sm font-medium text-ink-soft">{t('document:facts.references')}</h3>
          <dl className="divide-y divide-line rounded-lg border border-line text-sm">
            {doc.references.map((ref, i) => (
              <div key={i} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 px-3 py-2">
                <dt className="text-ink-soft">{ref.label}</dt>
                <dd className="tabular select-all break-all font-medium">{ref.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <TextFact
        label={t('document:facts.notes')}
        value={doc.notes}
        placeholder={t('document:facts.notesPlaceholder')}
        onSave={(notes) => save({ notes })}
        multiline
      />

      {addingCategory && (
        <CategoryDialog
          category={null}
          onClose={() => setAddingCategory(false)}
          onCreated={(created) => save({ categoryId: created.id })}
        />
      )}
    </div>
  )
}
