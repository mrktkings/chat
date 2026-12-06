import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Free Chat crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-6">
        <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-8 text-center shadow-soft">
          <h1 className="text-xl font-bold text-ink">Something went wrong</h1>
          <p className="mt-2 text-[15px] text-ink-2">The app hit an unexpected problem. Reloading usually fixes it.</p>
          <pre className="mt-4 max-h-32 overflow-auto rounded-xl bg-surface-2 p-3 text-left text-xs text-ink-2">{this.state.error.message}</pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex h-11 items-center justify-center rounded-xl bg-brand px-5 font-semibold text-on-brand hover:bg-brand-strong"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
