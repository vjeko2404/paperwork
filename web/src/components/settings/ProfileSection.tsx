import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Field, Textarea } from '@/components/ui/Input'
import { usePatchSettings, useSettings } from '@/hooks/useSettings'
import { errorMessage } from '@/lib/errors'
import { Section } from './Section'

function ProfileForm({ saved }: { saved: string }) {
  const { t } = useTranslation()
  const patch = usePatchSettings()
  const [draft, setDraft] = useState(saved)
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        patch.mutate(
          { profile: draft.trim() },
          { onSuccess: () => toast.success(t('settings:saved')), onError: (err) => toast.error(errorMessage(err)) },
        )
      }}
    >
      <Field label={t('settings:profile.label')} hint={t('settings:profile.hint')}>
        <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('settings:profile.placeholder')} className="min-h-36" />
      </Field>
      <div>
        <Button type="submit" variant="primary" busy={patch.isPending} disabled={draft.trim() === saved.trim()}>
          {t('common:save')}
        </Button>
      </div>
    </form>
  )
}

/** A few sentences about the household, handed to the model with every document. */
export function ProfileSection() {
  const { t } = useTranslation()
  const { data: settings } = useSettings()
  return (
    <Section id="profile" title={t('settings:profile.title')} description={t('settings:profile.description')}>
      {settings && <ProfileForm key={settings.profile} saved={settings.profile} />}
    </Section>
  )
}
