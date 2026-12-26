import { useState } from 'react'
import { FileText } from 'lucide-react'
import { documentUrls } from '@/api/endpoints'
import { cn } from '@/lib/cn'

interface ThumbProps {
  id: number
  /** How the first page is turned: its entry in `pageTurns`. */
  turn: number | undefined
  /** Changing this (e.g. the status) makes a failed thumbnail try again. */
  version?: string
  className?: string
}

/** The first page, small. Falls back to a plain sheet while there is no image yet. */
export function Thumb({ id, turn = 0, version, className }: ThumbProps) {
  const [failedFor, setFailedFor] = useState<string | null>(null)
  const key = `${id}:${version ?? ''}:${turn}`
  return (
    <span
      className={cn(
        'flex aspect-[5/7] items-center justify-center overflow-hidden rounded-md border border-line bg-sunken text-ink-faint',
        className,
      )}
    >
      {failedFor === key ? (
        <FileText aria-hidden className="size-1/2" strokeWidth={1.25} />
      ) : (
        <img
          key={key}
          src={documentUrls.pageThumb(id, 1, turn)}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedFor(key)}
          className="size-full object-cover object-top"
        />
      )}
    </span>
  )
}
