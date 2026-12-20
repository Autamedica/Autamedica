import * as Sentry from '@sentry/astro';
import { getBaseSentryConfig } from './sentry.shared.config.js';

const SERVER_INIT_KEY = '__autamedica_sentry_server_init__';
const registry = globalThis;
const baseConfig = getBaseSentryConfig('server');

if (baseConfig.dsn && !registry[SERVER_INIT_KEY]) {
  try {
    Sentry.init({
      ...baseConfig,
    });
    registry[SERVER_INIT_KEY] = true;
  } catch {
    // Server must continue operating if Sentry initialization fails.
  }
}
