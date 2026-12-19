import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { CreatedToken, IngestToken } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Field, Input } from '@/components/ui/Input'
import { useCreateToken, useDeleteToken, useTokens } from '@/hooks/useSettings'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { CopyField } from './CopyField'
import { Section } from './Section'
import { ShortcutGuide } from './ShortcutGuide'

/** Access tokens for sending documents from outside the browser, and how to use one on an iPhone. */
export function TokensSection() {
  const { t } = useTranslation()
  const tokens = useTokens()
  const create = useCreateToken()
  const remove = useDeleteToken()
  const [name, setName] = useState('')
  const [created, setCreated] = useState<CreatedToken | null>(null)
  const [revoking, setRevoking] = useState<IngestToken | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    create.mutate(trimmed, {
      onSuccess: (token) => {
        setCreated(token)
        setName('')
      },
      onError: (err) => toast.error(errorMessage(err)),
    })
  }

  return (
    <Section id="iphone" title={t('settings:tokens.title')} description={t('settings:tokens.description')}>
      <div className="flex flex-col gap-8">
        <div>
          {tokens.isError && <ErrorNote error={tokens.error} onRetry={() => void tokens.refetch()} />}
          {tokens.data && tokens.data.length > 0 && (
            <ul className="mb-4 divide-y divide-line rounded-xl border border-line bg-surface">
              {tokens.data.map((token) => (
                <li key={token.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {token.name} <code className="ml-1 font-mono text-xs text-ink-faint">{token.prefix}…</code>
                    </p>
                    <p className="tabular text-sm text-ink-soft">
                      {t('settings:tokens.created', { date: formatDate(token.createdAt) })} ·{' '}
                      {token.lastUsedAt
                        ? t('settings:tokens.lastUsed', { date: formatDate(token.lastUsedAt) })
                        : t('settings:tokens.neverUsed')}
                    </p>
                  </div>
                  <Button size="sm" variant="danger" onClick={() => setRevoking(token)} aria-label={t('settings:tokens.revokeNamed', { name: token.name })}>
                    {t('settings:tokens.revoke')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {tokens.data?.length === 0 && <p className="mb-4 text-ink-soft">{t('settings:tokens.empty')}</p>}

          <form onSubmit={submit} className="flex items-end gap-2">
            <Field label={t('settings:tokens.nameLabel')} className="flex-1">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('settings:tokens.namePlaceholder')} maxLength={60} />
            </Field>
            <Button type="submit" busy={create.isPending} disabled={!name.trim()}>
              {t('settings:tokens.create')}
            </Button>
          </form>
        </div>

        <ShortcutGuide />
      </div>

      <Dialog
        open={created !== null}
        onClose={() => setCreated(null)}
        title={t('settings:tokens.createdTitle')}
        footer={
          <Button variant="primary" onClick={() => setCreated(null)}>
            {t('settings:tokens.createdDone')}
          </Button>
        }
      >
        <p className="mb-3 leading-relaxed text-ink-soft">{t('settings:tokens.createdBody', { name: created?.name ?? '' })}</p>
        {created && <CopyField value={created.token} />}
        <p className="mt-3 text-sm leading-relaxed text-ink-faint">{t('settings:tokens.createdHeader')}</p>
        {created && <CopyField value={`Bearer ${created.token}`} className="mt-1.5" />}
      </Dialog>

      <ConfirmDialog
        open={revoking !== null}
        onClose={() => setRevoking(null)}
        title={t('settings:tokens.revokeTitle', { name: revoking?.name ?? '' })}
        confirmLabel={t('settings:tokens.revoke')}
        cancelLabel={t('common:cancel')}
        danger
        busy={remove.isPending}
        onConfirm={() =>
          revoking &&
          remove.mutate(revoking.id, {
            onSuccess: () => setRevoking(null),
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      >
        <p>{t('settings:tokens.revokeBody')}</p>
      </ConfirmDialog>
    </Section>
  )
}
