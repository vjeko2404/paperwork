import i18n from '@/locales/i18n'
import { ApiError } from '@/api/client'

/** A message for the user: the translated error code if we know it, else the server's text. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const key = `common:errors.${error.code}`
    if (i18n.exists(key)) return i18n.t(key)
    return error.message || i18n.t('common:errors.unknown')
  }
  if (error instanceof Error && error.message) return error.message
  return i18n.t('common:errors.unknown')
}

/** Why reading a document failed. The server stores either a known code or a plain sentence. */
export function readingError(error: string): string {
  const key = `common:errors.${error}`
  return /^[a-z_]+$/.test(error) && i18n.exists(key) ? i18n.t(key) : error
}
