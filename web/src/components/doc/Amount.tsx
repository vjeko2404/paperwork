import { useTranslation } from 'react-i18next'
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import type { DocumentSummary } from '@/api/types'
import { cn } from '@/lib/cn'
import { formatAmount } from '@/lib/format'

/**
 * The amount on one line, for a row in a list: the arrow carries the direction (and says it to
 * a screen reader), the number stays in ink.
 */
export function AmountInline({ doc, className }: Pick<AmountProps, 'doc' | 'className'>) {
  const { t } = useTranslation()
  if (doc.amount === null) return null
  const dir = doc.amountDirection
  const Icon = dir === 'owe' ? ArrowUpRight : dir === 'receive' ? ArrowDownLeft : null
  return (
    <span className={cn('tabular inline-flex items-center gap-1 whitespace-nowrap font-semibold', className)}>
      {Icon && (
        <Icon
          role="img"
          aria-label={t(`common:direction.${dir}`)}
          className={cn('size-3.5', dir === 'owe' ? 'text-owe' : 'text-receive')}
          strokeWidth={2.5}
        />
      )}
      {formatAmount(doc.amount, doc.currency)}
    </span>
  )
}

interface AmountProps {
  doc: Pick<DocumentSummary, 'amount' | 'currency' | 'amountDirection'>
  /** Right-align the two lines (for a column at the end of a row). */
  align?: 'start' | 'end'
  className?: string
}

/**
 * The amount with its direction. Paying and receiving differ in words and arrow, not just colour:
 * "To pay ↗ 120,00 €" against "You receive ↙ 120,00 €". An amount that is neither stays plain.
 */
export function Amount({ doc, align = 'start', className }: AmountProps) {
  const { t } = useTranslation()
  if (doc.amount === null) return null
  const dir = doc.amountDirection
  const Icon = dir === 'owe' ? ArrowUpRight : dir === 'receive' ? ArrowDownLeft : null
  return (
    <span className={cn('flex flex-col', align === 'end' ? 'items-end text-right' : 'items-start', className)}>
      {Icon && (
        <span
          className={cn(
            'inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide',
            dir === 'owe' ? 'text-owe' : 'text-receive',
          )}
        >
          <Icon aria-hidden className="size-3.5" strokeWidth={2.25} />
          {t(`common:direction.${dir}`)}
        </span>
      )}
      <span className="tabular whitespace-nowrap text-base font-semibold">{formatAmount(doc.amount, doc.currency)}</span>
    </span>
  )
}
