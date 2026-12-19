import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Toaster } from 'sonner'
import { AppShell } from '@/components/layout/AppShell'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { ErrorNote } from '@/components/ui/ErrorNote'
import { Loading } from '@/components/ui/Spinner'
import { ArchivePage } from '@/pages/ArchivePage'
import { InboxPage } from '@/pages/InboxPage'
import { LoginPage } from '@/pages/LoginPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { StatusPage } from '@/pages/StatusPage'
import { useAuth } from '@/providers/AuthProvider'
import { useTheme } from '@/providers/ThemeProvider'

// The document view carries the Markdown renderer; load it only when a document is opened.
const DocumentPage = lazy(() => import('@/pages/DocumentPage').then((m) => ({ default: m.DocumentPage })))

/** Decides between first-run setup, the login screen and the app itself. */
function Gate() {
  const { t } = useTranslation()
  const { state, failed, retry } = useAuth()

  if (!state) {
    return (
      <div className="mx-auto max-w-md px-5 py-24">
        {failed ? <ErrorNote error={new Error(t('common:errors.network'))} onRetry={retry} /> : <Loading label={t('common:loading')} />}
      </div>
    )
  }
  if (state.setupNeeded) return <LoginPage mode="setup" />
  if (!state.authenticated) return <LoginPage mode="login" />

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<InboxPage />} />
          <Route path="archive" element={<ArchivePage />} />
          <Route
            path="documents/:id"
            element={
              <Suspense fallback={<Loading label={t('common:loading')} />}>
                <DocumentPage />
              </Suspense>
            }
          />
          <Route path="status/:tab?" element={<StatusPage />} />
          <Route path="settings/:tab?" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export function App() {
  const { theme } = useTheme()
  return (
    <>
      <ErrorBoundary>
        <Gate />
      </ErrorBoundary>
      <Toaster
        theme={theme}
        position="top-center"
        toastOptions={{
          style: {
            background: 'var(--surface)',
            color: 'var(--ink)',
            border: '1px solid var(--line-strong)',
          },
        }}
      />
    </>
  )
}
