import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  children?: ReactNode
}

export function EmptyState({ icon: Icon, title, children }: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">
      <span className="mb-5 flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Icon aria-hidden className="size-7" strokeWidth={1.5} />
      </span>
      <h2 className="font-serif text-xl font-semibold">{title}</h2>
      {children && <div className="mt-3 space-y-4 leading-relaxed text-ink-soft">{children}</div>}
    </div>
  )
}
