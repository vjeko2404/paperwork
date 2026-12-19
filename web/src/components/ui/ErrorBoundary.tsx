import { Component, type ReactNode } from 'react'
import { ErrorNote } from './ErrorNote'

/**
 * Without this, one component throwing while it renders takes the whole app off the screen.
 * With it, the page says that something broke and offers a reload.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto max-w-md px-5 py-24">
        <ErrorNote error={this.state.error} onRetry={() => window.location.reload()} />
      </div>
    )
  }
}
