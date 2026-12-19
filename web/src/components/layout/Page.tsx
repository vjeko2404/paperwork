import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface PageProps {
  title: string
  /** A quiet line under the title, e.g. a count. */
  subtitle?: ReactNode
  /** Actions on the right of the title. */
  actions?: ReactNode
  className?: string
  children: ReactNode
}

/** The frame every list screen shares: a serif title, an optional action, then content. */
export function Page({ title, subtitle, actions, className, children }: PageProps) {
  return (
    <div className={cn('mx-auto w-full max-w-5xl px-4 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] md:px-8 md:pb-12 md:pt-10', className)}>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
          {subtitle && <p className="mt-1 text-ink-soft">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  )
}
