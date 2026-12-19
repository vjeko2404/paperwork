import { useTranslation } from 'react-i18next'
import { documentUrls } from '@/api/endpoints'

interface PageImagesProps {
  id: number
  pageCount: number
  /** Bumps when the document is read again, so cached images are not reused if pages changed. */
  version: string
  onSelect: (page: number) => void
}

/** The scan itself: every page stacked, loaded as it scrolls into view. */
export function PageImages({ id, pageCount, version, onSelect }: PageImagesProps) {
  const { t } = useTranslation()
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1)
  return (
    <ol className="mx-auto flex max-w-3xl flex-col gap-5">
      {pages.map((n) => (
        <li key={`${version}:${n}`} id={`scan-page-${n}`} className="scroll-mt-36 lg:scroll-mt-4">
          <button
            type="button"
            onClick={() => onSelect(n)}
            title={t('document:pages.showText')}
            className="block w-full overflow-hidden rounded-md border border-line bg-surface shadow-sheet"
          >
            <img
              src={documentUrls.pageImage(id, n)}
              alt={t('document:pages.imageAlt', { n, total: pageCount })}
              loading={n === 1 ? 'eager' : 'lazy'}
              decoding="async"
              width={1800}
              height={2576}
              className="h-auto w-full"
            />
          </button>
          <p className="tabular mt-1.5 text-center text-xs text-ink-faint">
            {t('document:pages.pageOf', { n, total: pageCount })}
          </p>
        </li>
      ))}
    </ol>
  )
}
