import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { statusApi } from '@/api/endpoints'

/** Costs, storage and counts. Refreshed while the page is open, since reading goes on in the background. */
export function useStatus() {
  return useQuery({ queryKey: ['status'], queryFn: statusApi.get, refetchInterval: 30_000 })
}

/** The OpenRouter balance waits on OpenRouter, so it loads beside the rest instead of holding it up. */
export function useBalance() {
  return useQuery({ queryKey: ['status', 'balance'], queryFn: statusApi.balance, staleTime: 5 * 60_000, retry: false })
}

const PAGE = 50

/** The activity log, newest first, with older pages on request. */
export function useLog(problemsOnly: boolean) {
  return useInfiniteQuery({
    queryKey: ['log', problemsOnly],
    queryFn: ({ pageParam }) => statusApi.log({ before: pageParam, level: problemsOnly ? 'problems' : undefined, limit: PAGE }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.items[last.items.length - 1]?.id : undefined),
    refetchInterval: 15_000,
  })
}
