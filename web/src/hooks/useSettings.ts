import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { settingsApi } from '@/api/endpoints'
import type { Settings, SettingsPatch, TokenScope } from '@/api/types'

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: settingsApi.get, staleTime: 60_000 })
}

export function usePatchSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: SettingsPatch) => settingsApi.patch(patch),
    onSuccess: (settings) => qc.setQueryData<Settings>(['settings'], settings),
  })
}

export function useModels() {
  return useQuery({ queryKey: ['models'], queryFn: settingsApi.models, staleTime: 10 * 60_000, retry: false })
}

export function useTokens() {
  return useQuery({ queryKey: ['tokens'], queryFn: settingsApi.tokens })
}

export function useCreateToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ name, scope }: { name: string; scope: TokenScope }) => settingsApi.createToken(name, scope),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['tokens'] }),
  })
}

export function useDeleteToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => settingsApi.deleteToken(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['tokens'] }),
  })
}
