'use client';

import { Component, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import { logger } from '@autamedica/shared';
import { captureSentryException } from '@/lib/observability/sentry';
import { getClientI18n, resolveClientLocale } from '@/i18n/index';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Error Boundary para capturar errores de runtime en la aplicación
 * Previene que la app completa se rompa por errores en componentes individuales
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    captureSentryException(error, {
      layer: 'ui',
      surface: 'patients/ErrorBoundary',
      owner: 'Clinical Web',
      context: {
        componentStack: errorInfo.componentStack,
      },
      tags: {
        portal: 'patient',
      },
    });

    // Log error to monitoring service
    logger.error('ErrorBoundary caught an error:', error, {
      componentStack: errorInfo.componentStack,
    });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleGoHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      // Custom fallback UI provided by parent
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const copy = getClientI18n(resolveClientLocale()).dict.patientPortal.call;

      // Default error UI
      return (
        <div className="min-h-screen flex items-center justify-center bg-ivory-base p-4">
          <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-6 space-y-4">
            {/* Icon */}
            <div className="flex justify-center">
              <div className="bg-red-100 rounded-full p-3">
                <AlertTriangle className="h-8 w-8 text-red-600" />
              </div>
            </div>

            {/* Title */}
            <div className="text-center">
              <h2 className="text-xl font-bold text-stone-900">
                {copy.errorBoundaryTitle}
              </h2>
              <p className="mt-2 text-sm text-stone-600">
                {copy.errorBoundaryDesc}
              </p>
            </div>

            {/* Error details (only in development) */}
            {import.meta.env.DEV && this.state.error && (
              <div className="bg-stone-100 rounded-lg p-4 overflow-auto max-h-32">
                <p className="text-xs font-mono text-stone-700 break-all">
                  {this.state.error.message}
                </p>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={this.handleReset}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-stone-800 text-white rounded-lg hover:bg-stone-900 transition-colors"
              >
                <RefreshCw className="h-4 w-4" />
                {copy.errorBoundaryRetry}
              </button>
              <button
                onClick={this.handleGoHome}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-stone-100 text-stone-700 rounded-lg hover:bg-stone-200 transition-colors"
              >
                <Home className="h-4 w-4" />
                {copy.errorBoundaryHome}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
