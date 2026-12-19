import type { Language } from '@/api/types'

export const LANGUAGES: { code: Language; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'hr', label: 'Hrvatski' },
]

export const DEFAULT_LANGUAGE: Language = 'en'

export const isSupported = (code: string | null | undefined): code is Language =>
  LANGUAGES.some((l) => l.code === code)
