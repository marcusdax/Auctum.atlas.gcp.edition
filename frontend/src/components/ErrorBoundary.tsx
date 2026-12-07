import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed?.error) {
        readable = `${parsed.operationType?.toUpperCase() || 'DATA'} (${parsed.path || 'root'}): ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, errorMessage: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[hsl(var(--background))] px-4 py-10 text-text-primary">
          <div className="w-full max-w-lg border border-[hsl(var(--border))] bg-[hsl(var(--background-card))] p-7 rounded-sm">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[hsl(var(--red))]" />
              <div>
                <p className="font-mono text-[0.625rem] uppercase tracking-[0.18em] text-text-tertiary">
                  Runtime Safeguard
                </p>
                <h1 className="mt-1 font-display text-xl font-medium text-text-primary">
                  Something interrupted this view
                </h1>
                <p className="mt-2 text-sm text-text-secondary break-words">
                  {this.state.errorMessage}
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 rounded-sm border border-[hsl(var(--border-hover))] bg-[hsl(var(--background-elevated))] px-4 py-2 font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-text-primary hover:border-[hsl(var(--primary))]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reload workspace
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
