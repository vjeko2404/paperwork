import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { documentsApi } from '@/api/endpoints'
import type { DocState, DocumentDetail, DocumentFilter, DocumentPatch, DocumentQuery, DocumentSummary, TurnDirection } from '@/api/types'

const POLL_MS = 2000

/** A document the model has not finished with yet. */
export const isBusy = (d: Pick<DocumentSummary, 'status'>) => d.status === 'queued' || d.status === 'processing'

/** Everything that lists or counts documents, including the per-category and per-sender counts. */
export function invalidateDocuments(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: ['documents'] })
  void qc.invalidateQueries({ queryKey: ['facets'] })
  void qc.invalidateQueries({ queryKey: ['categories'] })
  void qc.invalidateQueries({ queryKey: ['correspondents'] })
}

/** A list of documents. Polls every 2 s only while something in it is still being read. */
export function useDocumentList(query: DocumentQuery, enabled = true) {
  return useQuery({
    queryKey: ['documents', query],
    queryFn: () => documentsApi.list(query),
    enabled,
    placeholderData: (prev) => prev,
    refetchInterval: (q) => (q.state.data?.items.some(isBusy) ? POLL_MS : false),
  })
}

const PAGE_SIZE = 100

/** A list that grows as it is scrolled: the first hundred, then the next when asked for. */
export function useDocumentPages(query: Omit<DocumentQuery, 'limit' | 'offset'>) {
  return useInfiniteQuery({
    queryKey: ['documents', 'pages', query],
    queryFn: ({ pageParam }) => documentsApi.list({ ...query, limit: PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, page) => n + page.items.length, 0)
      return last.items.length > 0 && loaded < last.total ? loaded : undefined
    },
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.pages.some((page) => page.items.some(isBusy)) ? POLL_MS : false),
  })
}

/** The filter choices for a list, counted for exactly that list. */
export function useListFacets(filter: DocumentFilter) {
  return useQuery({
    queryKey: ['documents', 'facets', filter],
    queryFn: () => documentsApi.facets(filter),
    placeholderData: keepPreviousData,
  })
}

export function useDocument(id: number) {
  return useQuery({
    queryKey: ['document', id],
    queryFn: () => documentsApi.get(id),
    enabled: Number.isFinite(id),
    refetchInterval: (q) => (q.state.data && isBusy(q.state.data) ? POLL_MS : false),
  })
}

export function usePatchDocument(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: DocumentPatch) => documentsApi.patch(id, patch),
    onSuccess: (doc) => {
      qc.setQueryData<DocumentDetail>(['document', id], doc)
      invalidateDocuments(qc)
    },
  })
}

export function useSetDocumentState() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ ids, state }: { ids: number[]; state: DocState }) => documentsApi.setState(ids, state),
    onSuccess: (_void, { ids }) => {
      invalidateDocuments(qc)
      for (const id of ids) void qc.invalidateQueries({ queryKey: ['document', id] })
    },
  })
}

export function useDeleteDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => documentsApi.remove(id),
    onSuccess: (_void, id) => {
      qc.removeQueries({ queryKey: ['document', id] })
      invalidateDocuments(qc)
    },
  })
}

/** A quarter turn of one page. Turns go out one after another, so quick presses add up in order. */
export function useTurnPage(onError: (error: Error) => void) {
  const qc = useQueryClient()
  return useMutation({
    scope: { id: 'turn-page' },
    mutationFn: ({ id, n, direction }: { id: number; n: number; direction: TurnDirection }) => documentsApi.turnPage(id, n, direction),
    onSuccess: (doc) => {
      qc.setQueryData<DocumentDetail>(['document', doc.id], doc)
      // The lists show the first page as a thumbnail.
      void qc.invalidateQueries({ queryKey: ['documents'] })
    },
    onError: (error, { id }) => {
      onError(error)
      void qc.invalidateQueries({ queryKey: ['document', id] })
    },
  })
}

/** Re-read with the stronger model, or retry a failed read. Both put the document back in processing. */
export function useReprocess(kind: 'reread' | 'retry') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => (kind === 'reread' ? documentsApi.reread(id) : documentsApi.retry(id)),
    onSuccess: (_void, id) => {
      void qc.invalidateQueries({ queryKey: ['document', id] })
      invalidateDocuments(qc)
    },
  })
}
