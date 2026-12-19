import { useTranslation } from 'react-i18next'
import type { DocumentDetail } from '@/api/types'
import { formatDateTime, formatMoney } from '@/lib/format'

/** How this was read: model, mode and cost. Quiet, at the very bottom, for the curious. */
export function ReadInfo({ doc }: { doc: DocumentDetail }) {
  const { t } = useTranslation()
  const parts = [
    doc.readModel && t('document:readInfo.model', { model: doc.readModel }),
    doc.readMode && t(`document:readInfo.mode.${doc.readMode}`),
    doc.readAt && formatDateTime(doc.readAt),
    doc.costUsd !== null &&
      t('document:readInfo.cost', { cost: doc.costEur !== null ? formatMoney(doc.costEur, 'EUR') : formatMoney(doc.costUsd, 'USD') }),
    t('document:readInfo.added', { date: formatDateTime(doc.createdAt) }),
  ].filter(Boolean)
  return <p className="tabular text-xs leading-relaxed text-ink-faint">{parts.join(' · ')}</p>
}
