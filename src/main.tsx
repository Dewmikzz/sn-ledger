import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';
import './theme.css';
import './pshycowork.css';

interface ErrorBoundaryProps {
  children: ReactNode;
}
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class RootErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Pshycowork unhandled error:', error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleReset = () => {
    if (confirm('Clear local app cache and reload? Your cloud data remains safe.')) {
      localStorage.removeItem('si-mode');
      sessionStorage.clear();
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--paper)',
          color: 'var(--ink)',
          padding: '24px',
          fontFamily: 'system-ui, -apple-system, sans-serif'
        }}>
          <div style={{
            maxWidth: '460px',
            background: 'var(--surface)',
            color: 'var(--ink)',
            borderRadius: '20px',
            padding: '28px 24px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
            textAlign: 'center'
          }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '1.3rem', color: 'var(--ink)' }}>Ledger Session Recovered</h2>
            <p style={{ margin: '0 0 16px', fontSize: '0.9rem', color: 'var(--muted)', lineHeight: '1.4' }}>
              The application encountered a display issue while opening.
            </p>
            {this.state.error?.message && (
              <div style={{
                background: 'var(--error-bg)',
                color: 'var(--red)',
                padding: '10px 12px',
                borderRadius: '8px',
                fontSize: '0.8rem',
                textAlign: 'left',
                margin: '0 0 16px',
                wordBreak: 'break-word',
                fontFamily: 'monospace'
              }}>
                {this.state.error.message}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={this.handleReload}
                style={{
                  background: 'var(--forest)',
                  color: 'var(--on-primary)',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '10px 18px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                style={{
                  background: 'var(--mint)',
                  color: 'var(--green)',
                  border: '1px solid var(--line)',
                  borderRadius: '10px',
                  padding: '10px 18px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Reset Cache
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

registerSW({ immediate: true, onOfflineReady() { window.dispatchEvent(new Event('ledger-offline-ready')); } });
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
