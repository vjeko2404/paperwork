import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CircleAlert, CircleCheck } from 'lucide-react'
import type { SettingsPatch } from '@/api/types'
import { useModels, usePatchSettings, useSettings } from '@/hooks/useSettings'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/cn'
import { ModelPicker } from './ModelPicker'
import { Section } from './Section'

/** Which model reads new documents, which one re-reads, and whether the provider key is in place. */
export function ReadingSection() {
  const { t } = useTranslation()
  const { data: settings } = useSettings()
  const { data: models = [] } = useModels()
  const patch = usePatchSettings()

  const save = (change: SettingsPatch) =>
    patch.mutate(change, {
      onSuccess: () => toast.success(t('settings:saved')),
      onError: (e) => toast.error(errorMessage(e)),
    })

  return (
    <Section id="reading" title={t('settings:reading.title')} description={t('settings:reading.description')}>
      {settings && (
        <div className="flex flex-col gap-5">
          <div
            className={cn(
              'flex items-start gap-3 rounded-xl px-4 py-3 text-sm leading-relaxed',
              settings.apiKeyConfigured ? 'bg-sunken' : 'bg-warn-soft',
            )}
          >
            {settings.apiKeyConfigured ? (
              <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-receive" />
            ) : (
              <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warn" />
            )}
            <p>
              <span className="font-medium">
                {t(settings.apiKeyConfigured ? 'settings:reading.keyOk' : 'settings:reading.keyMissing')}
              </span>{' '}
              <span className="text-ink-soft">
                {t(settings.apiKeyConfigured ? 'settings:reading.keyOkHint' : 'settings:reading.keyMissingHint')}
              </span>
            </p>
          </div>

          <ModelPicker
            label={t('settings:reading.readingModel')}
            hint={t('settings:reading.readingModelHint')}
            value={settings.readingModel}
            models={models}
            onSave={(readingModel) => save({ readingModel })}
          />
          <ModelPicker
            label={t('settings:reading.rereadModel')}
            hint={t('settings:reading.rereadModelHint')}
            value={settings.rereadModel}
            models={models}
            onSave={(rereadModel) => save({ rereadModel })}
          />
        </div>
      )}
    </Section>
  )
}
