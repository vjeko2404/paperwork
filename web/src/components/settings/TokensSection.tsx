import { useTranslation } from 'react-i18next'
import { Section } from './Section'
import { ShortcutGuide } from './ShortcutGuide'
import { TokenManager } from './TokenManager'

/** Tokens for sending documents from outside the browser, and how to use one on an iPhone. */
export function TokensSection() {
  const { t } = useTranslation()
  return (
    <Section id="iphone" title={t('settings:tokens.title')} description={t('settings:tokens.description')}>
      <div className="flex flex-col gap-8">
        <TokenManager
          scope="ingest"
          namePlaceholder={t('settings:tokens.namePlaceholder')}
          revokeBody={t('settings:tokens.revokeBody')}
          createdHeader={t('settings:tokens.createdHeader')}
        />
        <ShortcutGuide />
      </div>
    </Section>
  )
}
