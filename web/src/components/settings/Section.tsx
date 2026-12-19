import type { ReactNode } from 'react'

interface SectionProps {
  id: string
  title: string
  description?: ReactNode
  children: ReactNode
}

/** One settings topic: what it is on the left, the controls on the right (stacked on phones). */
export function Section({ id, title, description, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 border-t border-line py-8 md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:gap-10">
      <div className="mb-5 md:mb-0">
        <h2 id={`${id}-title`} className="font-serif text-xl font-semibold">
          {title}
        </h2>
        {description && <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}
