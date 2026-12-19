import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { catalogApi } from '@/api/endpoints'
import type { CategoryInput } from '@/api/types'

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: catalogApi.categories, staleTime: 30_000 })
}

export function useCorrespondents() {
  return useQuery({ queryKey: ['correspondents'], queryFn: catalogApi.correspondents, staleTime: 30_000 })
}

/** Counts for the navigation and the archive filters. Polls while documents are being read. */
export function useFacets() {
  return useQuery({
    queryKey: ['facets'],
    queryFn: catalogApi.facets,
    refetchInterval: (q) => ((q.state.data?.processing ?? 0) > 0 ? 2000 : false),
  })
}

/** Category and correspondent edits also change what documents show. */
function useCatalogMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>, key: 'categories' | 'correspondents') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [key] })
      void qc.invalidateQueries({ queryKey: ['documents'] })
      void qc.invalidateQueries({ queryKey: ['document'] })
    },
  })
}

export const useCreateCategory = () =>
  useCatalogMutation((input: CategoryInput) => catalogApi.createCategory(input), 'categories')

export const useUpdateCategory = () =>
  useCatalogMutation(
    ({ id, input }: { id: number; input: Partial<CategoryInput> }) => catalogApi.updateCategory(id, input),
    'categories',
  )

export const useDeleteCategory = () => useCatalogMutation((id: number) => catalogApi.deleteCategory(id), 'categories')

export const useRenameCorrespondent = () =>
  useCatalogMutation(
    ({ id, name }: { id: number; name: string }) => catalogApi.renameCorrespondent(id, name),
    'correspondents',
  )

export const useMergeCorrespondent = () =>
  useCatalogMutation(
    ({ id, intoId }: { id: number; intoId: number }) => catalogApi.mergeCorrespondent(id, intoId),
    'correspondents',
  )

export const useDeleteCorrespondent = () =>
  useCatalogMutation((id: number) => catalogApi.deleteCorrespondent(id), 'correspondents')
