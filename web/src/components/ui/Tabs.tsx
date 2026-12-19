import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

interface TabsProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string; icon?: LucideIcon }[]
  label: string
  className?: string
}

/** Underlined tabs for the parts of one screen. They scroll sideways when a phone is too narrow. */
export function Tabs<T extends string>({ value, onChange, options, label, className }: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--line)] [scrollbar-width:none]', className)}
    >
      {options.map(({ value: option, label: text, icon: Icon }) => {
        const active = option === value
        return (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={(e) => {
              e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              onChange(option)
            }}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-2.5 text-[0.95rem] font-medium transition-colors sm:px-3',
              active ? 'border-accent text-ink' : 'border-transparent text-ink-soft hover:text-ink',
            )}
          >
            {/* On a phone the names alone nearly fit side by side (the row scrolls for the rest); the icons would not. */}
            {Icon && <Icon aria-hidden className={cn('size-4.5 max-sm:hidden', active && 'text-accent')} strokeWidth={1.75} />}
            {text}
          </button>
        )
      })}
    </div>
  )
}
