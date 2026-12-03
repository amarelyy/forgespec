import { Component, ErrorInfo, ReactNode } from 'react';
import { useLocation } from 'react-router';

interface Props {
  children: ReactNode;
  /** When this changes the error is cleared, so moving to another page gives it a fresh try. */
  resetKey?: string;
}

/** Catches a crash while a page renders, so one broken page shows a message instead of a black screen. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed:', error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="crash" role="alert">
        <h1>Something went wrong</h1>
        <p>This page hit an error and could not be shown. Your work on the server is not affected.</p>
        <div className="crash-acts">
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload the page
          </button>
          <a className="btn" href="/">
            Go to the home page
          </a>
        </div>
      </main>
    );
  }
}

/** The app-wide boundary: placed inside the router so it can reset itself when the address changes. */
export function RouteBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}
