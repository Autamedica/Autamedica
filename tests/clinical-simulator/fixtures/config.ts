import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SIMULATOR_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export type TargetEnvironment = 'local' | 'staging' | 'production'

export type ExecutionMode =
  | 'dry-run'
  | 'prod-readonly'
  | 'prod-canary'
  | 'staging-full'
  | 'local-full'

export type CountryCode = 'AR' | 'BR'

export type AndroidDriverKind = 'dry-run' | 'maestro' | 'companion-bridge'

export type ProviderMode = 'sandbox' | 'wiremock' | 'readonly' | 'live'

export interface SimulatorEndpoints {
  readonly webUrl: string
  readonly patientsUrl: string
  readonly doctorsUrl: string
  readonly pharmacyUrl: string
  readonly adminUrl: string
  readonly supabaseUrl: string
  readonly supabaseAnonKey: string
  readonly supabaseServiceRoleKey: string
  readonly wiremockUrl: string
}

export interface AndroidDriverConfig {
  readonly driver: AndroidDriverKind
  readonly packageName: string
  readonly deviceId: string
  readonly maestroBin: string
  readonly companionBridgeUrl: string
  readonly companionBridgeTokenFile: string
  readonly companionReturnToTermux: boolean
}

export interface ProductionCanaryConfig {
  readonly confirmToken: string
  readonly allowlistEmails: readonly string[]
  readonly roleEmails: {
    readonly patient?: string
    readonly doctor?: string
    readonly pharmacy?: string
    readonly admin?: string
  }
  readonly maxConsultations: number
}

export interface SimulatorConfig {
  readonly declaredTargetEnv: TargetEnvironment
  readonly effectiveTargetEnv: TargetEnvironment
  readonly executionMode: ExecutionMode
  readonly country: CountryCode
  readonly providerMode: ProviderMode
  readonly endpoints: SimulatorEndpoints
  readonly android: AndroidDriverConfig
  readonly prodCanary: ProductionCanaryConfig
  readonly reportDir: string
}

/**
 * Known AutaMedica production Supabase project reference and host patterns.
 * Any match forces fail-closed classification as 'production', even if
 * SIM_TARGET_ENV was mistakenly set to 'local' or 'staging'.
 */
export const PRODUCTION_SUPABASE_PROJECT_REF = 'qxjjrpksmwwrmubhvjew'

const LOCAL_HOST_PATTERNS: readonly RegExp[] = [
  /^localhost$/i,
  /^127\.0\.0\.1$/,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /\.local$/i,
  /^host\.docker\.internal$/i,
]

const STAGING_HOST_PATTERNS: readonly RegExp[] = [
  /^staging\./i,
  /\.staging\./i,
  /^dev\./i,
  /^preview\./i,
  /^test\./i,
  /-staging\./i,
  /-preview\./i,
]

const PRODUCTION_HOST_PATTERNS: readonly RegExp[] = [
  /^autamedica\.com$/i,
  /\.autamedica\.com$/i,
  /^autamedica-admin\.pages\.dev$/i,
  /^autamedica-web\.pages\.dev$/i,
  /\.supabase\.co$/i,
]

export function parseEnvFile(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {}
  const raw = readFileSync(filePath, 'utf8')
  const parsed: Record<string, string> = {}
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIndex = line.indexOf('=')
    if (eqIndex <= 0) continue
    const key = line.slice(0, eqIndex).trim()
    let value = line.slice(eqIndex + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    parsed[key] = value
  }
  return parsed
}

function extractHostname(rawUrl: string): string | null {
  if (!rawUrl.trim()) return null
  try {
    return new URL(rawUrl).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function isLocalUrl(rawUrl: string): boolean {
  const host = extractHostname(rawUrl)
  if (!host) return false
  return LOCAL_HOST_PATTERNS.some((pattern) => pattern.test(host))
}

export function isStagingUrl(rawUrl: string): boolean {
  const host = extractHostname(rawUrl)
  if (!host) return false
  if (rawUrl.toLowerCase().includes(PRODUCTION_SUPABASE_PROJECT_REF)) return false
  return STAGING_HOST_PATTERNS.some((pattern) => pattern.test(host))
}

export function isProductionUrl(rawUrl: string): boolean {
  if (!rawUrl.trim()) return false
  if (rawUrl.toLowerCase().includes(PRODUCTION_SUPABASE_PROJECT_REF)) return true
  const host = extractHostname(rawUrl)
  if (!host) return true // Fail-closed on unparseable non-empty URL
  if (LOCAL_HOST_PATTERNS.some((pattern) => pattern.test(host))) return false
  if (STAGING_HOST_PATTERNS.some((pattern) => pattern.test(host))) return false
  if (PRODUCTION_HOST_PATTERNS.some((pattern) => pattern.test(host))) return true
  return true // Fail-closed: unknown external hostname is treated as production
}

/**
 * Classifies the effective target environment with fail-closed semantics:
 * - If declared target is 'production', effective is ALWAYS 'production'.
 * - If ANY configured app or Supabase URL points to production (or an unknown
 *   external host), effective is forced to 'production'.
 */
export function classifyTargetEnvironment(
  declared: TargetEnvironment,
  endpoints: Pick<
    SimulatorEndpoints,
    'webUrl' | 'patientsUrl' | 'doctorsUrl' | 'pharmacyUrl' | 'adminUrl' | 'supabaseUrl'
  > & { readonly wiremockUrl?: string },
): TargetEnvironment {
  if (declared === 'production') return 'production'

  const urls = [
    endpoints.webUrl,
    endpoints.patientsUrl,
    endpoints.doctorsUrl,
    endpoints.pharmacyUrl,
    endpoints.adminUrl,
    endpoints.supabaseUrl,
    endpoints.wiremockUrl ?? '',
  ].filter((u) => u.trim().length > 0)

  for (const url of urls) {
    if (isProductionUrl(url)) {
      return 'production'
    }
  }

  if (declared === 'staging' || urls.some((u) => isStagingUrl(u))) {
    return 'staging'
  }

  return 'local'
}

function parseTargetEnv(raw: string | undefined): TargetEnvironment {
  const normalized = (raw ?? 'local').trim().toLowerCase()
  if (normalized === 'prod' || normalized === 'production') return 'production'
  if (normalized === 'staging' || normalized === 'stage') return 'staging'
  if (normalized === 'local' || normalized === 'dev' || normalized === 'development') return 'local'
  return 'production' // Fail-closed on unknown environment name
}

function parseExecutionMode(
  raw: string | undefined,
  effectiveTargetEnv: TargetEnvironment,
): ExecutionMode {
  const normalized = (raw ?? '').trim().toLowerCase()
  if (normalized === 'dry-run') return 'dry-run'
  if (normalized === 'prod-readonly') return 'prod-readonly'
  if (normalized === 'prod-canary') return 'prod-canary'
  if (normalized === 'staging-full') return 'staging-full'
  if (normalized === 'local-full') return 'local-full'

  // Default fail-closed mode by environment
  if (effectiveTargetEnv === 'production') return 'prod-readonly'
  return 'dry-run'
}

function parseCountry(raw: string | undefined): CountryCode {
  return (raw ?? 'AR').trim().toUpperCase() === 'BR' ? 'BR' : 'AR'
}

function parseAndroidDriver(raw: string | undefined): AndroidDriverKind {
  const normalized = (raw ?? 'dry-run').trim().toLowerCase()
  if (normalized === 'maestro') return 'maestro'
  if (normalized === 'companion-bridge' || normalized === 'bridge') return 'companion-bridge'
  return 'dry-run'
}

function parseProviderMode(
  raw: string | undefined,
  effectiveTargetEnv: TargetEnvironment,
): ProviderMode {
  const normalized = (raw ?? '').trim().toLowerCase()
  if (normalized === 'sandbox') return 'sandbox'
  if (normalized === 'wiremock') return 'wiremock'
  if (normalized === 'readonly') return 'readonly'
  if (normalized === 'live') return 'live'
  return effectiveTargetEnv === 'production' ? 'readonly' : 'sandbox'
}

export function loadSimulatorConfig(
  overrides: Partial<Record<string, string>> = {},
  envFilePath = resolve(SIMULATOR_ROOT, '.env'),
): SimulatorConfig {
  const fileEnv = parseEnvFile(envFilePath)
  const merged: Record<string, string | undefined> = {
    ...fileEnv,
    ...process.env,
    ...overrides,
  }

  const declaredTargetEnv = parseTargetEnv(merged.SIM_TARGET_ENV)

  const defaultBaseUrl =
    declaredTargetEnv === 'production'
      ? 'https://www.autamedica.com'
      : declaredTargetEnv === 'staging'
        ? 'https://staging.autamedica.com'
        : 'http://127.0.0.1:4321'

  const webUrl = merged.SIM_WEB_URL?.trim() || defaultBaseUrl
  const endpoints: SimulatorEndpoints = {
    webUrl,
    patientsUrl:
      merged.SIM_PATIENTS_URL?.trim() ||
      (declaredTargetEnv === 'production' ? 'https://paciente.autamedica.com' : webUrl),
    doctorsUrl:
      merged.SIM_DOCTORS_URL?.trim() ||
      (declaredTargetEnv === 'production' ? 'https://doctor.autamedica.com' : webUrl),
    pharmacyUrl: merged.SIM_PHARMACY_URL?.trim() || webUrl,
    adminUrl:
      merged.SIM_ADMIN_URL?.trim() ||
      (declaredTargetEnv === 'production' ? 'https://autamedica-admin.pages.dev' : webUrl),
    supabaseUrl:
      merged.SIM_SUPABASE_URL?.trim() ||
      (declaredTargetEnv === 'local' ? 'http://127.0.0.1:54321' : ''),
    supabaseAnonKey: merged.SIM_SUPABASE_ANON_KEY?.trim() || '',
    supabaseServiceRoleKey: merged.SIM_SUPABASE_PRIVILEGED_KEY?.trim() || '',
    wiremockUrl: merged.SIM_WIREMOCK_URL?.trim() || 'http://127.0.0.1:8089',
  }

  const effectiveTargetEnv = classifyTargetEnvironment(declaredTargetEnv, endpoints)
  const executionMode = parseExecutionMode(merged.SIM_EXECUTION_MODE, effectiveTargetEnv)
  const providerMode = parseProviderMode(merged.SIM_PROVIDER_MODE, effectiveTargetEnv)

  const allowlistRaw = merged.SIM_CANARY_ALLOWLIST_EMAILS ?? ''
  const roleEmails = {
    ...(merged.SIM_CANARY_PATIENT_EMAIL?.trim()
      ? { patient: merged.SIM_CANARY_PATIENT_EMAIL.trim().toLowerCase() }
      : {}),
    ...(merged.SIM_CANARY_DOCTOR_EMAIL?.trim()
      ? { doctor: merged.SIM_CANARY_DOCTOR_EMAIL.trim().toLowerCase() }
      : {}),
    ...(merged.SIM_CANARY_PHARMACY_EMAIL?.trim()
      ? { pharmacy: merged.SIM_CANARY_PHARMACY_EMAIL.trim().toLowerCase() }
      : {}),
    ...(merged.SIM_CANARY_ADMIN_EMAIL?.trim()
      ? { admin: merged.SIM_CANARY_ADMIN_EMAIL.trim().toLowerCase() }
      : {}),
  }
  const allowlistEmails = Array.from(
    new Set(
      [
        ...allowlistRaw.split(',').map((email) => email.trim().toLowerCase()),
        ...Object.values(roleEmails),
      ].filter((email) => email.includes('@')),
    ),
  )

  const parsedMaxConsultations = Number.parseInt(merged.SIM_CANARY_MAX_CONSULTATIONS ?? '1', 10)
  const maxConsultations =
    Number.isFinite(parsedMaxConsultations) && parsedMaxConsultations >= 1
      ? parsedMaxConsultations
      : 1

  return {
    declaredTargetEnv,
    effectiveTargetEnv,
    executionMode,
    country: parseCountry(merged.SIM_COUNTRY),
    providerMode,
    endpoints,
    android: {
      driver: parseAndroidDriver(merged.SIM_ANDROID_DRIVER),
      packageName: merged.SIM_ANDROID_PACKAGE?.trim() || 'com.autamedica.android',
      deviceId: merged.SIM_ANDROID_DEVICE_ID?.trim() || '',
      maestroBin: merged.SIM_MAESTRO_BIN?.trim() || 'maestro',
      companionBridgeUrl: merged.SIM_COMPANION_BRIDGE_URL?.trim() || 'http://127.0.0.1:18775',
      companionBridgeTokenFile:
        merged.SIM_COMPANION_BRIDGE_TOKEN_FILE?.trim() ||
        '/root/.local/share/autamedica-android/bridge.token',
      companionReturnToTermux: merged.SIM_COMPANION_RETURN_TO_TERMUX !== 'false',
    },
    prodCanary: {
      confirmToken: merged.SIM_PROD_CANARY_CONFIRM?.trim() || '',
      allowlistEmails,
      roleEmails,
      maxConsultations,
    },
    reportDir: merged.SIM_REPORT_DIR?.trim() || resolve(SIMULATOR_ROOT, 'reports'),
  }
}
