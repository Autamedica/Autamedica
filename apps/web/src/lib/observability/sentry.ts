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
  'proxyauthorization',
  'cpf',
  'cuil',
  'patientid',
  'doctorid',
  'userid',
  'prescriptionid',
  'dispatchid',
  'orderid',
  'token',
  'tokenhash',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'otp',
  'otphash',
  'recoverytoken',
  'password',
  'apikey',
  'secretkey',
  'secret',
  'datanascimento',
  'setcookie',
  'cookie',
  'cookies',
  'body',
  'payload',
  'headers',
  'state',
  'clinicaldata',
  'message',
  'notes',
  'details',
  'metadata',
  'description',
  'anamnesis',
  'chat',
  'username',
  'patientname',
  'firstname',
  'lastname',
  'fullname',
  'email',
  'phone',
  'telephone',
  'whatsapp',
  'document',
  'dni',
  'address',
  'birthdate',
  'dateofbirth',
  'pdf',
  'qr',
  'qrtoken',
  'signedpdfurl',
  'fileurl',
  'sha256',
  'reference',
  'verificationcode',
  'accesscode',
])

function isBlockedFieldName(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[_.-]/g, '')
  return (
    BLOCKED_FIELD_NAMES.has(normalized) ||
    /^(?:patient|doctor|user|prescription|dispatch|order)id$/.test(normalized)
  )
}

const CLIENT_INIT_KEY = '__autamedica_sentry_client_init__'
const SERVER_INIT_KEY = '__autamedica_sentry_server_init__'
const LOGGER_BRIDGE_KEY = '__AUTAMEDICA_SENTRY_LOGGER_BRIDGE__'
const CLIENT_LISTENERS_KEY = '__autamedica_sentry_client_listeners__'
const REPORTED_ERRORS_KEY = Symbol.for('autamedica.sentry.reportedErrors')
const DISPATCHED_ERRORS_KEY = Symbol.for('autamedica.sentry.dispatchedErrors')
const STANDALONE_FALLBACK_ID = 'autamedica-standalone-error-fallback'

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
  'auditor',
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
  auditor: 'auditor',
  farmalink_auditor: 'auditor',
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

function getDispatchedErrorsRegistry(): WeakSet<object> {
  const registry = getGlobalRegistry()
  if (!(registry[DISPATCHED_ERRORS_KEY] instanceof WeakSet)) {
    registry[DISPATCHED_ERRORS_KEY] = new WeakSet<object>()
  }
  return registry[DISPATCHED_ERRORS_KEY] as WeakSet<object>
}

export function hasErrorBeenReported(error: unknown): boolean {
  if (error === null || typeof error !== 'object') {
    return false
  }
  return getReportedErrorsRegistry().has(error)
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

function markErrorDispatched(error: unknown): boolean {
  if (error === null || typeof error !== 'object') {
    return true
  }
  const dispatched = getDispatchedErrorsRegistry()
  if (dispatched.has(error)) {
    return false
  }
  dispatched.add(error)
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
const NORMALIZED_ROUTE_PLACEHOLDERS = new Set([
  ':id',
  ':roomId',
  ':patientId',
  ':pharmacyId',
  ':reference',
  ':cuir',
  ':code',
])

function redactRouteSegment(segment: string, previousSegment?: string): string {
  if (!segment || NORMALIZED_ROUTE_PLACEHOLDERS.has(segment)) return segment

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
  if (path.startsWith('/farmalink-auditor')) return 'auditor'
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

    return url.toString().replace(/%5BRedacted%5D/gi, '[Redacted]')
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
    .replace(/https?:\/\/[^\s"'<>]+/gi, (match) => redactSensitiveUrl(match))
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[Redacted]')
    .replace(
      /(?<![a-z0-9_])((?:api[-_]?key|secret[-_]?key|token|token_hash|access_token|refresh_token|id_token|code|otp|otp_hash|recovery_token|password|secret|email|phone|dni|cpf|cuil|qr_token|qrtoken|sha256|reference)=)[^&#\s"'<>]*/gi,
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
    sanitized[key] = isBlockedFieldName(key)
      ? '[Redacted]'
      : sanitizeValue(nestedValue, depth + 1)
  }

  return sanitized
}

const FACEBOOK_IAB_SCHEME = 'iabjs://'

function isFacebookIabLocation(location: unknown): boolean {
  return typeof location === 'string' && location.trim().toLowerCase().startsWith(FACEBOOK_IAB_SCHEME)
}

function collectFrameLocations(event: Record<string, unknown>): string[] {
  const exception = isPlainObject(event.exception) ? event.exception : null
  const values = Array.isArray(exception?.values) ? exception.values : []
  const locations: string[] = []
  for (const value of values) {
    const stacktrace = isPlainObject(value) && isPlainObject(value.stacktrace) ? value.stacktrace : null
    const frames = Array.isArray(stacktrace?.frames) ? stacktrace.frames : []
    for (const frame of frames) {
      if (!isPlainObject(frame)) continue
      const location = frame.abs_path ?? frame.filename
      if (typeof location === 'string' && location.length > 0) {
        locations.push(location)
      }
    }
  }
  return locations
}

function collectRawStackLocations(error: unknown): string[] {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return []
  const locations: string[] = []
  for (const line of error.stack.split('\n')) {
    const match = /((?:[a-z][a-z0-9+.-]*):\/\/[^\s)]+)/i.exec(line)
    if (match?.[1]) locations.push(match[1])
  }
  return locations
}

/**
 * Detects noise injected by the Facebook/Instagram in-app browser logger
 * (`iabjs://navigation_performance_logger_android`). It is not application code.
 * The event is dropped only when the culprit is iabjs:// or when EVERY stack
 * location is iabjs://; any frame from our own bundles keeps the event.
 */
export function isFacebookIabNoiseEvent(event: unknown, originalException?: unknown): boolean {
  if (!isPlainObject(event)) return false

  if (isFacebookIabLocation(event.culprit)) return true

  const frameLocations = collectFrameLocations(event)
  if (frameLocations.length > 0) {
    return frameLocations.every(isFacebookIabLocation)
  }

  const rawLocations = collectRawStackLocations(originalException)
  return rawLocations.length > 0 && rawLocations.every(isFacebookIabLocation)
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

  delete mutableEvent.user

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
      if (
        value !== null &&
        typeof value !== 'undefined' &&
        !isBlockedFieldName(key)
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
  pageContext?: SentryPageContext,
) {
  const environmentName = pageContext?.environment ?? resolveSentryEnvironment(runtimeEnv)
  const release = pageContext?.release ?? resolveSentryRelease(runtimeEnv)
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
    beforeSend(event: unknown, hint?: { originalException?: unknown }) {
      if (isFacebookIabNoiseEvent(event, hint?.originalException)) {
        return null
      }
      if (hint?.originalException && !markErrorDispatched(hint.originalException)) {
        return null
      }
      if (runtime === 'client' && isPlainObject(event) && typeof window !== 'undefined') {
        const currentContext = resolveClientPageContext()
        const existingTags = isPlainObject(event.tags) ? event.tags : {}
        event.tags = {
          ...existingTags,
          route:
            typeof existingTags.route === 'string'
              ? normalizeSentryRoute(existingTags.route)
              : currentContext.route,
          role:
            typeof existingTags.role === 'string'
              ? resolveGenericRole({ role: existingTags.role, pathname: currentContext.route })
              : currentContext.role,
          ...(typeof existingTags.layout === 'string'
            ? { layout: existingTags.layout }
            : currentContext.layout
              ? { layout: currentContext.layout }
              : {}),
        }
      }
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
      const options = buildRuntimeSentryOptions('client', dsn, effectiveEnv, pageContext)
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

  try {
    ensureLoggerBridge()
  } catch {
    // Logger bridge failures must never break client execution.
  }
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
      const options = buildRuntimeSentryOptions('server', dsn, runtimeEnv, pageContext)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- @sentry/astro init options vary slightly across browser/server bundles
      Sentry.init(options as any)
      registry[SERVER_INIT_KEY] = true
    } catch {
      return
    }
  } else {
    registry[SERVER_INIT_KEY] = true
  }

  try {
    ensureLoggerBridge()
  } catch {
    // Logger bridge failures must never break server execution.
  }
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

export function renderStandaloneErrorFallback(options?: {
  layout?: string
  locale?: string
}): boolean {
  if (typeof document === 'undefined' || !document.body) {
    return false
  }
  if (options?.layout && options.layout !== 'standalone') {
    return false
  }

  try {
    const existing = document.getElementById(STANDALONE_FALLBACK_ID)
    if (existing) {
      existing.hidden = false
      return true
    }

    const lang = (options?.locale ?? document.documentElement?.lang ?? 'es').toLowerCase()
    const isPt = lang.startsWith('pt')
    const title = isPt
      ? 'Ocorreu um problema inesperado nesta página'
      : 'Ocurrió un problema inesperado en esta página'
    const description = isPt
      ? 'Registramos o erro técnico sem incluir dados pessoais. Você pode recarregar ou voltar ao início.'
      : 'Registramos el error técnico sin incluir datos personales. Podés recargar o volver al inicio.'
    const reloadLabel = isPt ? 'Recarregar página' : 'Recargar página'
    const homeLabel = isPt ? 'Voltar ao início' : 'Volver al inicio'
    const closeLabel = isPt ? 'Fechar aviso' : 'Cerrar aviso'

    const container = document.createElement('aside')
    container.id = STANDALONE_FALLBACK_ID
    container.setAttribute('role', 'alert')
    container.setAttribute('aria-live', 'assertive')
    container.style.cssText =
      'position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483000;max-width:460px;margin:0 auto;padding:18px 20px;border-radius:16px;border:1px solid #bae6fd;background:#ffffff;color:#0f172a;box-shadow:0 18px 42px rgba(2,132,199,0.18);font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.45;'

    const header = document.createElement('div')
    header.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:12px;'

    const heading = document.createElement('strong')
    heading.textContent = title
    heading.style.cssText = 'font-size:15px;font-weight:700;color:#0c4a6e;'

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.textContent = '×'
    closeBtn.setAttribute('aria-label', closeLabel)
    closeBtn.style.cssText =
      'border:0;background:transparent;color:#64748b;font-size:20px;line-height:1;cursor:pointer;padding:0 4px;'
    closeBtn.addEventListener('click', () => {
      container.remove()
    })

    header.append(heading, closeBtn)

    const body = document.createElement('p')
    body.textContent = description
    body.style.cssText = 'margin:8px 0 14px;font-size:13px;color:#334155;'

    const actions = document.createElement('div')
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;'

    const reloadBtn = document.createElement('button')
    reloadBtn.type = 'button'
    reloadBtn.textContent = reloadLabel
    reloadBtn.style.cssText =
      'border:0;border-radius:10px;background:#0284c7;color:#ffffff;font-size:13px;font-weight:600;padding:9px 14px;cursor:pointer;'
    reloadBtn.addEventListener('click', () => {
      window.location.reload()
    })

    const homeLink = document.createElement('a')
    homeLink.href = '/'
    homeLink.textContent = homeLabel
    homeLink.style.cssText =
      'display:inline-flex;align-items:center;border-radius:10px;border:1px solid #bae6fd;background:#f0f9ff;color:#0369a1;font-size:13px;font-weight:600;padding:9px 14px;text-decoration:none;'

    actions.append(reloadBtn, homeLink)
    container.append(header, body, actions)
    document.body.append(container)
    return true
  } catch {
    return false
  }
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

  const resolveCurrentLayout = (): string =>
    window.__SENTRY_CONTEXT?.layout ?? defaultContext?.layout ?? 'unknown'

  window.addEventListener('error', (event: ErrorEvent) => {
    try {
      const message = event.message || event.error?.message || ''
      if (isChunkLoadError(message)) {
        handleStaleChunk()
        return
      }

      const error = event.error ?? (message ? new Error(message) : null)
      if (!error) return

      const alreadyHandled = hasErrorBeenReported(error)
      const layout = resolveCurrentLayout()

      captureSentryException(error, {
        layer: 'ui',
        surface: 'window.error',
        owner: 'Web Platform',
        tags: { layout },
      })

      if (!alreadyHandled && layout === 'standalone') {
        renderStandaloneErrorFallback({ layout })
      }
    } catch {
      // Global error listeners must never throw recursively.
    }
  })

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    try {
      const reason = event.reason
      const message =
        typeof reason === 'string'
          ? reason
          : reason?.message ?? reason?.toString?.() ?? ''

      if (isChunkLoadError(message)) {
        handleStaleChunk()
        return
      }

      const normalizedReason = reason ?? new Error('Unhandled promise rejection')
      const alreadyHandled = hasErrorBeenReported(normalizedReason)
      const layout = resolveCurrentLayout()

      captureSentryException(normalizedReason, {
        layer: 'ui',
        surface: 'window.unhandledrejection',
        owner: 'Web Platform',
        tags: { layout },
      })

      if (!alreadyHandled && layout === 'standalone') {
        renderStandaloneErrorFallback({ layout })
      }
    } catch {
      // Global error listeners must never throw recursively.
    }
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
