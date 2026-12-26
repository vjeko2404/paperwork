import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { RotateCcwSquare, RotateCwSquare } from 'lucide-react'
import { toast } from 'sonner'
import type { DocumentSummary, TurnDirection } from '@/api/types'
import { isBusy, useTurnPage } from '@/hooks/useDocuments'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'

const KEYS: Record<string, TurnDirection | undefined> = { l: 'left', r: 'right' }

/** Whatever scrolls the list up and down: the nearest box that has something to scroll, else the window. */
function scrollerOf(el: HTMLElement): Element {
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY)) return box
  }
  return document.scrollingElement ?? document.documentElement
}

/**
 * The page being looked at. The line it has to lie on wanders from the top edge to the bottom
 * edge as the list is scrolled from start to end, so the first and the last page get their turn
 * even when several fit on the screen.
 */
function pageInView(list: HTMLElement): number {
  const scroller = scrollerOf(list)
  const range = scroller.scrollHeight - scroller.clientHeight
  const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top
  const line = top + (range > 0 ? scroller.scrollTop / range : 0) * scroller.clientHeight
  const pages = [...list.querySelectorAll<HTMLElement>('[data-page]')]
  const at = pages.find((page) => page.getBoundingClientRect().bottom > line) ?? pages.at(-1)
  return Number(at?.dataset.page ?? 1)
}

/** Whether any of a page can be seen, not counting what a bar on top of the list covers (its scroll margin). */
function onScreen(list: HTMLElement, page: Element): boolean {
  const scroller = scrollerOf(list)
  const view = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect()
  const { top, bottom } = page.getBoundingClientRect()
  return bottom > view.top + parseFloat(getComputedStyle(page).scrollMarginTop) && top < view.bottom
}

const isShown = (el: HTMLElement | null): el is HTMLElement => el !== null && el.getClientRects().length > 0

/**
 * Turning the pages of a list whose items carry `data-page`: which page is being looked at, the
 * keys L and R for that page, and the turn itself.
 */
export function useTurning(doc: Pick<DocumentSummary, 'id' | 'status' | 'pageCount'>, list: RefObject<HTMLElement | null>) {
  const { id, pageCount } = doc
  const [inView, setInView] = useState(1)
  const page = Math.min(inView, Math.max(pageCount, 1))
  const { mutate, isPending, variables } = useTurnPage((e) => toast.error(errorMessage(e)))
  // The server refuses too; a document that is being read keeps its pages as they are.
  const disabled = isBusy(doc)

  // A turned page changes its height, which can push another one into view. Until the reader moves
  // on, the page turned last stays the one the next key press means, and stays on the screen.
  const held = useRef<number | null>(null)

  const turn = useCallback(
    (n: number, direction: TurnDirection) => {
      held.current = n
      setInView(n)
      mutate({ id, n, direction })
    },
    [id, mutate],
  )

  useEffect(() => {
    const el = list.current
    if (!el) return
    held.current = null
    const heldPage = () => (held.current === null ? null : el.querySelector(`[data-page="${held.current}"]`))
    let frame = 0
    const look = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!isShown(el)) return
        const page = heldPage()
        if (page && onScreen(el, page)) return
        held.current = null
        setInView(pageInView(el))
      })
    }
    const release = (e: Event) => {
      if (e instanceof KeyboardEvent && KEYS[e.key.toLowerCase()]) return
      if (e.target instanceof Element && e.target.closest('[data-turn]')) return
      held.current = null
    }
    const size = new ResizeObserver(() => {
      const page = heldPage()
      // On its side a page is shorter: turned from near its lower end, it would be gone from the screen.
      if (page && isShown(el) && !onScreen(el, page)) page.scrollIntoView({ block: 'start' })
      look()
    })
    size.observe(el)
    // Scrolling does not bubble, but it can be caught on the way down, whichever box it happens in.
    document.addEventListener('scroll', look, { capture: true, passive: true })
    const moves = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const
    for (const name of moves) window.addEventListener(name, release, { capture: true, passive: true })
    look()
    return () => {
      cancelAnimationFrame(frame)
      size.disconnect()
      document.removeEventListener('scroll', look, { capture: true })
      for (const name of moves) window.removeEventListener(name, release, { capture: true })
    }
  }, [id, pageCount, list])

  useEffect(() => {
    if (disabled || pageCount === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const direction = KEYS[e.key.toLowerCase()]
      if (!direction || !isShown(list.current) || document.querySelector('dialog[open], [role="menu"]')) return
      const at = e.target instanceof HTMLElement ? e.target : document.body
      if (at.closest('input, textarea, select, [contenteditable="true"]')) return
      e.preventDefault()
      // With the focus on something in a page, that page is meant.
      const focused = at.closest<HTMLElement>('[data-page]')
      turn(focused ? Number(focused.dataset.page) : page, direction)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [disabled, pageCount, page, turn, list])

  return { page, turn, disabled, turning: isPending && variables.id === id ? variables.n : null }
}

interface TurnButtonsProps {
  n: number
  disabled: boolean
  onTurn: (n: number, direction: TurnDirection) => void
  /** The keys L and R turn this page right now. */
  keys: boolean
  className?: string
}

/** A quarter turn to the left or to the right, for one page. */
export function TurnButtons({ n, disabled, onTurn, keys, className }: TurnButtonsProps) {
  const { t } = useTranslation()
  const button = (direction: TurnDirection, key: string, Icon: typeof RotateCwSquare) => {
    const label = t(direction === 'left' ? 'document:turn.left' : 'document:turn.right', { n })
    return (
      <button
        type="button"
        data-turn
        disabled={disabled}
        onClick={() => onTurn(n, direction)}
        aria-label={label}
        aria-keyshortcuts={keys ? key : undefined}
        title={keys ? `${label} (${key})` : label}
        className={cn(
          'inline-flex size-8 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-sunken hover:text-ink',
          'disabled:pointer-events-none disabled:opacity-40',
          className,
        )}
      >
        <Icon aria-hidden className="size-4" />
      </button>
    )
  }
  return (
    <>
      {button('left', 'L', RotateCcwSquare)}
      {button('right', 'R', RotateCwSquare)}
    </>
  )
}
