import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { LogOut } from 'lucide-react'
import { authApi } from '@/api/endpoints'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Input'
import { errorMessage } from '@/lib/errors'
import { MIN_PASSWORD } from '@/pages/LoginPage'
import { useAuth } from '@/providers/AuthProvider'
import { Section } from './Section'

/** Change the one password, or sign out of this browser. */
export function AccountSection() {
  const { t } = useTranslation()
  const auth = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next.length < MIN_PASSWORD) return setError(t('common:errors.weak_password'))
    if (next !== repeat) return setError(t('auth:mismatch'))
    setError(null)
    setBusy(true)
    try {
      await authApi.changePassword(current, next)
      toast.success(t('settings:account.changed'))
      setCurrent('')
      setNext('')
      setRepeat('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const signOut = async () => {
    setSigningOut(true)
    try {
      await auth.logout()
    } catch (err) {
      toast.error(errorMessage(err))
      setSigningOut(false)
    }
  }

  return (
    <Section id="account" title={t('settings:account.title')} description={t('settings:account.description')}>
      <form onSubmit={submit} className="flex max-w-sm flex-col gap-4">
        <input type="text" name="username" autoComplete="username" value="paperwork" readOnly hidden />
        <Field label={t('settings:account.current')}>
          <Input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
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
        <div>
          <Button type="submit" busy={busy}>
            {t('settings:account.change')}
          </Button>
        </div>
      </form>

      <div className="mt-8 border-t border-line pt-6">
        <Button busy={signingOut} onClick={signOut}>
          {!signingOut && <LogOut aria-hidden className="size-4" />}
          {t('settings:account.signOut')}
        </Button>
      </div>
    </Section>
  )
}
