import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Check, Download, Sparkles, Trash2, Undo2 } from 'lucide-react'
import { documentUrls } from '@/api/endpoints'
import type { DocumentDetail } from '@/api/types'
import { Button, buttonClass } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { useDeleteDocument, useReprocess, useSetDocumentState } from '@/hooks/useDocuments'
import { useSettings } from '@/hooks/useSettings'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'

/** The one primary action: put it away, or take it back out. */
export function FileButton({ doc, className }: { doc: DocumentDetail; className?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const setState = useSetDocumentState()
  if (doc.status !== 'ready') return null

  const move = (state: 'inbox' | 'filed') =>
    setState.mutate(
      { ids: [doc.id], state },
      {
        onSuccess: () => {
          if (state === 'filed') {
            toast.success(t('common:doc.filedToast', { count: 1 }))
            void navigate('/') // back to the pile for the next one
          } else {
            toast.success(t('document:actions.movedBack'))
          }
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    )

  return doc.state === 'inbox' ? (
    <Button variant="primary" busy={setState.isPending} onClick={() => move('filed')} className={className}>
      {!setState.isPending && <Check aria-hidden className="size-4" />}
      {t('common:doc.file')}
    </Button>
  ) : (
    <Button busy={setState.isPending} onClick={() => move('inbox')} className={className}>
      {!setState.isPending && <Undo2 aria-hidden className="size-4" />}
      {t('document:actions.moveBack')}
    </Button>
  )
}

/** Everything else you can do with a document, each as a labelled button. */
export function DocActions({ doc, className }: { doc: DocumentDetail; className?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: settings } = useSettings()
  const reread = useReprocess('reread')
  const remove = useDeleteDocument()
  const [dialog, setDialog] = useState<'reread' | 'delete' | null>(null)
  const title = doc.title || doc.originalName

  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {doc.status === 'ready' && (
        <Button onClick={() => setDialog('reread')} title={t('document:actions.rereadHint')}>
          <Sparkles aria-hidden className="size-4" />
          {t('document:actions.reread')}
        </Button>
      )}
      <a href={documentUrls.file(doc.id, true)} download className={buttonClass('secondary')}>
        <Download aria-hidden className="size-4" />
        {t('document:actions.download')}
      </a>
      <Button variant="danger" onClick={() => setDialog('delete')}>
        <Trash2 aria-hidden className="size-4" />
        {t('document:actions.delete')}
      </Button>

      <ConfirmDialog
        open={dialog === 'reread'}
        onClose={() => setDialog(null)}
        title={t('document:reread.title')}
        confirmLabel={t('document:reread.confirm')}
        cancelLabel={t('common:cancel')}
        busy={reread.isPending}
        onConfirm={() =>
          reread.mutate(doc.id, {
            onSuccess: () => {
              setDialog(null)
              toast.success(t('document:reread.started'))
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      >
        <p>{t('document:reread.body')}</p>
        <p>{t('document:reread.cost')}</p>
        {settings?.rereadModel && (
          <p className="text-sm text-ink-faint">{t('document:reread.model', { model: settings.rereadModel })}</p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title={t('document:delete.title')}
        confirmLabel={t('document:delete.confirm')}
        cancelLabel={t('common:cancel')}
        danger
        busy={remove.isPending}
        onConfirm={() =>
          remove.mutate(doc.id, {
            onSuccess: () => {
              toast.success(t('document:delete.done'))
              void navigate(doc.state === 'filed' ? '/archive' : '/', { replace: true })
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      >
        <p>{t('document:delete.body', { title })}</p>
      </ConfirmDialog>
    </div>
  )
}
