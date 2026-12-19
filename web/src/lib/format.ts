import i18n from '@/locales/i18n'

const LOCALES: Record<string, string> = { en: 'en-GB', de: 'de-DE', hr: 'hr-HR' }

const locale = () => LOCALES[i18n.language] ?? 'en-GB'

/** `2024-03-15` (or a full ISO timestamp) → `15.03.2024`, in every language. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  return `${m[3]}.${m[2]}.${m[1]}`
}

/** Local date and time of a UTC timestamp: `15.03.2024, 09:41`. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** An amount in the document's own currency, formatted for the UI language. */
export function formatAmount(amount: number, currency: string | null | undefined): string {
  const code = (currency ?? '').trim().toUpperCase()
  if (/^[A-Z]{3}$/.test(code)) {
    try {
      return new Intl.NumberFormat(locale(), { style: 'currency', currency: code }).format(amount)
    } catch {
      // not a currency Intl knows; fall through
    }
  }
  const plain = new Intl.NumberFormat(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
  return code ? `${plain} ${code}` : plain
}

/** Model prices are USD per million tokens. */
export function formatUsd(value: number, digits = 2): string {
  return new Intl.NumberFormat(locale(), {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: Math.max(digits, 4),
  }).format(value)
}

/** True when the ISO date is before today (local time). */
export function isPast(iso: string | null | undefined): boolean {
  if (!iso) return false
  const today = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
  return iso.slice(0, 10) < todayIso
}
