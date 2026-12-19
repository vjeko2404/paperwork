import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { Wallet } from 'lucide-react'
import type { Spend, Status } from '@/api/types'
import { Section } from '@/components/settings/Section'
import { useBalance } from '@/hooks/useStatus'
import { formatDate, formatMoney, formatMonth, formatNumber } from '@/lib/format'
import { MonthChart } from './MonthChart'

const SUBHEAD = 'mb-3 text-sm font-semibold'

/**
 * What reading has cost: this month up front, the longer stretches beside it, then month by
 * month and model by model. Euros lead wherever a rate is known; the billed dollars stay visible.
 */
export function CostsSection({ usage }: { usage: Status['usage'] }) {
  const { t } = useTranslation()
  const { data: balance } = useBalance()
  const currency = usage.rate ? 'EUR' : 'USD'
  const amount = (s: Spend) => (currency === 'EUR' ? (s.eur ?? 0) : s.usd)
  const money = (s: Spend) => formatMoney(amount(s), currency)
  const perPage = (s: Spend) => (s.pages > 0 ? formatMoney(amount(s) / s.pages, currency) : null)
  /** The quiet line under a figure: the billed dollars (when euros lead) and how much was read. */
  const facts = (s: Spend) => [currency === 'EUR' && formatMoney(s.usd, 'USD'), t('status:pages', { count: s.pages })].filter(Boolean)

  const month = usage.thisMonth
  const monthPerPage = perPage(month)

  return (
    <Section id="costs" title={t('status:costs.title')} description={t('status:costs.description')}>
      <div className="flex flex-col gap-8">
        {usage.allTime.requests === 0 ? (
          <p className="text-ink-soft">{t('status:costs.empty')}</p>
        ) : (
          <>
            <div>
              <div>
                <p className="text-sm text-ink-soft">{t('status:costs.thisMonth')}</p>
                <p className="mt-1 text-5xl font-semibold tracking-tight">{money(month)}</p>
                <p className="tabular mt-2 text-sm text-ink-soft">
                  {[...facts(month), monthPerPage && t('status:costs.perPage', { cost: monthPerPage })].filter(Boolean).join(' · ')}
                </p>
              </div>
              <dl className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
                {(['lastMonth', 'thisYear', 'allTime'] as const).map((key) => (
                  <div key={key} className="rounded-xl border border-line bg-surface px-3 py-3 sm:px-4">
                    <dt className="text-xs text-ink-soft sm:text-sm">{t(`status:costs.${key}`)}</dt>
                    <dd className="mt-1">
                      <span className="block text-lg font-semibold tracking-tight sm:text-xl">{money(usage[key])}</span>
                      {facts(usage[key]).map((fact) => (
                        <span key={String(fact)} className="tabular block text-xs text-ink-faint">
                          {fact}
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div>
              <h3 className={SUBHEAD}>
                {t('status:costs.byMonth')}
                {/* The axis only has room for month names; this says which years they belong to. */}
                <span className="ml-2 font-normal text-ink-faint">
                  {formatMonth(usage.months[0].month, 'long')} – {formatMonth(usage.months[usage.months.length - 1].month, 'long')}
                </span>
              </h3>
              <MonthChart months={usage.months} currency={currency} />
            </div>

            <div>
              <h3 className={SUBHEAD}>{t('status:costs.byModel')}</h3>
              <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                <table className="tabular w-full text-sm">
                  <thead>
                    <tr className="border-b border-line bg-sunken/60 text-xs font-semibold uppercase tracking-wide text-ink-faint">
                      <th className="px-4 py-2 text-left font-semibold">{t('status:costs.model')}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t('status:costs.pages')}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t('status:costs.cost')}</th>
                      <th className="px-4 py-2 text-right font-semibold">{t('status:costs.costPerPage')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {usage.models.map((m) => (
                      <tr key={m.model}>
                        <td className="break-words px-4 py-2.5 font-medium">
                          {/* "provider/model" may wrap after the slash on a narrow screen. */}
                          {m.model
                            ? m.model.split('/').map((part, i) => (
                                <Fragment key={i}>
                                  {i > 0 && (
                                    <>
                                      /<wbr />
                                    </>
                                  )}
                                  {part}
                                </Fragment>
                              ))
                            : t('status:costs.unknownModel')}
                        </td>
                        <td className="px-3 py-2.5 text-right text-ink-soft">{formatNumber(m.pages)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">{money(m)}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right text-ink-soft">{perPage(m) ?? '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {balance && (
          <div className="flex items-start gap-3 rounded-xl bg-sunken px-4 py-3 text-sm leading-relaxed">
            <Wallet aria-hidden className="mt-0.5 size-5 shrink-0 text-ink-soft" strokeWidth={1.75} />
            <div>
              <p>
                <span className="text-ink-soft">{t('status:costs.balance')}</span>{' '}
                <span className="font-semibold">
                  {balance.remainingEur !== null ? formatMoney(balance.remainingEur, 'EUR', 2) : formatMoney(balance.remainingUsd, 'USD', 2)}
                </span>
                {balance.remainingEur !== null && <span className="text-ink-soft"> ({formatMoney(balance.remainingUsd, 'USD', 2)})</span>}
              </p>
              <p className="text-ink-soft">
                {t('status:costs.balanceUsed', {
                  used: formatMoney(balance.usedUsd, 'USD', 2),
                  purchased: formatMoney(balance.purchasedUsd, 'USD', 2),
                })}
                {'. '}
                {t('status:costs.balanceHint')}
              </p>
            </div>
          </div>
        )}

        <p className="tabular text-xs leading-relaxed text-ink-faint">
          {usage.rate
            ? t('status:costs.rate', { rate: formatMoney(usage.rate.usdPerEur, 'USD', 4), date: formatDate(usage.rate.date) })
            : t('status:costs.noRate')}
        </p>
      </div>
    </Section>
  )
}
