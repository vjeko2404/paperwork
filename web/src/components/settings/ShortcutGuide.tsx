import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '@/components/ui/Segmented'
import { CopyField } from './CopyField'

type Variant = 'scan' | 'share'

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold">{n}</span>
      <div className="min-w-0 flex-1 space-y-2 pt-0.5 leading-relaxed">{children}</div>
    </li>
  )
}

/** One "Key … / Text …" line, as the Shortcuts app lays out headers and form fields. */
function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex gap-2">
      <span className="w-24 shrink-0 text-sm text-ink-soft">{label}</span>
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  )
}

/** Setting, value pairs for the "Get Contents of URL" action. */
function RequestSettings({ fileValue }: { fileValue: string }) {
  const { t } = useTranslation()
  const rows: [string, ReactNode][] = [
    [t('settings:shortcut.request.url'), <CopyField value={`${window.location.origin}/api/ingest`} />],
    [t('settings:shortcut.request.method'), <code className="font-mono text-sm">POST</code>],
    [
      t('settings:shortcut.request.headers'),
      <>
        <Pair label={t('settings:shortcut.request.keyLabel')}>
          <code className="font-mono text-sm">Authorization</code>
        </Pair>
        <Pair label={t('settings:shortcut.request.textLabel')}>
          <code className="font-mono text-sm">Bearer {t('settings:shortcut.request.tokenPlaceholder')}</code>
        </Pair>
        <span className="mt-1 block text-sm text-ink-faint">{t('settings:shortcut.request.headersHint')}</span>
      </>,
    ],
    [t('settings:shortcut.request.body'), t('settings:shortcut.request.bodyValue')],
    [
      // Its own row: leaving this field out is the easiest way to end up with an upload that sends nothing.
      t('settings:shortcut.request.fieldLabel'),
      <>
        <Pair label={t('settings:shortcut.request.keyLabel')}>
          <code className="font-mono text-sm">file</code>
        </Pair>
        <Pair label={t('settings:shortcut.request.valueLabel')}>{fileValue}</Pair>
        <span className="mt-1 block text-sm text-ink-faint">{t('settings:shortcut.request.field')}</span>
      </>,
    ],
  ]
  return (
    <dl className="divide-y divide-line rounded-xl border border-line bg-surface text-[0.95rem]">
      {rows.map(([label, value]) => (
        <div key={label} className="px-3 py-2.5 sm:grid sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
          <dt className="text-sm font-medium text-ink-soft sm:pt-0.5">{label}</dt>
          <dd className="min-w-0">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Step by step: an iOS Shortcut that sends scans straight to the inbox. The built-in way goes through
 * the Share menu, because Apple's own scan actions do not hand the scan to the next action.
 */
export function ShortcutGuide() {
  const { t } = useTranslation()
  const [variant, setVariant] = useState<Variant>('scan')
  const scan = variant === 'scan'

  return (
    <div>
      <h3 className="font-medium">{t('settings:shortcut.title')}</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">{t('settings:shortcut.intro')}</p>
      <Segmented
        label={t('settings:shortcut.variantLabel')}
        value={variant}
        onChange={setVariant}
        className="mt-4 flex sm:inline-flex"
        options={[
          { value: 'scan', label: t('settings:shortcut.scan.tab') },
          { value: 'share', label: t('settings:shortcut.share.tab') },
        ]}
      />
      <p className="mt-3 text-sm leading-relaxed text-ink-soft">{t(scan ? 'settings:shortcut.scan.about' : 'settings:shortcut.share.about')}</p>

      <ol className="mt-4 flex flex-col gap-4">
        <Step n={1}>
          <p>{t('settings:shortcut.steps.token')}</p>
        </Step>
        <Step n={2}>
          <p>{t('settings:shortcut.steps.create')}</p>
        </Step>
        <Step n={3}>
          <p>{t(scan ? 'settings:shortcut.scan.input' : 'settings:shortcut.share.input')}</p>
        </Step>
        <Step n={4}>
          <p>{t('settings:shortcut.steps.request')}</p>
          <RequestSettings fileValue={t(scan ? 'settings:shortcut.scan.fileValue' : 'settings:shortcut.share.fileValue')} />
        </Step>
        <Step n={5}>
          <p>{t('settings:shortcut.steps.notify')}</p>
        </Step>
        <Step n={6}>
          <p>{t(scan ? 'settings:shortcut.scan.finish' : 'settings:shortcut.share.finish')}</p>
        </Step>
      </ol>
    </div>
  )
}
