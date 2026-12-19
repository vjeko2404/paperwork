import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyField } from './CopyField'
import { Section } from './Section'
import { TokenManager } from './TokenManager'

/** What an assistant's "add MCP server" form asks for, and the two places the owner is likely to type it. */
function AssistantGuide() {
  const { t } = useTranslation()
  const rows: [string, ReactNode][] = [
    [
      t('settings:assistant.guide.address'),
      <>
        <CopyField value={`${window.location.origin}/mcp`} />
        <span className="mt-1.5 block text-sm text-ink-faint">{t('settings:assistant.guide.addressHint')}</span>
      </>,
    ],
    [t('settings:assistant.guide.type'), t('settings:assistant.guide.typeValue')],
    [t('settings:assistant.guide.auth'), t('settings:assistant.guide.authValue')],
  ]
  // Product names are the same in every language, so they are not translated.
  const clients: [string, string][] = [
    ['Open WebUI', t('settings:assistant.guide.openwebui')],
    ['Claude', t('settings:assistant.guide.claude')],
  ]
  return (
    <div>
      <h3 className="font-medium">{t('settings:assistant.guide.title')}</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">{t('settings:assistant.guide.intro')}</p>
      <dl className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface text-[0.95rem]">
        {rows.map(([label, value]) => (
          <div key={label} className="px-3 py-2.5 sm:grid sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
            <dt className="text-sm font-medium text-ink-soft sm:pt-0.5">{label}</dt>
            <dd className="min-w-0">{value}</dd>
          </div>
        ))}
      </dl>
      <dl className="mt-5 flex flex-col gap-4">
        {clients.map(([name, steps]) => (
          <div key={name}>
            <dt className="font-medium">{name}</dt>
            <dd className="mt-1 text-sm leading-relaxed text-ink-soft">{steps}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Read-only access for an AI assistant: its tokens, and how to point the assistant at this archive. */
export function AssistantSection() {
  const { t } = useTranslation()
  return (
    <Section id="assistant" title={t('settings:assistant.title')} description={t('settings:assistant.description')}>
      <div className="flex flex-col gap-8">
        <TokenManager
          scope="read"
          namePlaceholder={t('settings:assistant.namePlaceholder')}
          revokeBody={t('settings:assistant.revokeBody')}
          createdHeader={t('settings:assistant.createdHeader')}
        />
        <AssistantGuide />
      </div>
    </Section>
  )
}
