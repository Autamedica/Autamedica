import { initClientSentry } from './src/lib/observability/sentry';

// Runtime fallback env is injected by SentryBootstrap.astro before client scripts run.
// If unavailable during early bootstrap, initClientSentry() remains a no-op until page mount.
initClientSentry(
  typeof window !== 'undefined' ? window.__ENV : undefined,
  typeof window !== 'undefined' ? window.__SENTRY_CONTEXT : undefined,
);
