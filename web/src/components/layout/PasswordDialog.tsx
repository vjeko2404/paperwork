import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { authApi } from '@/api/endpoints'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Input'
import { errorMessage } from '@/lib/errors'
import { MIN_PASSWORD } from '@/pages/LoginPage'

/** Change the one password. Rendered only while open, so its fields start empty each time. */
export function PasswordDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next.length < MIN_PASSWORD) return setError(t('common:errors.weak_password'))
    if (next !== repeat) return setError(t('auth:mismatch'))
    setError(null)
    setBusy(true)
    try {
      await authApi.changePassword(current, next)
      toast.success(t('settings:account.changed'))
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('settings:account.change')}
      className="max-w-md"
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button type="submit" form="password-form" variant="primary" busy={busy}>
            {t('settings:account.change')}
          </Button>
        </>
      }
    >
      <form id="password-form" onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-ink-soft">{t('settings:account.hint')}</p>
        {/* Lets a password manager file the new password under the right entry. */}
        <input type="text" name="username" autoComplete="username" value="paperwork" readOnly hidden />
        <Field label={t('settings:account.current')}>
          <Input type="password" autoComplete="current-password" required autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label={t('settings:account.next')} hint={t('auth:setup.hint', { min: MIN_PASSWORD })}>
          <Input type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label={t('settings:account.repeat')}>
          <Input type="password" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  )
}
