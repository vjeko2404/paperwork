import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { documentUrls } from '@/api/endpoints'
import type { DocumentSummary } from '@/api/types'
import { cn } from '@/lib/cn'
import { TurnButtons, useTurning } from './turning'

interface PageImagesProps {
  doc: DocumentSummary
  /** Bumps when the document is read again, so cached images are not reused if pages changed. */
  version: string
  onSelect: (page: number) => void
}

/** The scan itself: every page stacked, loaded as it scrolls into view, each with its own turn buttons. */
export function PageImages({ doc, version, onSelect }: PageImagesProps) {
  const { t } = useTranslation()
  const list = useRef<HTMLOListElement>(null)
  const { page, turn, disabled, turning } = useTurning(doc, list)
  const total = doc.pageCount
  const pages = Array.from({ length: total }, (_, i) => i + 1)
  return (
    <ol ref={list} className="mx-auto flex max-w-3xl flex-col gap-5">
      {pages.map((n) => (
        <li key={`${version}:${n}`} id={`scan-page-${n}`} data-page={n} className="scroll-mt-36 lg:scroll-mt-4">
          <div className="mb-1 flex items-center">
            <p className={cn('tabular mr-auto text-xs', n === page && total > 1 ? 'font-semibold text-ink-soft' : 'text-ink-faint')}>
              {t('document:pages.pageOf', { n, total })}
            </p>
            <TurnButtons n={n} disabled={disabled} onTurn={turn} keys={n === page} className="size-11 hover:bg-surface lg:size-8" />
          </div>
          <button
            type="button"
            onClick={() => onSelect(n)}
            title={t('document:pages.showText')}
            aria-busy={turning === n}
            className={cn(
              'block w-full overflow-hidden rounded-md border border-line bg-surface shadow-sheet transition-opacity',
              turning === n && 'opacity-60',
            )}
          >
            <img
              src={documentUrls.pageImage(doc.id, n, doc.pageTurns[n] ?? 0)}
              alt={t('document:pages.imageAlt', { n, total })}
              loading={n === 1 ? 'eager' : 'lazy'}
              decoding="async"
              width={1800}
              height={2576}
              className="h-auto w-full"
            />
          </button>
        </li>
      ))}
    </ol>
  )
}
