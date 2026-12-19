import type { InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'

// 16 px text on phones stops iOS zooming into a focused field.
const FIELD =
  'w-full rounded-lg border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-faint ' +
  'disabled:opacity-60 aria-[invalid=true]:border-danger lg:text-sm'

export function Input({ className, ref, ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={cn(FIELD, 'h-11 lg:h-10', className)} {...props} />
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(FIELD, 'min-h-24 py-2.5 leading-relaxed', className)} {...props} />
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={cn('relative block', className)}>
      <select className={cn(FIELD, 'h-11 appearance-none pr-9 lg:h-10')} {...props}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
    </span>
  )
}

interface FieldProps {
  label: string
  hint?: ReactNode
  error?: string | null
  className?: string
  children: ReactNode
}

/** A labelled form control. The control goes inside the label, so no ids are needed. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-sm font-medium text-ink-soft">{label}</span>
      {children}
      {hint && !error && <span className="mt-1.5 block text-sm leading-snug text-ink-faint">{hint}</span>}
      {error && (
        <span role="alert" className="mt-1.5 block text-sm text-danger">
          {error}
        </span>
      )}
    </label>
  )
}
