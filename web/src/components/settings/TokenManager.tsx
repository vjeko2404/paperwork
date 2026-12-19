import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { AccessToken, CreatedToken, TokenScope } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Field, Input } from '@/components/ui/Input'
import { useCreateToken, useDeleteToken, useTokens } from '@/hooks/useSettings'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { CopyField } from './CopyField'

interface TokenManagerProps {
  /** Which kind of token this list shows and creates. */
  scope: TokenScope
  namePlaceholder: string
  /** What revoking means for whoever uses a token of this kind. */
  revokeBody: string
  /** Introduces the ready-made "Bearer …" value shown with a new token. */
  createdHeader: string
}

/** The tokens of one kind: who has one, a way to make another, and a way to take one back. */
export function TokenManager({ scope, namePlaceholder, revokeBody, createdHeader }: TokenManagerProps) {
  const { t } = useTranslation()
  const tokens = useTokens()
  const create = useCreateToken()
  const remove = useDeleteToken()
  const [name, setName] = useState('')
  const [created, setCreated] = useState<CreatedToken | null>(null)
  const [revoking, setRevoking] = useState<AccessToken | null>(null)
  const mine = tokens.data?.filter((token) => token.scope === scope)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    create.mutate(
      { name: trimmed, scope },
      {
        onSuccess: (token) => {
          setCreated(token)
          setName('')
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    )
  }

  return (
    <div>
      {tokens.isError && <ErrorNote error={tokens.error} onRetry={() => void tokens.refetch()} />}
      {mine && mine.length > 0 && (
        <ul className="mb-4 divide-y divide-line rounded-xl border border-line bg-surface">
          {mine.map((token) => (
            <li key={token.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {token.name} <code className="ml-1 font-mono text-xs text-ink-faint">{token.prefix}…</code>
                </p>
                <p className="tabular text-sm text-ink-soft">
                  {t('settings:tokens.created', { date: formatDate(token.createdAt) })} ·{' '}
                  {token.lastUsedAt ? t('settings:tokens.lastUsed', { date: formatDate(token.lastUsedAt) }) : t('settings:tokens.neverUsed')}
                </p>
              </div>
              <Button size="sm" variant="danger" onClick={() => setRevoking(token)} aria-label={t('settings:tokens.revokeNamed', { name: token.name })}>
                {t('settings:tokens.revoke')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {mine?.length === 0 && <p className="mb-4 text-ink-soft">{t('settings:tokens.empty')}</p>}

      <form onSubmit={submit} className="flex items-end gap-2">
        <Field label={t('settings:tokens.nameLabel')} className="flex-1">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={namePlaceholder} maxLength={60} />
        </Field>
        <Button type="submit" busy={create.isPending} disabled={!name.trim()}>
          {t('settings:tokens.create')}
        </Button>
      </form>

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
        <p className="mt-3 text-sm leading-relaxed text-ink-faint">{createdHeader}</p>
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
        <p>{revokeBody}</p>
      </ConfirmDialog>
    </div>
  )
}
