import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { documentsApi } from '@/api/endpoints'
import type { DocState, DocumentDetail, DocumentPatch, DocumentQuery, DocumentSummary } from '@/api/types'

const POLL_MS = 2000

/** A document the model has not finished with yet. */
export const isBusy = (d: Pick<DocumentSummary, 'status'>) => d.status === 'queued' || d.status === 'processing'

/** Everything that lists or counts documents. */
export function invalidateDocuments(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: ['documents'] })
  void qc.invalidateQueries({ queryKey: ['facets'] })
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
    onSuccess: (doc, patch) => {
      qc.setQueryData<DocumentDetail>(['document', id], doc)
      invalidateDocuments(qc)
      // A new name creates a correspondent; a changed category moves the counts.
      if ('correspondent' in patch) void qc.invalidateQueries({ queryKey: ['correspondents'] })
      if ('categoryId' in patch) void qc.invalidateQueries({ queryKey: ['categories'] })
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
      void qc.invalidateQueries({ queryKey: ['categories'] })
      void qc.invalidateQueries({ queryKey: ['correspondents'] })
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

export function useIngest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (files: File[]) => documentsApi.ingest(files),
    onSuccess: () => invalidateDocuments(qc),
  })
}
