import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Spend } from '@/api/types'
import { cn } from '@/lib/cn'
import { formatMoney, formatMonth } from '@/lib/format'

type Month = Spend & { month: string }

/** A round axis: three or four steps of 1, 2 or 5 (times a power of ten) that reach past the tallest bar. */
function axis(highest: number) {
  if (highest <= 0) return { top: 1, ticks: [0, 1], digits: 0 }
  const raw = highest / 3
  const power = 10 ** Math.floor(Math.log10(raw))
  const n = raw / power
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * power
  const count = Math.ceil(highest / step - 1e-9)
  return {
    top: count * step,
    ticks: Array.from({ length: count + 1 }, (_, i) => i * step),
    digits: step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9)),
  }
}

/**
 * What reading cost in each of the last twelve months: one thin column per month on a single
 * axis. Pointing at a month (or tabbing to it) shows its figures; the same figures are in a
 * table for screen readers.
 */
export function MonthChart({ months, currency }: { months: Month[]; currency: 'EUR' | 'USD' }) {
  const { t } = useTranslation()
  const [active, setActive] = useState<number | null>(null)
  const value = (m: Month) => (currency === 'EUR' ? (m.eur ?? 0) : m.usd)
  const { top, ticks, digits } = axis(Math.max(...months.map(value)))
  const n = months.length
  const shown = active === null ? null : months[active]

  return (
    <figure aria-label={t('status:costs.chartLabel')} className="m-0">
      <div className="flex">
        <div aria-hidden className="tabular relative h-40 w-14 shrink-0 text-xs text-ink-faint">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-2 translate-y-1/2" style={{ bottom: `${(tick / top) * 100}%` }}>
              {formatMoney(tick, currency, digits)}
            </span>
          ))}
        </div>
        <div className="relative h-40 min-w-0 flex-1">
          {ticks.map((tick) => (
            <span
              key={tick}
              aria-hidden
              className={cn('absolute inset-x-0 border-t', tick === 0 ? 'border-line-strong' : 'border-line')}
              style={{ bottom: `${(tick / top) * 100}%` }}
            />
          ))}
          <div className="absolute inset-0 flex" onPointerLeave={() => setActive(null)}>
            {months.map((m, i) => (
              <button
                key={m.month}
                type="button"
                aria-label={`${formatMonth(m.month, 'long')}: ${formatMoney(value(m), currency)}, ${t('status:pages', { count: m.pages })}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className="flex h-full min-w-0 flex-1 cursor-default items-end justify-center px-0.5"
              >
                <span
                  className={cn(
                    'w-full max-w-6 rounded-t transition-colors',
                    active === i ? 'bg-accent-hover' : 'bg-accent',
                    value(m) > 0 && 'min-h-0.5',
                  )}
                  style={{ height: `${(value(m) / top) * 100}%` }}
                />
              </button>
            ))}
          </div>
          {shown && active !== null && (
            <div
              role="status"
              className="pointer-events-none absolute z-10 mb-2 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm shadow-sheet"
              style={{
                bottom: `${(value(shown) / top) * 100}%`,
                // Near either edge the note hangs inwards instead of leaving the chart.
                ...(active < 2
                  ? { left: `${(active / n) * 100}%` }
                  : active > n - 3
                    ? { right: `${((n - 1 - active) / n) * 100}%` }
                    : { left: `${((active + 0.5) / n) * 100}%`, transform: 'translateX(-50%)' }),
              }}
            >
              <p className="text-xs text-ink-soft">{formatMonth(shown.month, 'long')}</p>
              <p className="font-semibold">{formatMoney(value(shown), currency)}</p>
              <p className="tabular text-xs text-ink-soft">
                {currency === 'EUR' && `${formatMoney(shown.usd, 'USD')} · `}
                {t('status:pages', { count: shown.pages })}
              </p>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden className="flex pl-14 pt-1.5 text-xs text-ink-faint">
        {months.map((m) => (
          // A phone has room for every other name; the current month is always among them.
          <span key={m.month} className="min-w-0 flex-1 text-center max-sm:odd:invisible">
            {formatMonth(m.month, 'short')}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{t('status:costs.chartLabel')}</caption>
        <thead>
          <tr>
            <th>{t('status:costs.month')}</th>
            <th>{t('status:costs.cost')}</th>
            <th>{t('status:costs.pages')}</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month}>
              <td>{formatMonth(m.month, 'long')}</td>
              <td>{formatMoney(value(m), currency)}</td>
              <td>{m.pages}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
