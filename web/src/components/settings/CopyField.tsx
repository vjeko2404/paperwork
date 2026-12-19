import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false // no clipboard access (e.g. plain http); the text stays selectable
  }
}

/** A value to carry elsewhere: shown in full, selectable, with a labelled copy button. */
export function CopyField({ value, className }: { value: string; className?: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  return (
    <span className={cn('flex items-stretch gap-2', className)}>
      <code className="flex min-h-10 min-w-0 flex-1 select-all items-center break-all rounded-lg border border-line bg-sunken px-3 py-2 font-mono text-[0.8rem] leading-snug">
        {value}
      </code>
      <Button
        size="sm"
        className="min-h-10"
        onClick={async () => {
          if (await copyText(value)) {
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }
        }}
      >
        {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
        {copied ? t('common:copied') : t('common:copy')}
      </Button>
    </span>
  )
}
