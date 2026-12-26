import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize2, Minimize2, Minus, Plus } from 'lucide-react'
import { documentUrls } from '@/api/endpoints'
import type { DocumentSummary } from '@/api/types'
import { cn } from '@/lib/cn'
import { TurnButtons, useTurning } from './turning'

// The first step fits the page to the width it is given.
const ZOOMS = [1, 1.25, 1.5, 2, 3]

function ToolButton({ label, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-sunken hover:text-ink',
        'disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

interface ScanPageProps {
  id: number
  n: number
  total: number
  /** Degrees clockwise. */
  turn: number
  /** Fetch the full page. Until then the thumbnail stands in. */
  load: boolean
}

/**
 * One page. The thumbnail (a few kilobytes, usually cached) gives the sheet its shape at once;
 * the full image, 2576 px on its long edge, is laid over it when it has arrived.
 */
function ScanPage({ id, n, total, turn, load }: ScanPageProps) {
  const { t } = useTranslation()
  const [sharp, setSharp] = useState(false)
  const [noThumb, setNoThumb] = useState(false)
  const lazy = n === 1 ? 'eager' : 'lazy'
  return (
    <div className="relative overflow-hidden rounded-md border border-line bg-surface shadow-sheet">
      {!noThumb && (
        <img
          src={documentUrls.pageThumb(id, n, turn)}
          alt=""
          draggable={false}
          loading={lazy}
          width={400}
          height={566}
          onError={() => setNoThumb(true)}
          className="h-auto w-full"
        />
      )}
      {(load || noThumb) && (
        <img
          src={documentUrls.pageImage(id, n, turn)}
          alt={t('document:pages.imageAlt', { n, total })}
          draggable={false}
          loading={lazy}
          decoding="async"
          width={1800}
          height={2576}
          onLoad={() => setSharp(true)}
          className={cn('transition-opacity', noThumb ? 'h-auto w-full' : 'absolute inset-0 size-full', sharp ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  )
}

interface ScanViewProps {
  doc: DocumentSummary
  /** Changes when the document is read again, so pages are fetched anew if they changed. */
  version: string
  /** False while the selection is still moving through the list: full pages wait until it rests. */
  settled: boolean
}

/**
 * The scan of a document, for looking at rather than working in: every page stacked, with a
 * small toolbar to turn the page in view, to enlarge the scan and to give it the whole window. Enlarged, the page is dragged
 * about with the mouse. The zoom is kept from one document to the next.
 */
export function ScanView({ doc, version, settled }: ScanViewProps) {
  const { id, pageCount } = doc
  const { t } = useTranslation()
  const [step, setStep] = useState(0)
  const [full, setFull] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const across = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const { page, turn, disabled, turning } = useTurning(doc, list)
  const drag = useRef<{ x: number; y: number; left: number; top: number; down: Element | null } | null>(null)
  const zoom = ZOOMS[step]
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1)

  // Whatever scrolls the pages up and down: this view itself when it fills the window, the pane otherwise.
  const upDown = () => (full ? root.current : (root.current?.closest('[data-scroll]') ?? null))

  // Enlarging keeps the middle of the page in the middle.
  useLayoutEffect(() => {
    const el = across.current
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [step, full])

  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false)
    }
    const before = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    root.current?.querySelector<HTMLElement>('[data-full-toggle]')?.focus()
    return () => {
      document.documentElement.style.overflow = before
      window.removeEventListener('keydown', onKey)
    }
  }, [full])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (zoom === 1 || e.button !== 0 || e.pointerType !== 'mouse') return
    if (e.target instanceof Element && e.target.closest('button')) return // capturing the pointer would swallow the click
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const scroller = upDown()
    drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: scroller?.scrollTop ?? 0, down: scroller }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    e.currentTarget.scrollLeft = d.left - (e.clientX - d.x)
    if (d.down) d.down.scrollTop = d.top - (e.clientY - d.y)
  }
  const endDrag = () => {
    drag.current = null
  }

  return (
    <div
      ref={root}
      data-scan-full={full || undefined}
      role={full ? 'dialog' : undefined}
      aria-modal={full || undefined}
      aria-label={full ? t('document:tabs.scan') : undefined}
      className={cn('bg-sunken', full ? 'fixed inset-0 z-40 overflow-y-auto overscroll-contain' : 'rounded-xl')}
    >
      <div
        role="toolbar"
        aria-label={t('archive:scan.toolbar')}
        className="sticky top-2 z-10 ml-auto mr-2 mt-2 flex w-fit items-center gap-0.5 rounded-xl border border-line bg-surface/95 p-1 shadow-sheet backdrop-blur"
      >
        {pageCount > 1 && (
          <span title={t('document:pages.pageOf', { n: page, total: pageCount })} className="tabular px-2 text-xs font-semibold text-ink-soft">
            {page} / {pageCount}
          </span>
        )}
        <TurnButtons n={page} disabled={disabled} onTurn={turn} keys />
        <span aria-hidden className="mx-1 h-4 w-px bg-line-strong" />
        <ToolButton label={t('archive:scan.zoomOut')} disabled={step === 0} onClick={() => setStep(step - 1)}>
          <Minus aria-hidden className="size-4" />
        </ToolButton>
        <button
          type="button"
          title={t('archive:scan.fit')}
          aria-label={t('archive:scan.fit')}
          onClick={() => setStep(0)}
          className="tabular h-8 w-14 rounded-lg text-center text-xs font-semibold hover:bg-sunken"
        >
          {Math.round(zoom * 100)} %
        </button>
        <ToolButton label={t('archive:scan.zoomIn')} disabled={step === ZOOMS.length - 1} onClick={() => setStep(step + 1)}>
          <Plus aria-hidden className="size-4" />
        </ToolButton>
        <span aria-hidden className="mx-1 h-4 w-px bg-line-strong" />
        <ToolButton
          data-full-toggle
          label={t(full ? 'archive:scan.leaveFull' : 'archive:scan.full')}
          aria-pressed={full}
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize2 aria-hidden className="size-4" /> : <Maximize2 aria-hidden className="size-4" />}
        </ToolButton>
      </div>

      <div
        ref={across}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={cn('overflow-x-auto px-4 pb-5 pt-2 lg:px-5', zoom > 1 && 'cursor-grab select-none active:cursor-grabbing')}
      >
        <ol ref={list} className="mx-auto flex flex-col gap-4" style={{ width: `${zoom * 100}%`, maxWidth: `${(full ? 64 : 48) * zoom}rem` }}>
          {pages.map((n) => (
            <li key={`${id}:${version}:${n}`} id={`pane-page-${n}`} data-page={n} className="scroll-mt-14">
              <div aria-busy={turning === n} className={cn('transition-opacity', turning === n && 'opacity-60')}>
                <ScanPage key={doc.pageTurns[n] ?? 0} id={id} n={n} total={pageCount} turn={doc.pageTurns[n] ?? 0} load={settled} />
              </div>
              {pageCount > 1 && (
                <div className="mt-1 flex items-center justify-center gap-1">
                  <p className={cn('tabular text-xs text-ink-soft', n === page && 'font-semibold')}>{t('document:pages.pageOf', { n, total: pageCount })}</p>
                  <TurnButtons n={n} disabled={disabled} onTurn={turn} keys={n === page} className="hover:bg-surface" />
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
