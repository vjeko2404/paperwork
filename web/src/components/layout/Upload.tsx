import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { FileDown } from 'lucide-react'
import { useIngest } from '@/hooks/useDocuments'
import { errorMessage } from '@/lib/errors'

interface UploadContextValue {
  /** Opens the system file picker (on a phone: camera, photo library or files). */
  pick: () => void
  uploading: boolean
}

const UploadContext = createContext<UploadContextValue | null>(null)

// Photos in any format a phone produces (JPEG, HEIC, PNG, WebP); the server converts them.
const ACCEPT = 'application/pdf,image/*'
const isSupported = (f: File) =>
  f.type === 'application/pdf' || f.type.startsWith('image/') || /\.(pdf|jpe?g|png|heic|heif|webp|tiff?)$/i.test(f.name)

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

/**
 * Owns adding documents: the hidden file input, the drop-anywhere overlay and the upload itself.
 * All chosen files go up in one request; the server makes each PDF a document and turns
 * images sent together into the pages of one document.
 */
export function UploadProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const ingest = useIngest()
  const [dragging, setDragging] = useState(false)
  const { mutateAsync } = ingest

  const upload = useCallback(
    async (files: File[]) => {
      const supported = files.filter(isSupported)
      if (supported.length === 0) {
        if (files.length > 0) toast.error(t('common:errors.unsupported_file'))
        return
      }
      try {
        const { documents } = await mutateAsync(supported)
        const duplicates = documents.filter((d) => d.duplicate).length
        const added = documents.length - duplicates
        if (added > 0) toast.success(t('common:upload.added', { count: added }))
        if (duplicates > 0) toast.info(t('common:upload.duplicates', { count: duplicates }))
        if (supported.length < files.length) {
          toast.warning(t('common:upload.skipped', { count: files.length - supported.length }))
        }
      } catch (e) {
        toast.error(errorMessage(e))
      }
    },
    [mutateAsync, t],
  )

  // Drop anywhere. The counter keeps the overlay steady while the pointer crosses child elements.
  useEffect(() => {
    let depth = 0
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth += 1
      setDragging(true)
    }
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      void upload(Array.from(e.dataTransfer?.files ?? []))
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [upload])

  const pick = useCallback(() => inputRef.current?.click(), [])

  return (
    <UploadContext.Provider value={{ pick, uploading: ingest.isPending }}>
      {children}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = '' // so the same file can be chosen again
          void upload(files)
        }}
      />
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-paper/85 p-6 backdrop-blur-sm">
          <div className="flex max-w-sm flex-col items-center rounded-3xl border-2 border-dashed border-accent bg-surface px-10 py-12 text-center shadow-sheet">
            <FileDown aria-hidden className="mb-4 size-10 text-accent" strokeWidth={1.5} />
            <p className="font-serif text-xl font-semibold">{t('common:upload.dropTitle')}</p>
            <p className="mt-2 text-ink-soft">{t('common:upload.dropHint')}</p>
          </div>
        </div>
      )}
    </UploadContext.Provider>
  )
}

export function useUpload() {
  const ctx = useContext(UploadContext)
  if (!ctx) throw new Error('useUpload must be used within UploadProvider')
  return ctx
}
