import * as Sentry from '@sentry/astro'
import { registerLogReporter, type LogEntry } from '@autamedica/shared'
import {
  getRuntimeEnvValue,
  isSentryDisabled,
  resolvePublicSentryDsn,
  resolveSentryEnvironment,
  resolveSentryRelease,
} from '@/lib/runtime-env'

type RuntimeEnvRecord = Record<string, unknown> | null | undefined

export interface SentryPageContext {
  route?: string
  role?: string
  environment?: string
  release?: string
  layout?: string
}

interface CaptureMeta {
  runtimeEnv?: RuntimeEnvRecord
  layer?: string
  surface: string
  owner?: string
  tags?: Record<string, string | number | boolean | null | undefined>
  context?: Record<string, unknown>
  fingerprint?: string[]
}

const BLOCKED_FIELD_NAMES = new Set([
  'authorization',
  'cpf',
  'cuil',
  'patient_id',
  'patientid',
  'doctor_id',
  'doctorid',
  'user_id',
  'userid',
  'prescription_id',
  'prescriptionid',
  'dispatch_id',
  'dispatchid',
  'order_id',
  'orderid',
  'token',
  'token_hash',
  'access_token',
  'refresh_token',
  'id_token',
  'otp',
  'otp_hash',
  'recovery_token',
  'password',
  'api-key',
  'secret-key',
  'data_nascimento',
  'set-cookie',
  'cookie',
  'cookies',
  'body',
  'payload',
  'headers',
  'state',
  'clinical_data',
  'message',
  'notes',
  'details',
  'metadata',
  'description',
  'anamnesis',
  'chat',
  'patient_name',
  'first_name',
  'last_name',
  'full_name',
  'email',
  'phone',
  'telephone',
  'whatsapp',
  'document',
  'dni',
  'address',
  'birth_date',
  'date_of_birth',
  'pdf',
  'qr',
  'qrtoken',
  'qr_token',
  'signed_pdf_url',
  'file_url',
  'sha256',
  'reference',
  'verification_code',
  'access_code',
])

const CLIENT_INIT_KEY = '__autamedica_sentry_client_init__'
const SERVER_INIT_KEY = '__autamedica_sentry_server_init__'
const LOGGER_BRIDGE_KEY = '__AUTAMEDICA_SENTRY_LOGGER_BRIDGE__'
const CLIENT_LISTENERS_KEY = '__autamedica_sentry_client_listeners__'
const REPORTED_ERRORS_KEY = Symbol.for('autamedica.sentry.reportedErrors')

const CHUNK_RELOAD_FLAG = '__autamedica_chunk_reload__'
const CHUNK_ERROR_PATTERNS = [
  'Failed to fetch dynamically imported module',
  'Importing a module script failed',
  'error loading dynamically imported module',
  'Unable to preload CSS',
]

const GENERIC_ROLE_ALLOWLIST = new Set([
  'patient',
  'doctor',
  'pharmacist',
  'company',
  'admin',
  'guest',
  'anonymous',
])

const ROLE_NORMALIZATION_MAP: Record<string, string> = {
  patient: 'patient',
  doctor: 'doctor',
  pharmacist: 'pharmacist',
  company: 'company',
  company_admin: 'company',
  admin: 'admin',
  organization_admin: 'admin',
  platform_admin: 'admin',
  guest: 'guest',
  anonymous: 'anonymous',
}

const TRACE_PROPAGATION_TARGETS: Array<string | RegExp> = [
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
  'https://farmacia.autamedica.com',
  'https://admin.autamedica.com',
]

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readStringValue(source: RuntimeEnvRecord, key: string): string | undefined {
  const value = source?.[key]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function getGlobalRegistry(): Record<string | symbol, unknown> {
  return globalThis as unknown as Record<string | symbol, unknown>
}

function getReportedErrorsRegistry(): WeakSet<object> {
  const registry = getGlobalRegistry()
  if (!(registry[REPORTED_ERRORS_KEY] instanceof WeakSet)) {
    registry[REPORTED_ERRORS_KEY] = new WeakSet<object>()
  }
  return registry[REPORTED_ERRORS_KEY] as WeakSet<object>
}

export function markErrorReported(error: unknown): boolean {
  if (error === null || typeof error !== 'object') {
    return true
  }
  const reported = getReportedErrorsRegistry()
  if (reported.has(error)) {
    return false
  }
  reported.add(error)
  return true
}

function isSentryClientActive(): boolean {
  try {
    const sdk = Sentry as unknown as { getClient?: () => unknown }
    return typeof sdk.getClient === 'function' && Boolean(sdk.getClient())
  } catch {
    return false
  }
}

function getSentryDsn(runtimeEnv?: RuntimeEnvRecord): string | undefined {
  if (isSentryDisabled(runtimeEnv)) {
    return undefined
  }
  return (
    readStringValue(runtimeEnv, 'PUBLIC_SENTRY_DSN') ??
    (typeof window !== 'undefined' ? window.__ENV?.PUBLIC_SENTRY_DSN : undefined) ??
    getRuntimeEnvValue('PUBLIC_SENTRY_DSN') ??
    resolvePublicSentryDsn(runtimeEnv)
  )
}

const SENSITIVE_AUTH_QUERY_KEY =
  /^(?:code|token|token_hash|access_token|refresh_token|id_token|otp|otp_hash|recovery_token|password|secret|api[_-]?key|cpf|dni|cuil|email|phone|telephone|whatsapp|name|patient_name|qr_token|qrtoken|sha256|reference|verification_code|access_code|(?:patient|doctor|user|prescription|dispatch|order)[_-]?id)$/i
const SENSITIVE_AUTH_PATH = /\/auth\/reset-password\/?$/i

const CALL_LITERAL_SEGMENTS = new Set(['index', 'join', 'guest', 'respond', 'start'])
const PATIENT_LITERAL_SEGMENTS = new Set([
  'adverse-events',
  'anamnesis',
  'appointments',
  'archived-documents',
  'call',
  'calls',
  'care-country',
  'clinical-closure',
  'clinical-state',
  'cloudflare-calls',
  'community',
  'consent',
  'continuity',
  'conversation-events',
  'conversation-sessions',
  'dashboard',
  'diagnostic-studies',
  'doctors',
  'eventual',
  'identity',
  'index',
  'medical-history',
  'medical-orders',
  'names',
  'notification-preferences',
  'notifications',
  'prescriptions',
  'preventive-health',
  'profile',
  'psychiatry',
  'psychiatry-intake',
  'psychiatry-tdah',
  'reports',
  'reproductive-health',
  'reserva-saude',
  'reviews',
  'screenings',
  'settings',
  'test-camera',
  'turn-credentials',
  'wallet',
])
const FARMACIA_LITERAL_SEGMENTS = new Set(['index', 'on-demand', 'pago', 'solicitar'])
const DOCUMENTOS_LITERAL_SEGMENTS = new Set(['archivar', 'index'])
const VERIFY_LITERAL_SEGMENTS = new Set(['documentos', 'index'])

function redactRouteSegment(segment: string, previousSegment?: string): string {
  if (!segment) return segment

  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment) ||
    /^(?:\d{3,15}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(segment) ||
    /^DOC-[A-Fa-f0-9]{16,}$/i.test(segment) ||
    /^(?:AR|BR)-CERT-[A-F0-9-]+$/i.test(segment)
  ) {
    return ':id'
  }

  if (previousSegment === 'call' || previousSegment === 'join') {
    return CALL_LITERAL_SEGMENTS.has(segment) ? segment : ':roomId'
  }
  if (previousSegment === 'patients' && !PATIENT_LITERAL_SEGMENTS.has(segment)) {
    return ':patientId'
  }
  if (previousSegment === 'farmacia' && !FARMACIA_LITERAL_SEGMENTS.has(segment)) {
    return ':pharmacyId'
  }
  if (previousSegment === 'documentos' && !DOCUMENTOS_LITERAL_SEGMENTS.has(segment)) {
    return ':reference'
  }
  if (previousSegment === 'verify' && !VERIFY_LITERAL_SEGMENTS.has(segment)) {
    return ':cuir'
  }
  if (previousSegment === 'j' && segment !== 'index') {
    return ':code'
  }

  return segment
}

/**
 * Normalizes a route path for Sentry tags/context:
 * removes query strings, fragments, and patient/document/session identifiers.
 */
export function normalizeSentryRoute(rawRoute?: string | null): string {
  if (!rawRoute || typeof rawRoute !== 'string') {
    return '/'
  }

  let pathname = rawRoute.trim()
  try {
    if (/^https?:\/\//i.test(pathname)) {
      pathname = new URL(pathname).pathname
    }
  } catch {
    // Fall back to string splitting below.
  }

  pathname = pathname.split('?')[0]?.split('#')[0] ?? '/'
  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`
  }

  const rawSegments = pathname.split('/').filter(Boolean)
  if (rawSegments.length === 0) {
    return '/'
  }

  const sanitizedSegments = rawSegments.map((segment, index) =>
    redactRouteSegment(segment, rawSegments[index - 1]),
  )

  return `/${sanitizedSegments.join('/')}`
}

/**
 * Resolves a safe generic role label without exposing user IDs or PII.
 */
export function resolveGenericRole(input?: {
  session?: {
    user?: {
      app_metadata?: Record<string, unknown>
      user_metadata?: Record<string, unknown>
    }
  } | null
  pathname?: string
  role?: unknown
}): string {
  const candidates = [
    input?.role,
    input?.session?.user?.app_metadata?.role,
    input?.session?.user?.user_metadata?.role,
  ]

  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const normalized = ROLE_NORMALIZATION_MAP[candidate.trim().toLowerCase()]
      if (normalized && GENERIC_ROLE_ALLOWLIST.has(normalized)) {
        return normalized
      }
    }
  }

  const path = normalizeSentryRoute(input?.pathname)
  if (path.startsWith('/doctors')) return 'doctor'
  if (path.startsWith('/patients')) return 'patient'
  if (path.startsWith('/admin')) return 'admin'
  if (path.startsWith('/companies')) return 'company'
  if (path.startsWith('/pharmacy')) return 'pharmacist'
  if (path.startsWith('/call/join') || path.startsWith('/farmacia')) return 'guest'
  return 'anonymous'
}

function redactSensitiveUrl(value: string): string {
  try {
    const url = new URL(value)
    url.pathname = url.pathname
      .split('/')
      .map((segment) => {
        const identifierSegment =
          /^(?:\d{3,15}|\d{3}\.\d{3}\.\d{3}-\d{2}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}|DOC-[A-Fa-f0-9]{16,}|(?:AR|BR)-CERT-[A-F0-9-]+)$/i
        return identifierSegment.test(segment) ? '[Redacted]' : segment
      })
      .join('/')

    if (SENSITIVE_AUTH_PATH.test(url.pathname)) {
      // Reset links may contain single-use OTP hashes or PKCE codes.
      // Keep only the origin and path in telemetry.
      return url.origin + url.pathname
    }

    for (const key of Array.from(url.searchParams.keys())) {
      if (SENSITIVE_AUTH_QUERY_KEY.test(key) || /(?:token|secret|password|email|phone|dni|cpf|cuil)/i.test(key)) {
        url.searchParams.set(key, '[Redacted]')
      }
    }

    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''))
    if (
      Array.from(hashParams.keys()).some(
        (key) => SENSITIVE_AUTH_QUERY_KEY.test(key) || /(?:token|secret|password|email|phone|dni|cpf|cuil)/i.test(key),
      )
    ) {
      url.hash = ''
    }

    return url.toString()
  } catch {
    return value.replace(
      /([?&#](?:code|token(?:_hash)?|access_token|refresh_token|id_token|otp(?:_hash)?|recovery_token|password|secret|api[_-]?key|email|phone|dni|cpf|cuil|sha256|reference)=)[^&#\s"'<>]*/gi,
      '$1[Redacted]',
    )
  }
}

function redactMemedText(value: string): string {
  return value
    .replace(/https?:\/\/(?:[a-z0-9-]+\.)*memed\.com\.br[^\s"'<>]*/gi, '[Memed URL redacted]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[Redacted]')
    .replace(
      /((?:[?&#]|^)(?:api[-_]?key|secret[-_]?key|token|token_hash|access_token|refresh_token|id_token|code|otp|otp_hash|recovery_token|password|secret|email|phone|dni|cpf|cuil|qr_token|qrtoken|sha256|reference)=)[^&#\s"'<>]*/gi,
      '$1[Redacted]',
    )
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[Email redacted]')
    .replace(/(?<!\d)(?:\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{7,15})(?!\d)/g, '[Identifier redacted]')
}

function redactTelemetry(value: unknown): unknown {
  return sanitizeValue(value)
}

function truncate(value: string, max = 240): string {
  if (value.length <= max) {
    return value
  }

  return `${value.slice(0, max)}...[truncated]`
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 8) {
    return '[TruncatedDepth]'
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: truncate(redactMemedText(value.message)),
      stack: value.stack ? truncate(redactMemedText(value.stack), 1000) : undefined,
    }
  }

  if (typeof value === 'string') {
    return truncate(redactMemedText(value))
  }

  if (
    value === null ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'undefined'
  ) {
    return value
  }

  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeValue(item, depth + 1))
  }

  if (!isPlainObject(value)) {
    return String(value)
  }

  const sanitized: Record<string, unknown> = {}

  for (const [key, nestedValue] of Object.entries(value)) {
    const normalizedKey = key.toLowerCase()
    sanitized[key] = BLOCKED_FIELD_NAMES.has(normalizedKey)
      ? '[Redacted]'
      : sanitizeValue(nestedValue, depth + 1)
  }

  return sanitized
}

function sanitizeEvent<T>(event: T): T {
  if (!event || typeof event !== 'object') {
    return event
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Sentry event structure requires dynamic property access for sanitization
  const mutableEvent = event as Record<string, any>

  if (typeof mutableEvent.request?.url === 'string') {
    mutableEvent.request.url = redactSensitiveUrl(mutableEvent.request.url)
  }
  if (typeof mutableEvent.request?.query_string === 'string') {
    mutableEvent.request.query_string = redactMemedText(mutableEvent.request.query_string)
  } else if (isPlainObject(mutableEvent.request?.query_string)) {
    mutableEvent.request.query_string = sanitizeValue(mutableEvent.request.query_string)
  }
  if (Array.isArray(mutableEvent.spans)) {
    mutableEvent.spans = mutableEvent.spans.map((span: Record<string, unknown>) => redactTelemetry(span))
  }
  if (mutableEvent.exception) mutableEvent.exception = redactTelemetry(mutableEvent.exception)
  if (mutableEvent.request) {
    delete mutableEvent.request.data
    delete mutableEvent.request.cookies

    if (isPlainObject(mutableEvent.request.headers)) {
      delete mutableEvent.request.headers.Authorization
      delete mutableEvent.request.headers.authorization
      delete mutableEvent.request.headers.Cookie
      delete mutableEvent.request.headers.cookie
      delete mutableEvent.request.headers['Set-Cookie']
      delete mutableEvent.request.headers['set-cookie']
      for (const key of Object.keys(mutableEvent.request.headers)) {
        if (/^(?:x-api-key|api-key|apikey|x-auth-token|x-issuance-proof|x-issuer-grant)$/i.test(key)) {
          delete mutableEvent.request.headers[key]
        }
      }
    }
  }

  if (mutableEvent.user) {
    delete mutableEvent.user.email
    delete mutableEvent.user.username
    delete mutableEvent.user.ip_address
    delete mutableEvent.user.ip
    delete mutableEvent.user.id
    delete mutableEvent.user.name
    delete mutableEvent.user.phone
    delete mutableEvent.user.geo
    delete mutableEvent.user.segment
  }

  if (typeof mutableEvent.message === 'string') mutableEvent.message = redactMemedText(mutableEvent.message)
  if (typeof mutableEvent.transaction === 'string') {
    mutableEvent.transaction = normalizeSentryRoute(mutableEvent.transaction)
  }
  if (mutableEvent.tags) mutableEvent.tags = sanitizeValue(mutableEvent.tags)
  if (mutableEvent.logentry) mutableEvent.logentry = sanitizeValue(mutableEvent.logentry)

  if (mutableEvent.extra) {
    mutableEvent.extra = sanitizeValue(mutableEvent.extra)
  }

  if (mutableEvent.contexts) {
    mutableEvent.contexts = sanitizeValue(mutableEvent.contexts)
  }

  if (Array.isArray(mutableEvent.breadcrumbs)) {
    mutableEvent.breadcrumbs = mutableEvent.breadcrumbs.map((breadcrumb: Record<string, unknown>) =>
      sanitizeValue(breadcrumb),
    )
  }

  return mutableEvent as T
}

function ensureError(error: unknown, fallbackMessage: string): Error {
  if (error instanceof Error) {
    return error
  }

  if (isPlainObject(error)) {
    const message = typeof error.message === 'string' ? error.message : fallbackMessage
    const normalized = new Error(message)
    if (typeof error.stack === 'string') {
      normalized.stack = error.stack
    }
    return normalized
  }

  return new Error(typeof error === 'string' ? error : fallbackMessage)
}

function extractErrorFromLogEntry(entry: LogEntry): Error | null {
  for (const arg of entry.extraArgs) {
    if (arg instanceof Error) {
      return arg
    }

    if (isPlainObject(arg) && arg.error instanceof Error) {
      return arg.error
    }
  }

  if (isPlainObject(entry.payload) && typeof entry.payload.error === 'string') {
    return new Error(entry.payload.error)
  }

  return null
}

function setScopeMetadata(
  scope: {
    setTag: (key: string, value: string) => void
    setContext: (name: string, context: Record<string, unknown>) => void
    setFingerprint: (fingerprint: string[]) => void
  },
  meta: CaptureMeta,
): void {
  scope.setTag('surface', meta.surface)

  if (meta.layer) {
    scope.setTag('layer', meta.layer)
  }

  if (meta.owner) {
    scope.setTag('owner', meta.owner)
  }

  if (typeof window !== 'undefined') {
    const currentContext = resolveClientPageContext()
    scope.setTag('route', currentContext.route)
    scope.setTag('role', currentContext.role)
    if (currentContext.layout) {
      scope.setTag('layout', currentContext.layout)
    }
  }

  if (meta.tags) {
    for (const [key, value] of Object.entries(meta.tags)) {
      const normalizedKey = key.toLowerCase().replace(/[-_.]/g, '')
      if (
        value !== null &&
        typeof value !== 'undefined' &&
        !BLOCKED_FIELD_NAMES.has(key.toLowerCase()) &&
        !BLOCKED_FIELD_NAMES.has(normalizedKey)
      ) {
        scope.setTag(key, redactMemedText(String(value)).slice(0, 120))
      }
    }
  }

  if (meta.context) {
    scope.setContext('autamedica', sanitizeValue(meta.context) as Record<string, unknown>)
  }

  if (meta.fingerprint && meta.fingerprint.length > 0) {
    scope.setFingerprint(meta.fingerprint)
  }
}

function resolveClientPageContext(override?: SentryPageContext): {
  route: string
  role: string
  layout?: string
  environment?: string
  release?: string
} {
  const windowContext = typeof window !== 'undefined' ? window.__SENTRY_CONTEXT : undefined
  const pathname =
    override?.route ??
    windowContext?.route ??
    (typeof window !== 'undefined' ? window.location.pathname : '/')
  const route = normalizeSentryRoute(pathname)
  const role = resolveGenericRole({
    role: override?.role ?? windowContext?.role,
    pathname: route,
  })
  const layout = override?.layout ?? windowContext?.layout
  const environment = override?.environment ?? windowContext?.environment
  const release = override?.release ?? windowContext?.release

  return { route, role, layout, environment, release }
}

export function applySentryPageContext(pageContext?: SentryPageContext): void {
  try {
    const sdk = Sentry as unknown as {
      setTag?: (key: string, value: string) => void
      setContext?: (name: string, context: Record<string, unknown>) => void
    }
    const resolved =
      typeof window !== 'undefined'
        ? resolveClientPageContext(pageContext)
        : {
            route: normalizeSentryRoute(pageContext?.route),
            role: resolveGenericRole({ role: pageContext?.role, pathname: pageContext?.route }),
            layout: pageContext?.layout,
            environment: pageContext?.environment,
            release: pageContext?.release,
          }

    sdk.setTag?.('route', resolved.route)
    sdk.setTag?.('role', resolved.role)
    if (resolved.layout) {
      sdk.setTag?.('layout', resolved.layout)
    }
    sdk.setContext?.('autamedica_route', {
      route: resolved.route,
      role: resolved.role,
      ...(resolved.layout ? { layout: resolved.layout } : {}),
      ...(resolved.environment ? { environment: resolved.environment } : {}),
      ...(resolved.release ? { release: resolved.release } : {}),
    })
  } catch {
    // Telemetry context failures must never impact application execution.
  }
}

function ensureLoggerBridge(): void {
  const registry = getGlobalRegistry()
  if (registry[LOGGER_BRIDGE_KEY]) {
    return
  }

  registerLogReporter((entry) => {
    if (entry.level !== 'error') {
      return
    }

    const error = extractErrorFromLogEntry(entry)
    if (error && !markErrorReported(error)) {
      return
    }

    try {
      Sentry.withScope((scope) => {
        scope.setTag('logger_level', entry.level)
        scope.setTag('runtime', typeof window === 'undefined' ? 'server' : 'client')
        scope.setContext('logger', {
          message: entry.message,
          ...(entry.context ? { context: sanitizeValue(entry.context) } : {}),
          ...(entry.payload ? { payload: sanitizeValue(entry.payload) } : {}),
          ...(entry.extraArgs.length > 0 ? { extraArgs: sanitizeValue(entry.extraArgs) } : {}),
        })

        if (error) {
          Sentry.captureException(error)
        } else {
          Sentry.captureMessage(entry.message, 'error')
        }
      })
    } catch {
      // Never let Sentry transport errors break logging.
    }
  })

  registry[LOGGER_BRIDGE_KEY] = true
}

function buildRuntimeSentryOptions(
  runtime: 'client' | 'server',
  dsn: string,
  runtimeEnv?: RuntimeEnvRecord,
) {
  const environmentName = resolveSentryEnvironment(runtimeEnv)
  const release = resolveSentryRelease(runtimeEnv)
  const tracesSampleRate = environmentName === 'development' ? 1.0 : 0.1
  const sdk = Sentry as unknown as {
    browserTracingIntegration?: () => unknown
  }

  return {
    dsn,
    environment: `${runtime}-${environmentName}`,
    ...(release ? { release } : {}),
    sendDefaultPii: false,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    enableLogs: true,
    tracesSampleRate,
    ...(runtime === 'client' && typeof sdk.browserTracingIntegration === 'function'
      ? {
          integrations: [sdk.browserTracingIntegration()],
          tracePropagationTargets: TRACE_PROPAGATION_TARGETS,
        }
      : {}),
    beforeBreadcrumb(breadcrumb: unknown) {
      return sanitizeValue(breadcrumb)
    },
    beforeSendSpan(span: unknown) {
      return sanitizeValue(span)
    },
    beforeSendTransaction(event: unknown) {
      return sanitizeEvent(event)
    },
    beforeSendLog(log: unknown) {
      return sanitizeValue(log)
    },
    beforeSend(event: unknown) {
      return sanitizeEvent(event)
    },
  }
}

export function initClientSentry(
  runtimeEnv?: RuntimeEnvRecord,
  pageContext?: SentryPageContext,
): void {
  if (typeof window === 'undefined') {
    return
  }

  const effectiveEnv = runtimeEnv ?? window.__ENV
  if (isSentryDisabled(effectiveEnv)) {
    return
  }

  const registry = getGlobalRegistry()
  if (!registry[CLIENT_INIT_KEY] && !isSentryClientActive()) {
    const dsn = getSentryDsn(effectiveEnv)
    if (!dsn) {
      return
    }

    try {
      const options = buildRuntimeSentryOptions('client', dsn, effectiveEnv)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- @sentry/astro init options vary slightly across browser/server bundles
      Sentry.init(options as any)
      registry[CLIENT_INIT_KEY] = true
    } catch {
      // App must continue working if Sentry SDK fails or is blocked.
      return
    }
  } else {
    registry[CLIENT_INIT_KEY] = true
  }

  ensureLoggerBridge()
  applySentryPageContext(pageContext)
}

export function initServerSentry(
  runtimeEnv?: RuntimeEnvRecord,
  pageContext?: SentryPageContext,
): void {
  if (typeof window !== 'undefined') {
    return
  }

  if (isSentryDisabled(runtimeEnv)) {
    return
  }

  const registry = getGlobalRegistry()
  if (!registry[SERVER_INIT_KEY] && !isSentryClientActive()) {
    const dsn = getSentryDsn(runtimeEnv)
    if (!dsn) {
      return
    }

    try {
      const options = buildRuntimeSentryOptions('server', dsn, runtimeEnv)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- @sentry/astro init options vary slightly across browser/server bundles
      Sentry.init(options as any)
      registry[SERVER_INIT_KEY] = true
    } catch {
      return
    }
  } else {
    registry[SERVER_INIT_KEY] = true
  }

  ensureLoggerBridge()
  if (pageContext) {
    applySentryPageContext(pageContext)
  }
}

function isChunkLoadError(message: unknown): boolean {
  if (typeof message !== 'string') return false
  return CHUNK_ERROR_PATTERNS.some((pattern) => message.includes(pattern))
}

function handleStaleChunk(): void {
  if (typeof window === 'undefined') return

  let alreadyReloaded = false
  try {
    alreadyReloaded = window.sessionStorage.getItem(CHUNK_RELOAD_FLAG) === '1'
  } catch {
    // sessionStorage may fail in private browsing; proceed with best effort.
  }

  if (alreadyReloaded) return

  try {
    window.sessionStorage.setItem(CHUNK_RELOAD_FLAG, '1')
  } catch {
    // Ignore storage restriction.
  }

  window.setTimeout(() => {
    window.location.reload()
  }, 150)
}

export function installClientErrorListeners(defaultContext?: SentryPageContext): void {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.sessionStorage.removeItem(CHUNK_RELOAD_FLAG)
  } catch {
    // Ignore storage restriction.
  }

  const registry = getGlobalRegistry()
  if (registry[CLIENT_LISTENERS_KEY]) {
    return
  }
  registry[CLIENT_LISTENERS_KEY] = true

  window.addEventListener('error', (event: ErrorEvent) => {
    const message = event.message || event.error?.message || ''
    if (isChunkLoadError(message)) {
      handleStaleChunk()
      return
    }

    const error = event.error ?? (message ? new Error(message) : null)
    if (!error) return

    captureSentryException(error, {
      layer: 'ui',
      surface: 'window.error',
      owner: 'Web Platform',
      tags: {
        layout: defaultContext?.layout ?? window.__SENTRY_CONTEXT?.layout ?? 'unknown',
      },
    })
  })

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason
    const message =
      typeof reason === 'string'
        ? reason
        : reason?.message ?? reason?.toString?.() ?? ''

    if (isChunkLoadError(message)) {
      handleStaleChunk()
      return
    }

    captureSentryException(reason ?? new Error('Unhandled promise rejection'), {
      layer: 'ui',
      surface: 'window.unhandledrejection',
      owner: 'Web Platform',
      tags: {
        layout: defaultContext?.layout ?? window.__SENTRY_CONTEXT?.layout ?? 'unknown',
      },
    })
  })
}

export function captureSentryException(error: unknown, meta: CaptureMeta): string | undefined {
  if (typeof window === 'undefined') {
    initServerSentry(meta.runtimeEnv)
  } else {
    initClientSentry(meta.runtimeEnv)
  }

  const dsn = getSentryDsn(meta.runtimeEnv)
  if (!dsn) {
    return undefined
  }

  if (!markErrorReported(error)) {
    return undefined
  }

  try {
    return Sentry.withScope((scope) => {
      setScopeMetadata(scope, meta)
      return Sentry.captureException(ensureError(error, meta.surface))
    })
  } catch {
    return undefined
  }
}

export { sanitizeEvent }
