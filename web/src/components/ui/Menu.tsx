import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface MenuItem {
  label: string
  icon?: LucideIcon
  onSelect: () => void
  /** For one choice out of several: true marks the current one. Leave out for plain actions. */
  checked?: boolean
}

interface MenuProps {
  /** Names the button for screen readers and as its tooltip. */
  label: string
  /** What the button shows. */
  children: ReactNode
  items: MenuItem[]
  className?: string
}

const ITEM = '[role^="menuitem"]'

/** A button that opens a short list of choices or actions below it, aligned to its right edge. */
export function Menu({ label, children, items, className }: MenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const el = root.current
    const first = el?.querySelector<HTMLElement>('[aria-checked="true"]') ?? el?.querySelector<HTMLElement>(ITEM)
    first?.focus()

    const onPointerDown = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  // Arrow keys walk the list; Tab leaves it and closes it.
  const onListKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') return setOpen(false)
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(ITEM))
    const at = all.indexOf(document.activeElement as HTMLElement)
    all[(at + step + all.length) % all.length]?.focus()
  }

  return (
    <div ref={root} className={cn('relative', className)}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors',
          open ? 'bg-sunken text-ink' : 'text-ink-soft hover:bg-sunken hover:text-ink',
        )}
      >
        {children}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          onKeyDown={onListKeyDown}
          className="absolute right-0 top-full z-30 mt-1.5 min-w-48 rounded-xl border border-line bg-surface p-1 shadow-sheet"
        >
          {items.map(({ label: text, icon: Icon, onSelect, checked }) => (
            <button
              key={text}
              type="button"
              role={checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={checked}
              onClick={() => {
                setOpen(false)
                onSelect()
              }}
              className="flex min-h-10 w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-left text-[0.95rem] hover:bg-sunken focus-visible:bg-sunken lg:text-sm"
            >
              {Icon && <Icon aria-hidden className="size-4 text-ink-soft" />}
              <span className="flex-1">{text}</span>
              {checked !== undefined && <Check aria-hidden className={cn('size-4 text-accent', !checked && 'invisible')} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
