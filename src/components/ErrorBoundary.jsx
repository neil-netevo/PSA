import React from 'react';

/**
 * Catches render errors in child components.
 * Without this, any uncaught render error blanks the whole app to a white screen.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
    // eslint-disable-next-line no-console
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const msg = this.state.error?.message || 'Unknown error';
      const stack = this.state.error?.stack || (this.state.errorInfo?.componentStack || '');
      return (
        <div className="flex items-center justify-center min-h-screen bg-slate-50 p-4">
          <div className="max-w-lg w-full bg-white rounded-2xl shadow-xl border border-slate-200 p-6 text-center">
            <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
              <svg className="h-6 w-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h1 className="text-lg font-bold text-slate-800 mb-1">Something went wrong</h1>
            <p className="text-sm text-slate-500 mb-4">The page hit an unexpected error. You can try again or reload the app.</p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 mb-4 text-left">
              <p className="text-xs font-mono text-red-600 break-all">{msg}</p>
              {stack && (
                <details className="mt-2">
                  <summary className="text-xs text-slate-500 cursor-pointer">Show details</summary>
                  <pre className="text-[10px] text-slate-500 mt-1 whitespace-pre-wrap break-all max-h-40 overflow-y-auto">{stack}</pre>
                </details>
              )}
            </div>
            <div className="flex gap-2 justify-center">
              <button onClick={this.handleReset} className="px-4 py-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 text-sm font-medium">
                Try Again
              </button>
              <button onClick={this.handleReload} className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium">
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}