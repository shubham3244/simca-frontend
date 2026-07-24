import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Short label for the region that failed, e.g. "totals". */
  label?: string;
  /** Optional custom fallback; receives the error + a reset callback. */
  fallback?: (error: Error, reset: () => void) => ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * A local error boundary so a render crash in one section degrades to an inline
 * message instead of unmounting the whole app to a blank white page (the app
 * has no top-level boundary). Wrap a self-contained region (e.g. the Totals
 * panel) with it; the rest of the page keeps working. The caught error message
 * is shown so a crash is diagnosable in the field rather than silent.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Surface it for logs/telemetry; Pino/console picks this up in the browser.
    console.error(`[ErrorBoundary${this.props.label ? `: ${this.props.label}` : ''}]`, error, info.componentStack);
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);

    return (
      <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-6">
        <h2 className="text-lg font-semibold text-foreground">
          Something went wrong{this.props.label ? ` with ${this.props.label}` : ''}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          This section failed to render. The rest of the page still works.
        </p>
        <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-background p-3 text-xs text-destructive">
          {error.message}
        </pre>
        <button
          type="button"
          onClick={this.reset}
          className="mt-3 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
        >
          Try again
        </button>
      </section>
    );
  }
}
