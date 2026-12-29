import { getServerEnvOrDefault } from '@autamedica/shared';
import { getRuntimeEnvValue } from '@/lib/runtime-env';
import type {
  FarmalinkAltaRecetaRequest,
  FarmalinkAltaRecetaResponse,
  FarmalinkAltaResult,
  FarmalinkBajaRecetaRequest,
  FarmalinkClientConfig,
  FarmalinkConsultaRecetaRequest,
  FarmalinkOAuthTokenRequest,
  FarmalinkResolvedConfig,
  FarmalinkTokenResponse,
} from './farmalink.types';

export const FARMALINK_PRODUCTION_BASE_URL = 'https://servicios.farmalink.com.ar';
export const FARMALINK_TEST_BASE_URL = 'https://test-servicios.farmalink.com.ar';
export const FARMALINK_DEFAULT_TOKEN_PATH = '/api/oauth/token/generate';
export const FARMALINK_DEFAULT_RECETA_BASE_PATH = '/api/recetaElect/v3';
export const FARMALINK_DEFAULT_SCOPE = 'Switch.RecetaElectRest';
export const FARMALINK_DEFAULT_GRANT_TYPE = 'PASSWORD';

type RuntimeEnvRecord = Record<string, unknown> | null | undefined;

export class FarmalinkHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
    message = `Farmalink HTTP error ${status}`,
  ) {
    super(message);
    this.name = 'FarmalinkHttpError';
  }
}

function readNonEmptyTrimmed(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readEnv(source: RuntimeEnvRecord, key: string, defaultValue?: string): string | undefined {
  const runtimeValue = readNonEmptyTrimmed(source?.[key]);
  if (runtimeValue !== undefined) return runtimeValue;

  const cachedValue = readNonEmptyTrimmed(getRuntimeEnvValue(key));
  if (cachedValue !== undefined) return cachedValue;

  const serverValue = readNonEmptyTrimmed(getServerEnvOrDefault(key));
  if (serverValue !== undefined) return serverValue;

  return defaultValue;
}

export function isFarmalinkEnabled(source: RuntimeEnvRecord): boolean {
  return ['true', '1', 'yes', 'si', 'sí'].includes(
    (readEnv(source, 'FARMALINK_ENABLED', 'false') ?? '').trim().toLowerCase(),
  );
}

/**
 * Resolves Farmalink runtime configuration without logging or leaking secret values.
 *
 * Canonical credential semantics (verified against production HTTP 200 on 2026-12-28):
 * - `FARMALINK_BASIC_USER` / `FARMALINK_BASIC_PASSWORD` = OAuth Client (`Authorization: Basic`)
 * - `FARMALINK_OAUTH_USERNAME` / `FARMALINK_OAUTH_PASSWORD` = OID user (headers `username` / `password`)
 * - `FARMALINK_GRANT_TYPE` (`PASSWORD`) & `FARMALINK_SCOPE` (`Switch.RecetaElectRest`) = HTTP headers
 */
export function resolveFarmalinkConfig(runtimeEnv?: RuntimeEnvRecord): FarmalinkResolvedConfig {
  const isProductionRuntime =
    readEnv(runtimeEnv, 'NODE_ENV') === 'production'
    || readEnv(runtimeEnv, 'CF_PAGES_BRANCH') === 'main';

  const config = {
    enabled: isFarmalinkEnabled(runtimeEnv),
    baseUrl: readEnv(
      runtimeEnv,
      'FARMALINK_BASE_URL',
      isProductionRuntime ? '' : FARMALINK_TEST_BASE_URL,
    ),
    tokenPath: readEnv(runtimeEnv, 'FARMALINK_TOKEN_PATH', FARMALINK_DEFAULT_TOKEN_PATH),
    recetaBasePath: readEnv(runtimeEnv, 'FARMALINK_RECETA_BASE_PATH', FARMALINK_DEFAULT_RECETA_BASE_PATH),
    // OID user credentials (sent in HTTP headers `username` and `password`).
    oauthUsername: readEnv(runtimeEnv, 'FARMALINK_OAUTH_USERNAME'),
    oauthPassword: readEnv(runtimeEnv, 'FARMALINK_OAUTH_PASSWORD'),
    // OAuth Client credentials (sent in `Authorization: Basic base64(client:secret)`).
    basicUser: readEnv(runtimeEnv, 'FARMALINK_BASIC_USER'),
    basicPassword: readEnv(runtimeEnv, 'FARMALINK_BASIC_PASSWORD'),
    scope: readEnv(runtimeEnv, 'FARMALINK_SCOPE', FARMALINK_DEFAULT_SCOPE),
    grantType: readEnv(runtimeEnv, 'FARMALINK_GRANT_TYPE', FARMALINK_DEFAULT_GRANT_TYPE),
  };

  const missing = [
    ['FARMALINK_BASE_URL', config.baseUrl],
    ['FARMALINK_TOKEN_PATH', config.tokenPath],
    ['FARMALINK_RECETA_BASE_PATH', config.recetaBasePath],
    ['FARMALINK_OAUTH_USERNAME', config.oauthUsername],
    ['FARMALINK_OAUTH_PASSWORD', config.oauthPassword],
    ['FARMALINK_BASIC_USER', config.basicUser],
    ['FARMALINK_BASIC_PASSWORD', config.basicPassword],
    ['FARMALINK_SCOPE', config.scope],
    ['FARMALINK_GRANT_TYPE', config.grantType],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  return { ...config, missing };
}

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function encodeBasicCredentials(oauthClientId: string, oauthClientSecret: string): string {
  const raw = `${oauthClientId}:${oauthClientSecret}`;
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(raw, 'utf8').toString('base64');
  }

  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/**
 * Builds the Farmalink OAuth token request (POST with empty body and credentials in headers).
 *
 * Verified against production (`https://servicios.farmalink.com.ar/api/oauth/token/generate`) on 2026-12-28:
 * - `Authorization`: `Basic base64(FARMALINK_BASIC_USER:FARMALINK_BASIC_PASSWORD)` (OAuth Client)
 * - `username` / `password`: `FARMALINK_OAUTH_USERNAME` / `FARMALINK_OAUTH_PASSWORD` (OID user)
 * - `grant_type`: `PASSWORD` (`FARMALINK_GRANT_TYPE`)
 * - `scope`: `Switch.RecetaElectRest` (`FARMALINK_SCOPE`)
 * - `body`: `''` (empty body)
 */
export function buildFarmalinkTokenRequest(
  config: Pick<
    FarmalinkClientConfig,
    'baseUrl' | 'tokenPath' | 'basicUser' | 'basicPassword' | 'oauthUsername' | 'oauthPassword' | 'scope' | 'grantType'
  >,
): FarmalinkOAuthTokenRequest {
  return {
    url: joinUrl(config.baseUrl, config.tokenPath),
    init: {
      method: 'POST',
      headers: {
        Authorization: `Basic ${encodeBasicCredentials(config.basicUser, config.basicPassword)}`,
        grant_type: config.grantType ?? FARMALINK_DEFAULT_GRANT_TYPE,
        username: config.oauthUsername,
        password: config.oauthPassword,
        scope: config.scope,
        Accept: 'application/json',
      },
      body: '',
    },
  };
}

async function parseJsonResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function requireConfig(config: FarmalinkResolvedConfig): FarmalinkClientConfig {
  if (config.missing.length > 0) {
    throw new Error(`farmalink_missing_config:${config.missing.join(',')}`);
  }

  return config as FarmalinkClientConfig;
}

export function extractFarmalinkAltaResult(raw: FarmalinkAltaRecetaResponse): FarmalinkAltaResult {
  const response = raw.altaRecetaElectRs;
  const respuesta = response?.respuesta;
  // Match the receipt contract enforced by finalize_prescription_pdf.
  const number = response?.recElectronica?.nroRecElectronica;
  const nroRecElectronica = typeof number === 'string' && /^\d{1,32}$/.test(number.trim())
    ? number.trim() : undefined;

  return {
    approved: (respuesta?.codigo === '00' || respuesta?.codigo === '0') && Boolean(nroRecElectronica),
    responseCode: respuesta?.codigo,
    responseDescription: respuesta?.descripcion,
    reference: respuesta?.referencia,
    nroRecElectronica,
    raw,
  };
}

export class FarmalinkClient {
  private readonly fetchImpl: typeof fetch;
  private tokenCache: { token: string; expiresAt: number } | null = null;

  constructor(private readonly config: FarmalinkClientConfig) {
    this.fetchImpl = config.fetch ?? fetch;
  }

  static fromEnv(runtimeEnv?: RuntimeEnvRecord): FarmalinkClient | null {
    const resolved = resolveFarmalinkConfig(runtimeEnv);
    if (!resolved.enabled) return null;
    return new FarmalinkClient(requireConfig(resolved));
  }

  private async requestJson<T>(url: string, init: RequestInit): Promise<T> {
    // Never forward OAuth/password headers or bearer tokens through HTTP redirects.
    // Cloudflare Workers (workerd) does not support redirect: 'error', so use 'manual'
    // and reject any 3xx redirect response explicitly.
    const response = await this.fetchImpl(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(30_000),
      redirect: 'manual',
    });
    if (response.status >= 300 && response.status < 400) {
      throw new FarmalinkHttpError(response.status, { error: 'redirect_not_allowed' });
    }
    const body = await parseJsonResponse(response);
    if (!response.ok) {
      throw new FarmalinkHttpError(response.status, body);
    }

    return body as T;
  }

  async generateAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.tokenCache && this.tokenCache.expiresAt > now + 30_000) {
      return this.tokenCache.token;
    }

    const tokenRequest = buildFarmalinkTokenRequest(this.config);
    const body = await this.requestJson<FarmalinkTokenResponse>(
      tokenRequest.url,
      tokenRequest.init,
    );

    if (!body.access_token) {
      throw new Error('farmalink_token_missing_access_token');
    }

    this.tokenCache = {
      token: body.access_token,
      expiresAt: now + Math.max(0, (body.expires_in ?? 0) - 60) * 1000,
    };

    return body.access_token;
  }

  async altaReceta(request: FarmalinkAltaRecetaRequest): Promise<FarmalinkAltaResult> {
    const accessToken = await this.generateAccessToken();
    const raw = await this.requestJson<FarmalinkAltaRecetaResponse>(
      joinUrl(this.config.baseUrl, `${this.config.recetaBasePath}/altaReceta`),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(request),
      },
    );

    return extractFarmalinkAltaResult(raw);
  }

  async consultaReceta(request: FarmalinkConsultaRecetaRequest): Promise<unknown> {
    const accessToken = await this.generateAccessToken();
    return this.requestJson(
      joinUrl(this.config.baseUrl, `${this.config.recetaBasePath}/consultaReceta`),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(request),
      },
    );
  }

  async bajaReceta(request: FarmalinkBajaRecetaRequest): Promise<unknown> {
    const accessToken = await this.generateAccessToken();
    return this.requestJson(
      joinUrl(this.config.baseUrl, `${this.config.recetaBasePath}/bajaReceta`),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(request),
      },
    );
  }
}

