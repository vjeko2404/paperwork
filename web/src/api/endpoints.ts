import { api, queryString } from './client'
import type {
  AccessToken,
  AuthState,
  Balance,
  Category,
  CategoryInput,
  Correspondent,
  CreatedToken,
  DocState,
  DocumentDetail,
  DocumentFilter,
  DocumentList,
  DocumentPatch,
  DocumentQuery,
  Facets,
  IngestResult,
  ListFacets,
  LogPage,
  ModelInfo,
  Settings,
  SettingsPatch,
  Status,
  TokenScope,
  TotpStatus,
  TurnDirection,
} from './types'

export const authApi = {
  state: () => api.get<AuthState>('/auth/state'),
  setup: (password: string) => api.post('/auth/setup', { password }),
  login: (password: string, code?: string) => api.post('/auth/login', { password, code }),
  logout: () => api.post('/auth/logout'),
  changePassword: (current: string, next: string) => api.post('/auth/password', { current, next }),
  totp: () => api.get<TotpStatus>('/auth/totp'),
  /** Starts setting up two-step sign-in: the secret for the authenticator app. Nothing is on yet. */
  totpSetup: (password: string) => api.post<{ secret: string }>('/auth/totp/setup', { password }),
  totpEnable: (code: string) => api.post<{ recoveryCodes: string[] }>('/auth/totp/enable', { code }),
  totpDisable: (password: string) => api.post('/auth/totp/disable', { password }),
  newRecoveryCodes: (password: string) => api.post<{ recoveryCodes: string[] }>('/auth/totp/recovery-codes', { password }),
}

export const documentsApi = {
  list: (q: DocumentQuery) => api.get<DocumentList>(`/documents${queryString({ ...q })}`),
  facets: (q: DocumentFilter) => api.get<ListFacets>(`/documents/facets${queryString({ ...q })}`),
  get: (id: number) => api.get<DocumentDetail>(`/documents/${id}`),
  patch: (id: number, patch: DocumentPatch) => api.patch<DocumentDetail>(`/documents/${id}`, patch),
  setState: (ids: number[], state: DocState) => api.post('/documents/state', { ids, state }),
  remove: (id: number) => api.delete(`/documents/${id}`),
  reread: (id: number) => api.post(`/documents/${id}/reread`),
  retry: (id: number) => api.post(`/documents/${id}/retry`),
  turnPage: (id: number, n: number, direction: TurnDirection) => api.post<DocumentDetail>(`/documents/${id}/pages/${n}/turn`, { direction }),
  /** One request; images in it become the pages of one document. `onProgress` gets the bytes sent. */
  ingest: (files: File[], onProgress?: (sentBytes: number) => void) => {
    const form = new FormData()
    for (const file of files) form.append('file', file, file.name)
    return api.upload<IngestResult>('/ingest', form, { onProgress })
  },
}

// The browser keeps page images for a week, so a turned page has to have an address of its own.
const turned = (turn: number) => (turn ? `?turn=${turn}` : '')

/** URLs for things the browser loads directly (the session cookie authenticates them). */
export const documentUrls = {
  file: (id: number, download = false) => `/api/documents/${id}/file${download ? '?download=1' : ''}`,
  /** `turn` is the page's entry in `pageTurns`, or 0. */
  pageImage: (id: number, n: number, turn: number) => `/api/documents/${id}/pages/${n}/image${turned(turn)}`,
  pageThumb: (id: number, n: number, turn: number) => `/api/documents/${id}/pages/${n}/thumb${turned(turn)}`,
}

export const catalogApi = {
  categories: () => api.get<Category[]>('/categories'),
  createCategory: (input: CategoryInput) => api.post<Category>('/categories', input),
  updateCategory: (id: number, input: Partial<CategoryInput>) => api.patch<Category>(`/categories/${id}`, input),
  deleteCategory: (id: number) => api.delete(`/categories/${id}`),
  correspondents: () => api.get<Correspondent[]>('/correspondents'),
  renameCorrespondent: (id: number, name: string) => api.patch<Correspondent>(`/correspondents/${id}`, { name }),
  mergeCorrespondent: (id: number, intoId: number) => api.post(`/correspondents/${id}/merge`, { intoId }),
  deleteCorrespondent: (id: number) => api.delete(`/correspondents/${id}`),
  facets: () => api.get<Facets>('/facets'),
}

export const settingsApi = {
  get: () => api.get<Settings>('/settings'),
  patch: (patch: SettingsPatch) => api.patch<Settings>('/settings', patch),
  models: () => api.get<ModelInfo[]>('/models'),
  tokens: () => api.get<AccessToken[]>('/tokens'),
  createToken: (name: string, scope: TokenScope) => api.post<CreatedToken>('/tokens', { name, scope }),
  deleteToken: (id: number) => api.delete(`/tokens/${id}`),
}

export const statusApi = {
  /** `tz` is this browser's clock in minutes east of UTC, so months are the owner's months. */
  get: () => api.get<Status>(`/status${queryString({ tz: -new Date().getTimezoneOffset() })}`),
  balance: () => api.get<Balance>('/status/balance'),
  log: (q: { before?: number; level?: 'problems'; limit?: number }) => api.get<LogPage>(`/log${queryString(q)}`),
}
