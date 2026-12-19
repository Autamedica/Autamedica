import * as Sentry from '@sentry/astro';
import { getBaseSentryConfig } from './sentry.shared.config.js';

const SERVER_INIT_KEY = '__autamedica_sentry_server_init__';
const registry = globalThis;
const baseConfig = getBaseSentryConfig('server');

if (baseConfig.dsn && !registry[SERVER_INIT_KEY]) {
  registry[SERVER_INIT_KEY] = true;
  Sentry.init({
    ...baseConfig,
  });
}
