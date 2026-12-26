// The API contract, as agreed with the backend. JSON is camelCase; dates are ISO
// `YYYY-MM-DD`, timestamps ISO UTC.

export const KINDS = [
  'invoice',
  'receipt',
  'letter',
  'contract',
  'statement',
  'payslip',
  'tax_notice',
  'certificate',
  'school_report',
  'form',
  'insurance_policy',
  'report',
  'other',
] as const
export type Kind = (typeof KINDS)[number]

export type FlagCode =
  | 'iban_checksum'
  | 'future_date'
  | 'date_missing'
  | 'unreadable'
  | 'handwriting'
  | 'new_correspondent'
  | 'no_category'

export interface Flag {
  code: FlagCode
  detail: string | null
}

export type DocStatus = 'queued' | 'processing' | 'ready' | 'failed'
export type DocState = 'inbox' | 'filed'
export type TurnDirection = 'left' | 'right'
export type AmountDirection = 'owe' | 'receive' | 'info'

export interface DocumentSummary {
  id: number
  title: string | null
  originalName: string
  status: DocStatus
  error: string | null
  state: DocState
  kind: Kind | null
  correspondent: { id: number; name: string } | null
  category: { id: number; name: string; color: string | null } | null
  documentDate: string | null
  amount: number | null
  currency: string | null
  /** owe = you pay, receive = you get, info = neither (e.g. a balance). */
  amountDirection: AmountDirection | null
  dueDate: string | null
  action: string | null
  summary: string | null
  pageCount: number
  /** Degrees clockwise (90, 180, 270) by page number. Upright pages are not in it. */
  pageTurns: Partial<Record<number, number>>
  flags: Flag[]
  createdAt: string
  /** Only when searching: plain text with the match wrapped in <mark>…</mark>. */
  snippet?: string | null
}

export interface DocumentDetail extends DocumentSummary {
  recipient: string | null
  language: string | null
  amountLabel: string | null
  references: { label: string; value: string }[]
  notes: string | null
  readMode: 'text' | 'vision' | null
  readModel: string | null
  readAt: string | null
  costUsd: number | null
  /** The same in euros, at the rate of the day it was read; null while no rate is known. */
  costEur: number | null
  pages: { n: number; markdown: string }[]
}

export interface DocumentPatch {
  title?: string | null
  kind?: Kind | null
  /** A name; the server finds or creates the correspondent. null clears it. */
  correspondent?: string | null
  categoryId?: number | null
  recipient?: string | null
  documentDate?: string | null
  amount?: number | null
  currency?: string | null
  amountDirection?: AmountDirection | null
  amountLabel?: string | null
  dueDate?: string | null
  action?: string | null
  notes?: string | null
  state?: DocState
}

export type DocSort = 'newest' | 'oldest' | 'date' | 'title'

export interface DocumentQuery {
  state?: DocState
  q?: string
  categoryId?: number
  correspondentId?: number
  kind?: Kind
  year?: number
  sort?: DocSort
  limit?: number
  offset?: number
}

export interface DocumentList {
  items: DocumentSummary[]
  total: number
}

/** What narrows a list: the query without its order and paging. */
export type DocumentFilter = Omit<DocumentQuery, 'sort' | 'limit' | 'offset'>

/**
 * The choices beside a list, each with the number of documents it leads to. Every group is
 * counted with the other filters applied and its own left out.
 */
export interface ListFacets {
  years: { year: number; count: number }[]
  kinds: { kind: Kind; count: number }[]
  categories: { id: number; name: string; color: string | null; count: number }[]
  correspondents: { id: number; name: string; count: number }[]
}

export interface IngestResult {
  documents: { id: number; duplicate: boolean }[]
}

export interface Category {
  id: number
  name: string
  description: string | null
  color: string | null
  /** Every document in it. */
  count: number
  /** How many of those are filed in the archive. */
  filed: number
}

export interface CategoryInput {
  name: string
  description: string | null
  color: string | null
}

export interface Correspondent {
  id: number
  name: string
  count: number
  filed: number
}

export interface Facets {
  inbox: number
  filed: number
  processing: number
  failed: number
  kinds: { kind: Kind; count: number; filed: number }[]
  years: { year: number; count: number; filed: number }[]
}

export type Language = 'en' | 'de' | 'hr'

export interface Settings {
  readingModel: string
  rereadModel: string
  profile: string
  language: Language
  apiKeyConfigured: boolean
}

export type SettingsPatch = Partial<Pick<Settings, 'readingModel' | 'rereadModel' | 'profile' | 'language'>>

export interface ModelInfo {
  id: string
  name: string
  /** USD per million tokens. */
  inputPrice: number
  outputPrice: number
}

/** What a token is good for: `ingest` adds documents (the phone), `read` lets an assistant look things up. */
export type TokenScope = 'ingest' | 'read'

export interface AccessToken {
  id: number
  name: string
  scope: TokenScope
  prefix: string
  createdAt: string
  lastUsedAt: string | null
}

export interface CreatedToken {
  id: number
  name: string
  /** The full token; the server shows it only once. */
  token: string
}

export interface AuthState {
  setupNeeded: boolean
  authenticated: boolean
  /** Signing in also takes a code from the authenticator app. */
  totpEnabled: boolean
}

export interface TotpStatus {
  enabled: boolean
  enabledAt: string | null
  /** Unused recovery codes. */
  recoveryCodes: number
}

/** Money spent on reading in a stretch of time. `eur` is null while no exchange rate is known. */
export interface Spend {
  usd: number
  eur: number | null
  pages: number
  requests: number
}

export interface Status {
  documents: {
    count: number
    pages: number
    /** Read from a trusted text layer / from page images. */
    text: number
    vision: number
    phone: number
    waiting: number
    failed: number
  }
  usage: {
    /** US dollars per euro, and the day that rate is from. */
    rate: { usdPerEur: number; date: string } | null
    thisMonth: Spend
    lastMonth: Spend
    thisYear: Spend
    allTime: Spend
    /** The last twelve months, oldest first, `month` as `YYYY-MM`. */
    months: (Spend & { month: string })[]
    models: (Spend & { model: string })[]
  }
  storage: {
    totalBytes: number
    originalsBytes: number
    pageImagesBytes: number
    thumbnailsBytes: number
    databaseBytes: number
    otherBytes: number
    diskFreeBytes: number | null
    diskTotalBytes: number | null
    largest: { id: number; title: string; pages: number; bytes: number }[]
  }
}

/** What is left on the OpenRouter account; null when it cannot be asked. */
export type Balance = { purchasedUsd: number; usedUsd: number; remainingUsd: number; remainingEur: number | null } | null

export type LogLevel = 'info' | 'warn' | 'error'

export interface LogEntry {
  id: number
  at: string
  level: LogLevel
  /** A code the app turns into a sentence; `detail` carries its facts. */
  event: string
  documentId: number | null
  documentExists: boolean
  subject: string | null
  detail: Record<string, unknown> | null
}

export interface LogPage {
  items: LogEntry[]
  hasMore: boolean
}
