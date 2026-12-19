import { useTranslation } from 'react-i18next'
import type { DocumentDetail } from '@/api/types'
import { formatDateTime, formatUsd } from '@/lib/format'

/** How this was read: model, mode and cost. Quiet, at the very bottom, for the curious. */
export function ReadInfo({ doc }: { doc: DocumentDetail }) {
  const { t } = useTranslation()
  const parts = [
    doc.readModel && t('document:readInfo.model', { model: doc.readModel }),
    doc.readMode && t(`document:readInfo.mode.${doc.readMode}`),
    doc.readAt && formatDateTime(doc.readAt),
    doc.costUsd !== null && t('document:readInfo.cost', { cost: formatUsd(doc.costUsd, doc.costUsd < 0.1 ? 4 : 2) }),
    t('document:readInfo.added', { date: formatDateTime(doc.createdAt) }),
  ].filter(Boolean)
  return <p className="tabular text-xs leading-relaxed text-ink-faint">{parts.join(' · ')}</p>
}
