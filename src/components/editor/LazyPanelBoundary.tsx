import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCw, X } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { PanelRetryContext } from './lazyPanels';

interface PanelLoadingFallbackProps {
  modal?: boolean;
}

export function PanelLoadingFallback({ modal = false }: PanelLoadingFallbackProps) {
  if (modal) {
    return (
      <div
        role="status"
        aria-label="Loading panel"
        className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4"
      >
        <div className="bg-card border border-border rounded-2xl shadow-elevated px-8 py-6 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label="Loading panel"
      className="h-full w-full flex items-center justify-center py-20"
    >
      <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

interface PanelErrorBoundaryProps {
  panelName: string;
  modal?: boolean;
  onClose?: () => void;
  children: ReactNode;
}

interface PanelErrorBoundaryState {
  hasError: boolean;
  retryCount: number;
}

export class PanelErrorBoundary extends Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  state: PanelErrorBoundaryState = {
    hasError: false,
    retryCount: 0,
  };

  static getDerivedStateFromError(): Partial<PanelErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[LazyPanel] Failed to load ${this.props.panelName}:`, error, info);
  }

  private handleRetry = () => {
    this.setState((prev) => ({
      hasError: false,
      retryCount: prev.retryCount + 1,
    }));
  };

  render() {
    if (this.state.hasError) {
      const content = (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 text-center max-w-xs"
        >
          <AlertTriangle className="w-5 h-5 text-amber-500" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground">
              Failed to load {this.props.panelName}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Check your connection and try again. Your project and timeline are unaffected.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={this.handleRetry}
            className="h-7 text-xs gap-1.5"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      );

      if (this.props.modal) {
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
            <div className="relative bg-card border border-border rounded-2xl shadow-elevated w-full max-w-sm p-6 flex items-center justify-center">
              {this.props.onClose && (
                <IconButton
                  variant="ghost"
                  className="h-7 w-7 absolute top-3 right-3"
                  onClick={this.props.onClose}
                  aria-label={`Close ${this.props.panelName}`}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </IconButton>
              )}
              {content}
            </div>
          </div>
        );
      }

      return (
        <div className="h-full w-full flex items-center justify-center p-4">
          {content}
        </div>
      );
    }

    return (
      <PanelRetryContext.Provider value={this.state.retryCount}>
        <div key={this.state.retryCount} className="contents">
          {this.props.children}
        </div>
      </PanelRetryContext.Provider>
    );
  }
}

interface LazyPanelBoundaryProps {
  panelName: string;
  modal?: boolean;
  onClose?: () => void;
  fallback?: ReactNode;
  children: ReactNode;
}

export function LazyPanelBoundary({
  panelName,
  modal = false,
  onClose,
  fallback,
  children,
}: LazyPanelBoundaryProps) {
  return (
    <PanelErrorBoundary panelName={panelName} modal={modal} onClose={onClose}>
      <Suspense fallback={fallback ?? <PanelLoadingFallback modal={modal} />}>
        {children}
      </Suspense>
    </PanelErrorBoundary>
  );
}
