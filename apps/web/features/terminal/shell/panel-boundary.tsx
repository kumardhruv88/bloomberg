'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  /** What the panel was showing, for the message, e.g. "AAPL US Equity · Financial analysis". */
  title: string;
  onBack: () => void;
  canGoBack: boolean;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Contains a crash to the panel that caused it, so one bad view cannot blank the whole terminal.
 * The parent keys this on the panel's command, so running anything else starts clean.
 */
export class PanelBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Panel view crashed (${this.props.title})`, error, info.componentStack);
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="p-4 font-mono text-[0.75rem]">
        <p className="font-semibold text-down">This view stopped working.</p>
        <p className="mt-1 max-w-md text-text-2">
          {this.props.title} hit an error while drawing: {error.message || 'unknown error'}. Other
          panels are unaffected. Run another command, or go back.
        </p>
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => this.setState({ error: null })}
            className="rounded-sm border border-line px-2 py-0.5 hover:bg-surface-2"
          >
            Try again
          </button>
          {this.props.canGoBack && (
            <button
              onClick={this.props.onBack}
              className="rounded-sm border border-line px-2 py-0.5 hover:bg-surface-2"
            >
              Go back
            </button>
          )}
        </div>
      </div>
    );
  }
}
