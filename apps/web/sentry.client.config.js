import * as Sentry from '@sentry/astro';
import { getBaseSentryConfig } from './sentry.shared.config.js';

const CLIENT_INIT_KEY = '__autamedica_sentry_client_init__';
const registry = globalThis;
const baseConfig = getBaseSentryConfig('client');

if (baseConfig.dsn && !registry[CLIENT_INIT_KEY]) {
  registry[CLIENT_INIT_KEY] = true;
  Sentry.init({
    ...baseConfig,
    integrations: [
      Sentry.browserTracingIntegration(),
    ],
    tracePropagationTargets: [
      /^\/api\//,
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'https://autamedica.com',
      'https://www.autamedica.com',
      'https://paciente.autamedica.com',
      'https://patients.autamedica.com',
      'https://doctor.autamedica.com',
      'https://doctors.autamedica.com',
      'https://empresa.autamedica.com',
      'https://companies.autamedica.com',
      'https://admin.autamedica.com',
    ],
  });
}
