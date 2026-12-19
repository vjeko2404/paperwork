import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ModelInfo } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Input'
import { formatUsd } from '@/lib/format'

interface ModelPickerProps {
  label: string
  hint: string
  value: string
  models: ModelInfo[]
  onSave: (id: string) => void
}

const OTHER = '__other__'

/**
 * Picks a model by id. Offers the provider's list with prices when there is one, and always
 * accepts a typed id, so a model newer than the list (or a list that failed to load) is no obstacle.
 */
export function ModelPicker({ label, hint, value, models, onSave }: ModelPickerProps) {
  const { t } = useTranslation()
  const current = models.find((m) => m.id === value)
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setDraft(value)
  }
  const asText = typing || models.length === 0

  const price = (m: ModelInfo) => t('settings:reading.price', { input: formatUsd(m.inputPrice), output: formatUsd(m.outputPrice) })

  const commit = () => {
    const next = draft.trim()
    if (!next) return setDraft(value)
    if (next !== value) onSave(next)
  }

  return (
    <Field
      label={label}
      hint={
        <>
          {hint}
          {asText && models.length === 0 && <span className="mt-1 block">{t('settings:reading.noList')}</span>}
        </>
      }
    >
      {asText ? (
        <span className="flex gap-2">
          <Input
            value={draft}
            placeholder={t('settings:reading.idPlaceholder')}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="font-mono"
          />
          {models.length > 0 && (
            <Button
              onClick={() => {
                setDraft(value)
                setTyping(false)
              }}
            >
              {t('settings:reading.fromList')}
            </Button>
          )}
        </span>
      ) : (
        <Select value={value} onChange={(e) => (e.target.value === OTHER ? setTyping(true) : onSave(e.target.value))}>
          {/* The saved id may be newer than the list; keep showing it. */}
          {!current && <option value={value}>{value || t('settings:reading.notSet')}</option>}
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {price(m)}
            </option>
          ))}
          <option value={OTHER}>{t('settings:reading.other')}</option>
        </Select>
      )}
    </Field>
  )
}
