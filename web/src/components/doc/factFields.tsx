import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Field, Input, Textarea } from '@/components/ui/Input'
import { formatDate } from '@/lib/format'
import { parseAmount, parseDate } from '@/lib/parse'

/**
 * A draft that follows its saved value: typing changes the draft; when the saved value
 * changes underneath (a save came back, the document was re-read) the draft resets to it.
 */
function useDraft(saved: string) {
  const [draft, setDraft] = useState(saved)
  const [seen, setSeen] = useState(saved)
  if (saved !== seen) {
    setSeen(saved)
    setDraft(saved)
  }
  return [draft, setDraft] as const
}

const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.currentTarget.blur()
}

interface TextFactProps {
  label: string
  value: string | null
  onSave: (value: string | null) => void
  hint?: string
  placeholder?: string
  multiline?: boolean
  /** Suggestions offered while typing. */
  suggestions?: string[]
  listId?: string
  className?: string
  inputClassName?: string
  maxLength?: number
  uppercase?: boolean
}

/** A text fact, saved when the field is left. Empty saves as "not set". */
export function TextFact(props: TextFactProps) {
  const { label, value, onSave, hint, placeholder, multiline, suggestions, listId, className, inputClassName, maxLength, uppercase } = props
  const saved = value ?? ''
  const [draft, setDraft] = useDraft(saved)

  const commit = () => {
    const next = draft.trim()
    if (next !== draft) setDraft(next)
    if (next !== saved) onSave(next === '' ? null : next)
  }

  return (
    <Field label={label} hint={hint} className={className}>
      {multiline ? (
        <Textarea value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} onBlur={commit} className={inputClassName} />
      ) : (
        <Input
          value={draft}
          placeholder={placeholder}
          maxLength={maxLength}
          list={suggestions ? listId : undefined}
          autoComplete="off"
          onChange={(e) => setDraft(uppercase ? e.target.value.toUpperCase() : e.target.value)}
          onBlur={commit}
          onKeyDown={blurOnEnter}
          className={inputClassName}
        />
      )}
      {suggestions && listId && (
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </Field>
  )
}

interface ParsedFactProps<T> {
  label: string
  value: T | null
  onSave: (value: T | null) => void
  className?: string
}

/** A date typed as dd.mm.yyyy. Anything that is not a date stays unsaved and is marked. */
export function DateFact({ label, value, onSave, className }: ParsedFactProps<string>) {
  const { t } = useTranslation()
  const saved = formatDate(value)
  const [draft, setDraft] = useDraft(saved)
  const [invalid, setInvalid] = useState(false)

  const commit = () => {
    const parsed = parseDate(draft)
    if (parsed === undefined) return setInvalid(true)
    setInvalid(false)
    setDraft(formatDate(parsed))
    if (parsed !== (value ? value.slice(0, 10) : null)) onSave(parsed)
  }

  return (
    <Field label={label} error={invalid ? t('document:facts.invalidDate') : null} className={className}>
      <Input
        value={draft}
        placeholder={t('document:facts.datePlaceholder')}
        inputMode="decimal"
        autoComplete="off"
        aria-invalid={invalid}
        onChange={(e) => {
          setDraft(e.target.value)
          setInvalid(false)
        }}
        onBlur={commit}
        onKeyDown={blurOnEnter}
        className="tabular"
      />
    </Field>
  )
}

const plainAmount = (n: number | null, locale: string) =>
  n === null ? '' : new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(n)

/** An amount typed in either notation (1234,56 or 1234.56). */
export function AmountFact({ label, value, onSave, className }: ParsedFactProps<number>) {
  const { t, i18n } = useTranslation()
  const saved = plainAmount(value, i18n.language)
  const [draft, setDraft] = useDraft(saved)
  const [invalid, setInvalid] = useState(false)

  const commit = () => {
    const parsed = parseAmount(draft)
    if (parsed === undefined) return setInvalid(true)
    setInvalid(false)
    setDraft(plainAmount(parsed, i18n.language))
    if (parsed !== value) onSave(parsed)
  }

  return (
    <Field label={label} error={invalid ? t('document:facts.invalidAmount') : null} className={className}>
      <Input
        value={draft}
        inputMode="decimal"
        autoComplete="off"
        aria-invalid={invalid}
        onChange={(e) => {
          setDraft(e.target.value)
          setInvalid(false)
        }}
        onBlur={commit}
        onKeyDown={blurOnEnter}
        className="tabular"
      />
    </Field>
  )
}
