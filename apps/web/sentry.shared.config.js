const BLOCKED_FIELD_NAMES = new Set([
  'authorization', 'cookie', 'cookies', 'setcookie', 'proxyauthorization',
  'body', 'payload', 'headers', 'state', 'clinicaldata', 'notes', 'details',
  'metadata', 'anamnesis', 'chat', 'username', 'patientname', 'firstname', 'lastname',
  'fullname', 'email', 'phone', 'telephone', 'whatsapp', 'document', 'dni', 'cpf', 'cuil', 'address',
  'birthdate', 'dateofbirth', 'datanascimento', 'pdf', 'qr', 'qrtoken', 'signedpdfurl',
  'fileurl', 'patientid', 'doctorid', 'userid', 'prescriptionid', 'dispatchid',
  'orderid', 'accesstoken', 'refreshtoken', 'idtoken', 'tokenhash',
  'recoverytoken', 'otp', 'otphash', 'password', 'apikey', 'secretkey', 'secret',
  'sha256', 'reference', 'verificationcode', 'accesscode',
]);

const DISPATCHED_ERRORS_KEY = Symbol.for('autamedica.sentry.dispatchedErrors');

function markErrorDispatched(error) {
  if (error === null || typeof error !== 'object') {
    return true;
  }
  const registry = globalThis;
  if (!(registry[DISPATCHED_ERRORS_KEY] instanceof WeakSet)) {
    registry[DISPATCHED_ERRORS_KEY] = new WeakSet();
  }
  const dispatched = registry[DISPATCHED_ERRORS_KEY];
  if (dispatched.has(error)) {
    return false;
  }
  dispatched.add(error);
  return true;
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBlockedFieldName(key) {
  const normalized = key.toLowerCase().replace(/[_.-]/g, '');
  return BLOCKED_FIELD_NAMES.has(normalized) ||
    /^(?:patient|doctor|user|prescription|dispatch|order)id$/.test(normalized);
}

const SENSITIVE_QUERY_PARAM =
  /^(?:code|token|token_hash|access_token|refresh_token|id_token|otp|otp_hash|recovery_token|password|secret|api[_-]?key|secret[_-]?key|cpf|dni|cuil|email|phone|telephone|whatsapp|name|patient_name|qr_token|qrtoken|sha256|reference|verification_code|access_code|(?:patient|doctor|user|prescription|dispatch|order)[_-]?id)$/i;
const SENSITIVE_AUTH_PATH = /\/auth\/reset-password\/?$/i;
const IDENTIFIER_PATH_SEGMENT =
  /^(?:\d{3,15}|\d{3}\.\d{3}\.\d{3}-\d{2}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}|DOC-[A-Fa-f0-9]{16,}|(?:AR|BR)-CERT-[A-F0-9-]+)$/i;

function sanitizeUrlString(rawUrl) {
  if (/^https?:\/\/(?:[a-z0-9-]+\.)*memed\.com\.br/i.test(rawUrl)) {
    return '[Memed URL redacted]';
  }
  try {
    const parsed = new URL(rawUrl);
    parsed.pathname = parsed.pathname
      .split('/')
      .map((segment) => (IDENTIFIER_PATH_SEGMENT.test(segment) ? '[Redacted]' : segment))
      .join('/');

    if (SENSITIVE_AUTH_PATH.test(parsed.pathname)) {
      return parsed.origin + parsed.pathname;
    }

    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_PARAM.test(key) || /(?:token|secret|password|email|phone|dni|cpf|cuil)/i.test(key)) {
        parsed.searchParams.set(key, '[Redacted]');
      }
    }

    const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    if (
      Array.from(hashParams.keys()).some(
        (key) => SENSITIVE_QUERY_PARAM.test(key) || /(?:token|secret|password|email|phone|dni|cpf|cuil)/i.test(key),
      )
    ) {
      parsed.hash = '';
    }

    return parsed.toString().replace(/%5BRedacted%5D/gi, '[Redacted]');
  } catch {
    return rawUrl;
  }
}

function redactSensitiveText(value) {
  return value
    .replace(/https?:\/\/(?:[a-z0-9-]+\.)*memed\.com\.br[^\s"'<>]*/gi, '[Memed URL redacted]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, (match) => sanitizeUrlString(match))
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[Redacted]')
    .replace(/(?<![a-z0-9_])((?:api[-_]?key|secret[-_]?key|access_token|refresh_token|id_token|token_hash|recovery_token|otp_hash|otp|token|password|secret|email|phone|dni|cpf|cuil|qr_token|qrtoken|sha256|reference|code)=)[^&#\s"'<>]+/gi, '$1[Redacted]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[Email redacted]')
    .replace(/(?<!\d)(?:\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{7,15})(?!\d)/g, '[Identifier redacted]')
    .replace(/\b(?:[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}|DOC-[A-Fa-f0-9]{16,}|(?:AR|BR)-CERT-[A-F0-9-]+)\b/gi, '[Identifier redacted]');
}

function truncate(value, max = 240) {
  return value.length > max ? value.slice(0, max) + '...[truncated]' : value;
}

function sanitizeValue(value, depth = 0) {
  if (depth > 8) return '[TruncatedDepth]';

  if (value instanceof Error) {
    return {
      name: value.name,
      message: truncate(redactSensitiveText(value.message)),
      stack: value.stack ? truncate(redactSensitiveText(value.stack), 1000) : undefined,
    };
  }

  if (value === null || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'undefined') {
    return value;
  }

  if (typeof value === 'string') return truncate(redactSensitiveText(value));
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  if (!isPlainObject(value)) return String(value);

  const sanitized = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    sanitized[key] = isBlockedFieldName(key) ? '[Redacted]' : sanitizeValue(nestedValue, depth + 1);
  }
  return sanitized;
}

function sanitizeHeaders(headers) {
  if (!isPlainObject(headers)) return headers;
  for (const key of Object.keys(headers)) {
    const normalized = key.toLowerCase().replace(/[_-]/g, '');
    if (['authorization', 'cookie', 'cookies', 'setcookie', 'proxyauthorization', 'apikey', 'xapikey', 'xauthtoken', 'xissuanceproof', 'xissuergrant'].includes(normalized)) {
      delete headers[key];
    }
  }
  return headers;
}

export function sanitizeSentryEvent(event) {
  if (!event || typeof event !== 'object') return event;

  if (typeof event.message === 'string') event.message = redactSensitiveText(event.message);
  if (typeof event.transaction === 'string') event.transaction = redactSensitiveText(event.transaction);

  if (event.request) {
    if (typeof event.request.url === 'string') event.request.url = redactSensitiveText(event.request.url);
    if (typeof event.request.query_string === 'string') event.request.query_string = redactSensitiveText(event.request.query_string);
    delete event.request.data;
    delete event.request.cookies;
    event.request.headers = sanitizeHeaders(event.request.headers);
  }

  delete event.user;

  if (event.exception) event.exception = sanitizeValue(event.exception);
  if (event.extra) event.extra = sanitizeValue(event.extra);
  if (event.contexts) event.contexts = sanitizeValue(event.contexts);
  if (event.tags) event.tags = sanitizeValue(event.tags);
  if (event.logentry) event.logentry = sanitizeValue(event.logentry);
  if (Array.isArray(event.spans)) event.spans = event.spans.map((span) => sanitizeValue(span));
  if (Array.isArray(event.breadcrumbs)) event.breadcrumbs = event.breadcrumbs.map((item) => sanitizeValue(item));

  return event;
}

export function getBaseSentryConfig(runtime) {
  const isServer = typeof process !== 'undefined';
  const nodeEnv = (isServer ? process.env.NODE_ENV : null) || 'development';
  const envName = (isServer
    ? process.env.PUBLIC_SENTRY_ENVIRONMENT ||
      process.env.SENTRY_ENVIRONMENT ||
      (process.env.CF_PAGES_BRANCH ? (process.env.CF_PAGES_BRANCH === 'main' ? 'production' : 'preview') : null)
    : null) || nodeEnv;
  const disabled = isServer &&
    ((process.env.PUBLIC_SENTRY_ENABLED || process.env.SENTRY_ENABLED || '').toLowerCase() === 'false');
  const sentryDsn = !disabled && isServer
    ? process.env.PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN || undefined
    : undefined;
  const release = isServer
    ? process.env.SENTRY_RELEASE ||
      process.env.PUBLIC_SENTRY_RELEASE ||
      process.env.CF_PAGES_COMMIT_SHA ||
      process.env.GITHUB_SHA ||
      undefined
    : undefined;

  return {
    dsn: sentryDsn,
    environment: runtime + '-' + envName,
    release,
    sendDefaultPii: false,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    enableLogs: true,
    tracesSampleRate: nodeEnv === 'development' ? 1.0 : 0.1,
    beforeBreadcrumb(breadcrumb) { return sanitizeValue(breadcrumb); },
    beforeSendSpan(span) { return sanitizeValue(span); },
    beforeSendTransaction(event) { return sanitizeSentryEvent(event); },
    beforeSendLog(log) { return sanitizeValue(log); },
    beforeSend(event, hint) {
      if (hint && hint.originalException && !markErrorDispatched(hint.originalException)) {
        return null;
      }
      return sanitizeSentryEvent(event);
    },
  };
}
