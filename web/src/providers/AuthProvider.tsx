import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { authApi } from '@/api/endpoints'
import { SESSION_EXPIRED_EVENT } from '@/api/client'
import type { AuthState } from '@/api/types'

interface AuthContextValue {
  /** undefined while the first check is running. */
  state: AuthState | undefined
  failed: boolean
  retry: () => void
  setup: (password: string) => Promise<void>
  login: (password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)
const KEY = ['auth']

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: KEY, queryFn: authApi.state, retry: 1, staleTime: Infinity })

  // Any API call that comes back 401 means the session is gone: show the login screen.
  useEffect(() => {
    const onExpired = () => {
      qc.setQueryData<AuthState>(KEY, (s) => (s ? { ...s, authenticated: false } : s))
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [qc])

  const signedIn = () => {
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' })
    qc.setQueryData<AuthState>(KEY, { setupNeeded: false, authenticated: true })
  }

  const value: AuthContextValue = {
    state: query.data,
    failed: query.isError,
    retry: () => void query.refetch(),
    setup: async (password) => {
      await authApi.setup(password)
      signedIn()
    },
    login: async (password) => {
      await authApi.login(password)
      signedIn()
    },
    logout: async () => {
      await authApi.logout()
      qc.setQueryData<AuthState>(KEY, { setupNeeded: false, authenticated: false })
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' })
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
