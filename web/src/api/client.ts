/** A failed API call. `code` is the server's machine-readable error code. */
export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** Fired on window when a non-auth call returns 401: the session has ended. */
export const SESSION_EXPIRED_EVENT = 'paperwork:session-expired'

/** Turns a failed response into an ApiError, reading the server's `{ error, message }` when there is one. */
function failure(path: string, status: number, statusText: string, body: string): ApiError {
  // What a proxy in front of the app answers by itself, without JSON: a bare 413 for an oversized
  // upload, and a gateway error while the app behind it is down or restarting.
  let code = status === 413 ? 'too_large' : status >= 502 && status <= 504 ? 'network' : 'unknown'
  let message = statusText || `HTTP ${status}`
  try {
    const data = JSON.parse(body) as { error?: string; message?: string }
    if (data.error) code = data.error
    if (data.message) message = data.message
  } catch {
    // no JSON body; keep the status text
  }
  if (status === 401 && !path.startsWith('/auth/')) {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
  }
  return new ApiError(status, code, message)
}

interface UploadOptions {
  /** Called as the body goes out, with the bytes sent so far. */
  onProgress?: (sentBytes: number) => void
  /** Give up when nothing has moved for this long; the caller may try again. */
  stallMs?: number
}

/**
 * POSTs a form with files. Unlike fetch, XMLHttpRequest reports how much has been sent, which is
 * what makes a progress bar possible and lets a connection that silently died be noticed.
 */
function upload<T>(path: string, form: FormData, { onProgress, stallMs = 90_000 }: UploadOptions = {}): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    let watchdog: ReturnType<typeof setTimeout>
    const alive = () => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => xhr.abort(), stallMs)
    }
    const unreachable = () => {
      clearTimeout(watchdog)
      reject(new ApiError(0, 'network', 'The server could not be reached.'))
    }
    xhr.open('POST', `/api${path}`)
    xhr.upload.onprogress = (e) => {
      alive()
      onProgress?.(e.loaded)
    }
    xhr.onerror = unreachable
    xhr.onabort = unreachable
    xhr.onload = () => {
      clearTimeout(watchdog)
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(failure(path, xhr.status, xhr.statusText, xhr.responseText))
        return
      }
      try {
        resolve((xhr.responseText ? JSON.parse(xhr.responseText) : undefined) as T)
      } catch {
        reject(new ApiError(xhr.status, 'unknown', 'The server sent an answer that could not be read.'))
      }
    }
    alive()
    xhr.send(form)
  })
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin' }
  if (body instanceof FormData) {
    init.body = body // the browser sets the multipart boundary itself
  } else if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body)
  }

  let res: Response
  try {
    res = await fetch(`/api${path}`, init)
  } catch {
    throw new ApiError(0, 'network', 'The server could not be reached.')
  }

  if (!res.ok) throw failure(path, res.status, res.statusText, await res.text().catch(() => ''))

  const text = res.status === 204 ? '' : await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/** Builds `?a=1&b=2`, leaving out empty values. */
export function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const s = search.toString()
  return s ? `?${s}` : ''
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = void>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: (path: string) => request<void>('DELETE', path),
  upload,
}
