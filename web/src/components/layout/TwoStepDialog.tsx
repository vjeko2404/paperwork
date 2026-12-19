import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Check, Copy } from 'lucide-react'
import { renderSVG } from 'uqr'
import { authApi } from '@/api/endpoints'
import { CopyField } from '@/components/settings/CopyField'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Field, Input } from '@/components/ui/Input'
import { Loading } from '@/components/ui/Spinner'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { useAuth } from '@/providers/AuthProvider'

/** Where the dialog is: the overview, the new secret waiting to be confirmed, or fresh recovery codes to save. */
type Stage = { step: 'status' } | { step: 'scan'; secret: string } | { step: 'codes'; codes: string[] }

/** What an authenticator app reads from the QR code. The host tells two Paperwork archives apart in the app. */
function otpauthUri(secret: string): string {
  const label = encodeURIComponent(`Paperwork:${window.location.host}`)
  return `otpauth://totp/${label}?secret=${secret}&issuer=Paperwork`
}

/** The secret as a QR code: always dark on white with a quiet zone, whatever the theme, so cameras read it. */
function QrCode({ text }: { text: string }) {
  const svg = renderSVG(text, { ecc: 'M', border: 3 })
  return <img alt="" src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} className="size-44 shrink-0 rounded-lg border border-line bg-white" />
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // no clipboard access (e.g. plain http); the codes stay selectable
    }
  }
  return (
    <div>
      <ul className="grid select-all grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg border border-line bg-sunken px-4 py-3 font-mono text-[0.9rem]">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <Button size="sm" className="mt-2" onClick={() => void copy()}>
        {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
        {copied ? t('common:copied') : t('common:copy')}
      </Button>
    </div>
  )
}

/**
 * Two-step sign-in: a code from an authenticator app on top of the password. Rendered only while
 * open. Switching it on takes two steps here as well, so that it is never on without the app
 * having proved it can produce a code.
 */
export function TwoStepDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const auth = useAuth()
  const qc = useQueryClient()
  const status = useQuery({ queryKey: ['totp'], queryFn: authApi.totp })
  const [stage, setStage] = useState<Stage>({ step: 'status' })
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'start' | 'enable' | 'codes' | 'off' | null>(null)

  const run = async (name: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setError(null)
    setBusy(name)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }
  const changed = (enabled: boolean) => {
    auth.totpChanged(enabled)
    void qc.invalidateQueries({ queryKey: ['totp'] })
    setPassword('')
    setCode('')
  }

  const start = () =>
    run('start', async () => {
      const { secret } = await authApi.totpSetup(password)
      setStage({ step: 'scan', secret })
    })
  const enable = () =>
    run('enable', async () => {
      const { recoveryCodes } = await authApi.totpEnable(code)
      changed(true)
      setStage({ step: 'codes', codes: recoveryCodes })
    })
  const newCodes = () =>
    run('codes', async () => {
      const { recoveryCodes } = await authApi.newRecoveryCodes(password)
      changed(true)
      setStage({ step: 'codes', codes: recoveryCodes })
    })
  const switchOff = () =>
    run('off', async () => {
      await authApi.totpDisable(password)
      changed(false)
      toast.success(t('settings:account.twoStep.switchedOff'))
      onClose()
    })

  const enabled = status.data?.enabled ?? false
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (stage.step === 'scan') void enable()
    else if (!enabled) void start()
  }
  const alert = error && (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
      {error}
    </p>
  )
  const passwordField = (
    <>
      {/* Lets a password manager offer the right entry. */}
      <input type="text" name="username" autoComplete="username" value="paperwork" readOnly hidden />
      <Field label={t('settings:account.current')}>
        <Input type="password" autoComplete="current-password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
    </>
  )

  return (
    <Dialog
      open
      onClose={onClose}
      title={t(stage.step === 'codes' ? 'settings:account.twoStep.codesTitle' : 'settings:account.twoStep.menu')}
      className="max-w-md"
      footer={
        stage.step === 'codes' ? (
          <Button variant="primary" onClick={onClose}>
            {t('settings:account.twoStep.codesDone')}
          </Button>
        ) : stage.step === 'scan' ? (
          <>
            <Button variant="quiet" onClick={onClose}>
              {t('common:cancel')}
            </Button>
            <Button type="submit" form="two-step-form" variant="primary" busy={busy === 'enable'}>
              {t('settings:account.twoStep.switchOn')}
            </Button>
          </>
        ) : enabled ? (
          <>
            <Button variant="danger" busy={busy === 'off'} disabled={!password || busy !== null} onClick={() => void switchOff()}>
              {t('settings:account.twoStep.switchOff')}
            </Button>
            <Button busy={busy === 'codes'} disabled={!password || busy !== null} onClick={() => void newCodes()}>
              {t('settings:account.twoStep.newCodes')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="quiet" onClick={onClose}>
              {t('common:cancel')}
            </Button>
            <Button type="submit" form="two-step-form" variant="primary" busy={busy === 'start'} disabled={!status.data}>
              {t('settings:account.twoStep.start')}
            </Button>
          </>
        )
      }
    >
      {stage.step === 'codes' ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-ink-soft">{t('settings:account.twoStep.codesIntro')}</p>
          <RecoveryCodes codes={stage.codes} />
        </div>
      ) : status.isPending ? (
        <Loading label={t('common:loading')} />
      ) : status.isError ? (
        <ErrorNote error={status.error} onRetry={() => void status.refetch()} />
      ) : (
        <form id="two-step-form" onSubmit={submit} className="flex flex-col gap-4">
          {stage.step === 'scan' ? (
            <>
              <p className="text-sm leading-relaxed text-ink-soft">{t('settings:account.twoStep.scan')}</p>
              <div className="flex justify-center">
                <QrCode text={otpauthUri(stage.secret)} />
              </div>
              {/* Not a Field: that is a <label>, and a click on its text would press the copy button. */}
              <div>
                <p className="mb-1.5 text-sm font-medium text-ink-soft">{t('settings:account.twoStep.key')}</p>
                <CopyField value={stage.secret.replace(/(.{4})(?=.)/g, '$1 ')} />
              </div>
              <Field label={t('settings:account.twoStep.code')} hint={t('settings:account.twoStep.codeHint')}>
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  maxLength={12}
                  className="font-mono tracking-wider"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </Field>
            </>
          ) : enabled ? (
            <>
              <p className="leading-relaxed">
                {t('settings:account.twoStep.on', { date: formatDate(status.data.enabledAt ?? '') })}{' '}
                {t('settings:account.twoStep.codesLeft', { n: status.data.recoveryCodes })}
              </p>
              <p className="text-sm leading-relaxed text-ink-soft">{t('settings:account.twoStep.onHint')}</p>
              {passwordField}
            </>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-ink-soft">{t('settings:account.twoStep.offIntro')}</p>
              {passwordField}
            </>
          )}
          {alert}
        </form>
      )}
    </Dialog>
  )
}
