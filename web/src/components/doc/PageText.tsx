import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ScanLine } from 'lucide-react'
import type { DocumentDetail } from '@/api/types'

// Wide tables scroll sideways inside their own box instead of stretching the page.
const COMPONENTS: Components = {
  table: ({ node: _node, ...props }) => (
    <div className="table-scroll">
      <table {...props} />
    </div>
  ),
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer noopener" />,
  // Transcriptions never need remote images.
  img: () => null,
}

const PLUGINS = [remarkGfm]

const PageMarkdown = memo(function PageMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="doc-text">
      <Markdown remarkPlugins={PLUGINS} components={COMPONENTS}>
        {markdown}
      </Markdown>
    </div>
  )
})

interface PageTextProps {
  pages: DocumentDetail['pages']
  onSelect: (page: number) => void
}

/** What the model read, page by page. This is the text that search looks through. */
export function PageText({ pages, onSelect }: PageTextProps) {
  const { t } = useTranslation()
  if (pages.length === 0) return <p className="text-ink-soft">{t('document:text.empty')}</p>
  return (
    <div className="flex flex-col gap-8">
      {pages.map((page) => (
        <section key={page.n} id={`text-page-${page.n}`} className="scroll-mt-36 lg:scroll-mt-4">
          <button
            type="button"
            onClick={() => onSelect(page.n)}
            title={t('document:pages.showScan')}
            className="tabular mb-3 inline-flex min-h-9 items-center gap-2 rounded-lg border border-line px-3 text-xs font-semibold uppercase tracking-wide text-ink-soft hover:bg-sunken hover:text-ink"
          >
            <ScanLine aria-hidden className="size-3.5" />
            {t('document:pages.pageOf', { n: page.n, total: pages.length })}
          </button>
          {page.markdown.trim() ? (
            <PageMarkdown markdown={page.markdown} />
          ) : (
            <p className="text-sm text-ink-faint">{t('document:text.blankPage')}</p>
          )}
        </section>
      ))}
    </div>
  )
}
