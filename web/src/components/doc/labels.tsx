import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Award,
  Banknote,
  CircleAlert,
  ClipboardList,
  File,
  FileText,
  GraduationCap,
  Handshake,
  Landmark,
  Mail,
  Percent,
  Receipt,
  ReceiptText,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
import type { DocumentSummary, Flag, Kind } from '@/api/types'
import { cn } from '@/lib/cn'

const KIND_ICONS: Record<Kind, LucideIcon> = {
  invoice: ReceiptText,
  receipt: Receipt,
  letter: Mail,
  contract: Handshake,
  statement: Landmark,
  payslip: Banknote,
  tax_notice: Percent,
  certificate: Award,
  school_report: GraduationCap,
  form: ClipboardList,
  insurance_policy: ShieldCheck,
  report: FileText,
  other: File,
}

const CHIP = 'inline-flex max-w-full items-center gap-1.5 rounded-md border border-line px-2 py-0.5 text-xs font-medium text-ink-soft'

/** What sort of paper this is: an icon and the word. */
export function KindLabel({ kind, className }: { kind: Kind | null; className?: string }) {
  const { t } = useTranslation()
  if (!kind) return null
  const Icon = KIND_ICONS[kind] ?? File
  return (
    <span className={cn(CHIP, className)}>
      <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
      <span className="truncate">{t(`common:kinds.${kind}`)}</span>
    </span>
  )
}

/** The category by name; its colour is only a secondary cue. */
export function CategoryLabel({ category, className }: { category: DocumentSummary['category']; className?: string }) {
  if (!category) return null
  return (
    <span className={cn(CHIP, className)}>
      <span
        aria-hidden
        className="size-2.5 shrink-0 rounded-full border border-line-strong"
        style={category.color ? { background: category.color, borderColor: category.color } : undefined}
      />
      <span className="truncate">{category.name}</span>
    </span>
  )
}

/** Quiet "check this" chips. The full explanation is the tooltip here and spelled out on the document. */
export function FlagChips({ flags, className }: { flags: Flag[]; className?: string }) {
  const { t } = useTranslation()
  if (flags.length === 0) return null
  return (
    <ul className={cn('flex flex-wrap gap-1.5', className)} aria-label={t('common:flags.heading')}>
      {flags.map((flag) => (
        <li
          key={flag.code}
          title={t(`common:flags.${flag.code}.help`)}
          className="inline-flex items-center gap-1.5 rounded-md bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn"
        >
          <CircleAlert aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
          {t(`common:flags.${flag.code}.label`)}
        </li>
      ))}
    </ul>
  )
}

/** A search snippet: plain text in which the server wrapped the match in <mark>…</mark>. */
export function Snippet({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/<mark>([\s\S]*?)<\/mark>/)
  return (
    <p className={cn('text-sm leading-snug text-ink-soft', className)}>
      {parts.map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>))}
    </p>
  )
}
