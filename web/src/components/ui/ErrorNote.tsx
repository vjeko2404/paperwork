import { useTranslation } from 'react-i18next'
import { errorMessage } from '@/lib/errors'
import { Button } from './Button'

/** Something could not be loaded: say what, offer to try again. */
export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-danger-soft px-4 py-3">
      <p className="text-sm">
        <span className="font-medium">{t('common:loadFailed')}</span> <span className="text-ink-soft">{errorMessage(error)}</span>
      </p>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          {t('common:tryAgain')}
        </Button>
      )}
    </div>
  )
}
