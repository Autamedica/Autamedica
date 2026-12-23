import { initClientSentry } from './src/lib/observability/sentry';

// Runtime fallback env is injected by SentryBootstrap.astro before client scripts run.
// If unavailable during early bootstrap, initClientSentry() remains a no-op until page mount.
try {
  initClientSentry(
    typeof window !== 'undefined' ? window.__ENV : undefined,
    typeof window !== 'undefined' ? window.__SENTRY_CONTEXT : undefined,
  );
} catch {
  // App must continue operating even if Sentry is blocked or unavailable.
}
