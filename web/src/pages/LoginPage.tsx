import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Input'
import { Segmented } from '@/components/ui/Segmented'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/lib/errors'
import { setLanguage } from '@/locales/i18n'
import { LANGUAGES } from '@/locales/languages'
import { useAuth } from '@/providers/AuthProvider'

export const MIN_PASSWORD = 8

/** The front door. On the very first visit it asks you to choose the password instead. */
export function LoginPage({ mode }: { mode: 'setup' | 'login' }) {
  const { t, i18n } = useTranslation()
  const auth = useAuth()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [code, setCode] = useState('')
  // The server asking for a code is the other way to learn that two-step sign-in is on: this
  // page may have been open since before it was.
  const [codeAsked, setCodeAsked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const setup = mode === 'setup'
  const withCode = !setup && (auth.state?.totpEnabled || codeAsked)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (setup && password.length < MIN_PASSWORD) return setError(t('common:errors.weak_password'))
    if (setup && password !== repeat) return setError(t('auth:mismatch'))
    setError(null)
    setBusy(true)
    try {
      await (setup ? auth.setup(password) : auth.login(password, withCode ? code : undefined))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'invalid_login') setCodeAsked(true)
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <p className="text-center font-serif text-3xl font-semibold tracking-tight">{t('common:appName')}</p>
        <p className="mt-2 text-center text-ink-soft">{t(setup ? 'auth:setup.intro' : 'auth:login.intro')}</p>

        <form onSubmit={submit} className="mt-8 flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6 shadow-sheet">
          {/* Lets password managers attach the password to an account. */}
          <input type="text" name="username" autoComplete="username" value="paperwork" readOnly hidden />
          <Field label={t(setup ? 'auth:setup.password' : 'auth:login.password')} hint={setup ? t('auth:setup.hint', { min: MIN_PASSWORD }) : undefined}>
            <Input
              type="password"
              name="password"
              autoComplete={setup ? 'new-password' : 'current-password'}
              autoFocus
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {setup && (
            <Field label={t('auth:setup.repeat')}>
              <Input
                type="password"
                name="repeat"
                autoComplete="new-password"
                required
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
              />
            </Field>
          )}
          {withCode && (
            <Field label={t('auth:login.code')} hint={t('auth:login.codeHint')}>
              {/* Text, not a number pad: a recovery code has letters in it. */}
              <Input
                name="code"
                autoComplete="one-time-code"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                className="font-mono tracking-wider"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" busy={busy} className="mt-1 w-full">
            {t(setup ? 'auth:setup.submit' : 'auth:login.submit')}
          </Button>
        </form>

        <div className="mt-8 flex justify-center">
          <Segmented
            label={t('common:language')}
            value={i18n.language}
            onChange={setLanguage}
            options={LANGUAGES.map((l) => ({ value: l.code as string, label: l.label }))}
          />
        </div>
      </div>
    </div>
  )
}
