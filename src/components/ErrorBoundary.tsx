import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { hasError: boolean; message: string }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application error:', error, info)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="app-shell">
        <main className="page">
          <div className="card trip-panel" role="alert">
            <h1>出错了 / Something went wrong</h1>
            <p>暂时无法完成该操作，请刷新页面或重新登录后再试。</p>
            <p>Unable to complete this action. Please reload or sign in again.</p>
            <button
              className="pill pill-button"
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' })
                window.location.reload()
              }}
            >
              刷新 / Reload
            </button>
          </div>
        </main>
      </div>
    )
  }
}
