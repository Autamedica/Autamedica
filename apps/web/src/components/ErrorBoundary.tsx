'use client';

import {
  Component,
  createElement,
  type Attributes,
  type ComponentType,
  type ErrorInfo,
  type ReactElement,
  type ReactNode,
} from 'react';
import { logger } from '@autamedica/shared';
import { captureSentryException } from '@/lib/observability/sentry';
import { getClientI18n, resolveClientLocale } from '@/i18n/index';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  surface?: string;
  variant?: 'dark' | 'light';
  homeHref?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    captureSentryException(error, {
      layer: 'ui',
      surface: this.props.surface ?? 'components/ErrorBoundary',
      owner: 'Web Platform',
      context: {
        componentStack: errorInfo.componentStack,
      },
    });
    logger.error('Error capturado por ErrorBoundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const copy = getClientI18n(resolveClientLocale()).dict.patientPortal.call;

      if (this.props.variant === 'light') {
        const homeHref = this.props.homeHref ?? '/';
        return (
          <div className="flex min-h-[280px] items-center justify-center p-4" role="alert">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <h2 className="mb-2 text-lg font-bold text-slate-900">
                {copy.errorBoundaryTitle}
              </h2>
              <p className="mb-5 text-sm text-slate-600">
                {copy.errorBoundaryDesc}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-700"
                >
                  {copy.errorBoundaryReload}
                </button>
                <a
                  href={homeHref}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                >
                  {copy.errorBoundaryHome}
                </a>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4" role="alert">
          <div className="max-w-md w-full bg-gray-800 rounded-lg p-6 text-center">
            <div className="text-red-600 text-5xl mb-4">⚠️</div>
            <h2 className="text-2xl font-bold text-white mb-2">
              {copy.errorBoundaryTitle}
            </h2>
            <p className="text-gray-300 mb-4">
              {copy.errorBoundaryDesc}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="bg-white text-gray-900 px-6 py-2 rounded-lg font-medium hover:bg-gray-100 transition-colors"
            >
              {copy.errorBoundaryReload}
            </button>
            {import.meta.env.DEV && this.state.error && (
              <details className="mt-4 text-left">
                <summary className="text-gray-400 cursor-pointer">
                  {copy.errorBoundaryDetails}
                </summary>
                <pre className="mt-2 text-xs text-red-400 overflow-auto p-2 bg-gray-900 rounded">
                  {this.state.error.toString()}
                </pre>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export type ErrorBoundaryWrappedComponent<P extends object> = ((props: P) => ReactElement) & {
  displayName?: string;
};

export function withErrorBoundary<P extends object>(
  WrappedComponent: ComponentType<P>,
  options?: {
    surface?: string;
    variant?: 'dark' | 'light';
    homeHref?: string;
    fallback?: ReactNode;
  },
): ErrorBoundaryWrappedComponent<P> {
  const WithErrorBoundary: ErrorBoundaryWrappedComponent<P> = (props: P): ReactElement => (
    <ErrorBoundary
      surface={options?.surface}
      variant={options?.variant}
      homeHref={options?.homeHref}
      fallback={options?.fallback}
    >
      {createElement(WrappedComponent, props as Attributes & P)}
    </ErrorBoundary>
  );

  WithErrorBoundary.displayName = `WithErrorBoundary(${WrappedComponent.displayName ?? WrappedComponent.name ?? 'Component'})`;
  return WithErrorBoundary;
}
