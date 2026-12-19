import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Correspondent } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Select } from '@/components/ui/Input'
import { useDeleteCorrespondent, useMergeCorrespondent, useRenameCorrespondent } from '@/hooks/useCatalog'
import { errorMessage } from '@/lib/errors'

interface CorrespondentDialogProps {
  correspondent: Correspondent
  others: Correspondent[]
  onClose: () => void
}

/** Rename a sender, fold it into another one, or remove it. Rendered only while open. */
export function CorrespondentDialog({ correspondent, others, onClose }: CorrespondentDialogProps) {
  const { t } = useTranslation()
  const rename = useRenameCorrespondent()
  const merge = useMergeCorrespondent()
  const remove = useDeleteCorrespondent()
  const [name, setName] = useState(correspondent.name)
  const [intoId, setIntoId] = useState('')
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const into = others.find((o) => String(o.id) === intoId)

  const done = (message: string) => ({
    onSuccess: () => {
      toast.success(message)
      onClose()
    },
    onError: (e: unknown) => toast.error(errorMessage(e)),
  })

  const submitRename = (e: FormEvent) => {
    e.preventDefault()
    const next = name.trim()
    if (!next || next === correspondent.name) return
    rename.mutate({ id: correspondent.id, name: next }, done(t('settings:saved')))
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={correspondent.name}
      footer={
        <Button variant="quiet" onClick={onClose}>
          {t('common:close')}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <form onSubmit={submitRename} className="flex items-end gap-2">
          <Field label={t('settings:correspondents.name')} className="flex-1">
            <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          </Field>
          <Button type="submit" variant="primary" busy={rename.isPending} disabled={!name.trim() || name.trim() === correspondent.name}>
            {t('settings:correspondents.rename')}
          </Button>
        </form>

        {others.length > 0 && (
          <div className="border-t border-line pt-5">
            <Field label={t('settings:correspondents.mergeLabel')} hint={t('settings:correspondents.mergeHint', { name: correspondent.name })}>
              <Select value={intoId} onChange={(e) => setIntoId(e.target.value)}>
                <option value="">{t('settings:correspondents.mergeChoose')}</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              className="mt-3"
              busy={merge.isPending}
              disabled={!into}
              onClick={() =>
                into &&
                merge.mutate(
                  { id: correspondent.id, intoId: into.id },
                  done(t('settings:correspondents.merged', { name: correspondent.name, into: into.name })),
                )
              }
            >
              {into ? t('settings:correspondents.mergeInto', { into: into.name }) : t('settings:correspondents.merge')}
            </Button>
          </div>
        )}

        <div className="border-t border-line pt-5">
          <p className="text-sm leading-relaxed text-ink-soft">
            {t('settings:correspondents.deleteHint', { count: correspondent.count })}
          </p>
          {confirmingDelete ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="danger"
                busy={remove.isPending}
                onClick={() => remove.mutate(correspondent.id, done(t('settings:correspondents.deleted', { name: correspondent.name })))}
              >
                {t('settings:correspondents.deleteConfirm')}
              </Button>
              <Button variant="quiet" onClick={() => setConfirmingDelete(false)}>
                {t('common:cancel')}
              </Button>
            </div>
          ) : (
            <Button variant="danger" className="mt-3" onClick={() => setConfirmingDelete(true)}>
              {t('settings:correspondents.delete')}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  )
}
