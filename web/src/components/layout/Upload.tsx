import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileDown, Plus } from 'lucide-react'
import { ApiError } from '@/api/client'
import { documentsApi } from '@/api/endpoints'
import { Spinner } from '@/components/ui/Spinner'
import { cn } from '@/lib/cn'
import { invalidateDocuments } from '@/hooks/useDocuments'
import { errorMessage } from '@/lib/errors'

/** Where an upload stands: the file being sent (counting from 1), how many in all, and the share of bytes sent. */
export interface UploadProgress {
  file: number
  files: number
  fraction: number
}

interface UploadContextValue {
  /** Opens the system file picker (on a phone: camera, photo library or files). */
  pick: () => void
  uploading: boolean
  /** Null when nothing is being sent. */
  progress: UploadProgress | null
  /** True while files are being dragged over the window. */
  dragging: boolean
}

const UploadContext = createContext<UploadContextValue | null>(null)

// Photos in any format a phone produces (JPEG, HEIC, PNG, WebP); the server converts them.
const ACCEPT = 'application/pdf,image/*'
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
const isSupported = (f: File) => isPdf(f) || f.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp|tiff?)$/i.test(f.name)

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

/** One request to the server, which is one document: a single PDF, or the photos chosen together. */
interface Job {
  files: File[]
  bytes: number
}

function jobsFor(files: File[]): Job[] {
  const jobs = files.filter(isPdf).map((f) => ({ files: [f], bytes: f.size }))
  const images = files.filter((f) => !isPdf(f))
  if (images.length > 0) jobs.push({ files: images, bytes: images.reduce((n, f) => n + f.size, 0) })
  return jobs
}

/** One round of uploading, from the first file added until the queue runs empty. */
interface Round {
  active: boolean
  queue: Job[]
  files: number
  bytes: number
  doneFiles: number
  doneBytes: number
  added: number
  duplicates: number
  failed: Job[]
  error: unknown
}

const newRound = (): Round => ({
  active: false, queue: [], files: 0, bytes: 0, doneFiles: 0, doneBytes: 0, added: 0, duplicates: 0, failed: [], error: null,
})

// A dropped connection or a busy proxy usually clears up by itself: wait a little and send again.
const RETRY_WAITS_MS = [1500, 5000]
const isTransient = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status === 408 || e.status === 429 || (e.status >= 502 && e.status <= 504))
/** Still unreachable after the retries, or signed out: the files behind this one would fail the same way. */
const isHopeless = (e: unknown) => isTransient(e) || (e instanceof ApiError && e.status === 401)
const REFRESH_MS = 1500

/**
 * Owns adding documents: the hidden file input, the drop-anywhere overlay and the upload itself.
 *
 * However many files are chosen, they go to the server one document at a time, in order: every
 * request stays small (no proxy limit or timeout to run into), each document appears in the
 * inbox and starts being read as soon as it has arrived, and one bad file does not take the rest
 * with it. Files added while an upload is running simply join the queue.
 */
export function UploadProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState<UploadProgress | null>(null)
  const round = useRef<Round>(newRound())
  // The queue outlives renders; it reads the current language through this.
  const translate = useRef(t)
  useEffect(() => {
    translate.current = t
  }, [t])

  const { add } = useMemo(() => {
    async function send(job: Job, onProgress: (sentBytes: number) => void) {
      for (let attempt = 0; ; attempt++) {
        try {
          return await documentsApi.ingest(job.files, onProgress)
        } catch (e) {
          if (!isTransient(e) || attempt >= RETRY_WAITS_MS.length) throw e
          await new Promise((resolve) => setTimeout(resolve, RETRY_WAITS_MS[attempt]))
        }
      }
    }

    async function drain() {
      const r = round.current
      if (r.active) return
      r.active = true
      let refreshedAt = 0
      while (r.queue.length > 0) {
        const job = r.queue.shift()!
        const show = (sentBytes: number) =>
          setProgress({
            file: Math.min(r.doneFiles + 1, r.files),
            files: r.files,
            fraction: r.bytes > 0 ? Math.min(1, (r.doneBytes + Math.min(sentBytes, job.bytes)) / r.bytes) : 0,
          })
        show(0)
        try {
          const { documents } = await send(job, show)
          const duplicates = documents.filter((d) => d.duplicate).length
          r.duplicates += duplicates
          r.added += documents.length - duplicates
          // Let the inbox show what has arrived, without refetching for every single file.
          if (Date.now() - refreshedAt > REFRESH_MS) {
            refreshedAt = Date.now()
            invalidateDocuments(qc)
          }
        } catch (e) {
          r.error = e
          r.failed.push(job)
          if (isHopeless(e)) r.failed.push(...r.queue.splice(0))
        }
        r.doneFiles += job.files.length
        r.doneBytes += job.bytes
      }

      const { added, duplicates, failed, error } = r
      round.current = newRound()
      setProgress(null)
      invalidateDocuments(qc)
      const say = translate.current
      if (added > 0) toast.success(say('common:upload.added', { count: added }))
      if (duplicates > 0) toast.info(say('common:upload.duplicates', { count: duplicates }))
      if (failed.length > 0) {
        const signedOut = error instanceof ApiError && error.status === 401
        toast.error(say('common:upload.failed', { count: failed.reduce((n, job) => n + job.files.length, 0), reason: errorMessage(error) }), {
          duration: 60_000,
          action: signedOut ? undefined : { label: say('common:tryAgain'), onClick: () => enqueue(failed) },
        })
      }
    }

    function enqueue(jobs: Job[]) {
      const r = round.current
      r.queue.push(...jobs)
      for (const job of jobs) {
        r.files += job.files.length
        r.bytes += job.bytes
      }
      void drain()
    }

    function add(files: File[]) {
      const say = translate.current
      const supported = files.filter(isSupported)
      if (supported.length < files.length) {
        if (supported.length === 0) toast.error(say('common:errors.unsupported_file'))
        else toast.warning(say('common:upload.skipped', { count: files.length - supported.length }))
      }
      if (supported.length > 0) enqueue(jobsFor(supported))
    }

    return { add }
  }, [qc])

  // Leaving or reloading the page would drop whatever has not been sent yet; make the browser ask first.
  const uploading = progress !== null
  useEffect(() => {
    if (!uploading) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
    }
  }, [uploading])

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
      add(Array.from(e.dataTransfer?.files ?? []))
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
  }, [add])

  const context = useMemo<UploadContextValue>(
    () => ({ pick: () => inputRef.current?.click(), uploading, progress, dragging }),
    [uploading, progress, dragging],
  )

  return (
    <UploadContext.Provider value={context}>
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
          add(files)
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

/**
 * The visible place to add documents with a mouse: click it for the file picker, or drop files
 * on it. Dropping works anywhere in the window (the provider listens there); this is what says so.
 * While files are going up it shows how far along they are; more can still be added.
 */
export function DropZone({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { pick, progress, dragging } = useUpload()
  return (
    <button
      type="button"
      onClick={pick}
      aria-busy={progress !== null || undefined}
      className={cn(
        'group flex w-full flex-col items-center rounded-xl border-2 border-dashed px-3 py-4 text-center transition-colors',
        dragging ? 'border-accent bg-accent-soft' : 'border-line-strong bg-paper hover:border-accent',
        !dragging && !progress && 'hover:bg-accent-soft',
        className,
      )}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-accent text-on-accent transition-colors group-hover:bg-accent-hover">
        {progress ? <Spinner className="size-5" /> : <Plus aria-hidden className="size-5" strokeWidth={2.25} />}
      </span>
      {progress ? (
        <>
          <span role="status" className="tabular mt-2.5 text-[0.95rem] font-semibold">
            {t('common:upload.progress', { current: progress.file, total: progress.files })}
          </span>
          <span
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.fraction * 100)}
            className="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-accent-soft"
          >
            <span className="block h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${progress.fraction * 100}%` }} />
          </span>
          <span className="mt-2 text-xs leading-snug text-ink-soft">{t('common:upload.keepOpen')}</span>
        </>
      ) : (
        <>
          <span className="mt-2.5 text-[0.95rem] font-semibold">{t('common:upload.add')}</span>
          <span className="mt-1 text-xs leading-snug text-ink-soft">{t('common:upload.zoneHint')}</span>
        </>
      )}
    </button>
  )
}

export function useUpload() {
  const ctx = useContext(UploadContext)
  if (!ctx) throw new Error('useUpload must be used within UploadProvider')
  return ctx
}
