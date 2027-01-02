import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Button as AstryxButton } from '@astryxdesign/core/Button';

export interface RouteErrorBoundaryProps {
  children: ReactNode;
  /** Changing this key automatically resets the error state (e.g. route pathname). */
  resetKey?: string;
  /** Compact inline layout for nested tool outlets instead of full-viewport card. */
  compact?: boolean;
  /** Optional custom reload handler (useful in tests). */
  onReload?: () => void;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  message: string;
}

function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const name = error.name || '';
  const msg = error.message || '';
  return (
    name === 'ChunkLoadError' ||
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('Loading chunk') ||
    msg.includes('Loading CSS chunk')
  );
}

export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[RouteErrorBoundary] Uncaught route error:', error, info.componentStack);
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false, message: '' });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, isChunkError: false, message: '' });
  };

  private handleReload = () => {
    if (this.props.onReload) {
      this.props.onReload();
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { compact } = this.props;
    const { isChunkError } = this.state;

    return (
      <div
        role="alert"
        aria-live="assertive"
        className={
          compact
            ? 'my-8 mx-auto max-w-lg'
            : 'min-h-screen flex items-center justify-center bg-background p-6'
        }
      >
        <Card
          padding={0}
          className={
            compact
              ? 'rounded-2xl border-border bg-card p-6 text-center shadow-subtle'
              : 'w-full max-w-md rounded-2xl border-border bg-card p-8 text-center shadow-elevated'
          }
        >
          <VStack align="center" gap={4}>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <svg
                className="h-6 w-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </div>

            <VStack gap={1}>
              <Heading level={1} className="text-lg font-semibold text-foreground">
                {isChunkError ? 'Failed to load this page' : 'Something went wrong'}
              </Heading>
              <Text as="p" className="text-sm text-muted-foreground leading-relaxed">
                {isChunkError
                  ? 'A required app module could not be fetched (for example, after an update or while offline). Reload the page to fetch the latest assets.'
                  : 'An unexpected error interrupted this view. Your local files remain safe on your device.'}
              </Text>
            </VStack>

            <HStack wrap="wrap" align="center" justify="center" gap={2} className="pt-2">
              <AstryxButton type="button" variant="primary" label="Reload Page" onClick={this.handleReload} />
              <AstryxButton type="button" variant="secondary" label="Try Again" onClick={this.handleReset} />
              <a
                href="/tools"
                className="inline-flex items-center justify-center min-h-9 px-4 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                Back to Tools
              </a>
            </HStack>
          </VStack>
        </Card>
      </div>
    );
  }
}

export function RouteErrorBoundaryWithLocation({
  children,
  compact,
  onReload,
}: Omit<RouteErrorBoundaryProps, 'resetKey'>) {
  const location = useLocation();
  return (
    <RouteErrorBoundary resetKey={location.pathname} compact={compact} onReload={onReload}>
      {children}
    </RouteErrorBoundary>
  );
}
