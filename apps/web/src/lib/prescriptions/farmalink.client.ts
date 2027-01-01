import { getServerEnvOrDefault } from '@autamedica/shared';
import { getRuntimeEnvValue } from '@/lib/runtime-env';
import type {
  FarmalinkAltaRecetaRequest,
  FarmalinkAltaRecetaResponse,
  FarmalinkAltaResult,
  FarmalinkBajaRecetaRequest,
  FarmalinkClientConfig,
  FarmalinkConsultaEstado,
  FarmalinkConsultaItemSummary,
  FarmalinkConsultaRecetaBodyRs,
  FarmalinkConsultaRecetaRequest,
  FarmalinkConsultaRecetaResponse,
  FarmalinkConsultaResult,
  FarmalinkOAuthTokenRequest,
  FarmalinkParticularConfig,
  FarmalinkResolvedConfig,
  FarmalinkTokenResponse,
} from './farmalink.types';

export const FARMALINK_PRODUCTION_BASE_URL = 'https://servicios.farmalink.com.ar';
export const FARMALINK_TEST_BASE_URL = 'https://test-servicios.farmalink.com.ar';
export const FARMALINK_DEFAULT_TOKEN_PATH = '/api/oauth/token/generate';
export const FARMALINK_DEFAULT_RECETA_BASE_PATH = '/api/recetaElect/v3';
export const FARMALINK_DEFAULT_SCOPE = 'Switch.RecetaElectRest';
export const FARMALINK_DEFAULT_GRANT_TYPE = 'PASSWORD';
export const FARMALINK_DEFAULT_ORG_ID = '182';
/**
 * Non-empty fallback for `infoCabeceraRq.ipOrigen` when `FARMALINK_IP_ORIGIN` is unset
 * (Cloudflare Pages Workers do not expose a fixed outbound IP).
 * Decision propia de AutaMedica (Ref #1536); aceptacion por Farmalink en produccion
 * sigue no probada hasta una emision real. Sobreescribible via `FARMALINK_IP_ORIGIN`.
 */
export const FARMALINK_DEFAULT_IP_ORIGIN = '127.0.0.1';

type RuntimeEnvRecord = Record<string, unknown> | null | undefined;

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function compactText(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, 200) : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

export function isFarmalinkProductionBaseUrl(baseUrl: string | undefined): boolean {
  const trimmed = baseUrl?.trim();
  if (!trimmed) return false;
  try {
    return new URL(trimmed).hostname.toLowerCase() === 'servicios.farmalink.com.ar';
  } catch {
    return false;
  }
}

export function describeFarmalinkHttpError(status: number, body: unknown): string {
  const root = asRecord(body);
  if (!root) {
    return `Farmalink HTTP error ${status}`;
  }

  const errorObj = asRecord(root.error);
  const innerError = asRecord(errorObj?.errorInterno);
  const innerCode = compactText(innerError?.codigo);
  const innerDesc = compactText(innerError?.descripcion);
  if (innerCode || innerDesc) {
    const detail = [innerCode, innerDesc].filter(Boolean).join(' - ');
    return `Farmalink HTTP ${status}: ${detail}`.slice(0, 200);
  }

  const errorDesc = compactText(errorObj?.descripcion) ?? compactText(root.error);
  if (errorDesc) {
    return `Farmalink HTTP ${status}: ${errorDesc}`.slice(0, 200);
  }

  const altaResp = asRecord(asRecord(root.altaRecetaElectRs)?.respuesta);
  const respCode = compactText(altaResp?.codigo);
  const respDesc = compactText(altaResp?.descripcion);
  if (respCode || respDesc) {
    const detail = [respCode, respDesc].filter(Boolean).join(' - ');
    return `Farmalink HTTP ${status}: ${detail}`.slice(0, 200);
  }

  return `Farmalink HTTP error ${status}`;
}

export class FarmalinkHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
    message = describeFarmalinkHttpError(status, body),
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

/**
 * Resolves particular (sin cobertura) Farmalink runtime configuration.
 *
 * Decision operativa de Eduardo (2026-12-31 00:05 -03, Ref #1536):
 * - Se autoriza usar `codEntidad=7110` en produccion particulares mediante
 *   `FARMALINK_PARTICULAR_COD_ENTIDAD` (o `FARMALINK_COD_ENTIDAD` /
 *   `FARMALINK_HOMOLOGATION_COD_ENTIDAD`), asumiendo el riesgo advertido de que
 *   Farmalink lo entrego el 03/11/2026 como Entidad de Prueba. La aceptacion de
 *   `7110` por parte de Farmalink en produccion sigue NO PROBADA hasta una emision real.
 * - El PAN particular se deriva por paciente (formato CUIL 11 digitos desde DNI + sexo)
 *   cuando el paciente no tiene credencial explicita; `FARMALINK_PARTICULAR_PAN` deja de
 *   ser requisito y nunca se comparte un PAN fijo de homologacion entre pacientes en
 *   produccion.
 * - `FARMALINK_ORG_ID` toma default `'182'` (unico ID valido asignado a AutaMedica).
 * - `FARMALINK_IP_ORIGIN` toma default propio no vacio `'127.0.0.1'` (aceptacion por
 *   Farmalink en produccion no probada hasta una emision real).
 */
export function resolveFarmalinkParticularConfig(
  runtimeEnv?: RuntimeEnvRecord,
): FarmalinkParticularConfig {
  const baseUrl = resolveFarmalinkConfig(runtimeEnv).baseUrl;
  let isExplicitTestEndpoint = false;
  if (baseUrl?.trim()) {
    try {
      isExplicitTestEndpoint = new URL(baseUrl.trim()).hostname.toLowerCase().startsWith('test-');
    } catch {
      isExplicitTestEndpoint = false;
    }
  }
  const isProductionRuntime =
    readEnv(runtimeEnv, 'NODE_ENV') === 'production'
    || readEnv(runtimeEnv, 'CF_PAGES_BRANCH') === 'main';
  const isProductionEndpoint =
    isFarmalinkProductionBaseUrl(baseUrl)
    || (isProductionRuntime && !isExplicitTestEndpoint);

  const organizationId =
    readEnv(runtimeEnv, 'FARMALINK_ORG_ID', FARMALINK_DEFAULT_ORG_ID)?.trim()
    || FARMALINK_DEFAULT_ORG_ID;
  const organizationType = readEnv(runtimeEnv, 'FARMALINK_ORG_TYPE', 'NMD')?.trim() || 'NMD';
  const ipOrigin =
    readEnv(runtimeEnv, 'FARMALINK_IP_ORIGIN', FARMALINK_DEFAULT_IP_ORIGIN)?.trim()
    || FARMALINK_DEFAULT_IP_ORIGIN;
  const browserInfo = readEnv(runtimeEnv, 'FARMALINK_BROWSER_INFO', 'AutaMedica')?.trim() || 'AutaMedica';

  // Barrera de codEntidad TEST en produccion retirada por orden de Eduardo
  // (2026-12-31 00:05 -03, Ref #1536). Farmalink entrego 7110 como Entidad de Prueba
  // el 03/11/2026; su aceptacion productiva sigue no probada hasta una emision real.
  const rawCodEntidad =
    readEnv(runtimeEnv, 'FARMALINK_PARTICULAR_COD_ENTIDAD')
    ?? readEnv(runtimeEnv, 'FARMALINK_COD_ENTIDAD')
    ?? readEnv(runtimeEnv, 'FARMALINK_HOMOLOGATION_COD_ENTIDAD');
  const trimmedCodEntidad = rawCodEntidad?.trim();
  const parsedCodEntidad =
    trimmedCodEntidad && /^\d+$/.test(trimmedCodEntidad) ? Number(trimmedCodEntidad) : undefined;
  const codEntidad =
    parsedCodEntidad !== undefined && Number.isSafeInteger(parsedCodEntidad) && parsedCodEntidad > 0
      ? parsedCodEntidad
      : undefined;

  // Sin variable PAN fija compartida entre pacientes: FARMALINK_PARTICULAR_PAN deja de ser
  // requisito para particulares. El PAN se deriva por paciente (DNI + sexo) cuando no hay
  // credencial explicita del paciente. Solo se conserva FARMALINK_HOMOLOGATION_CREDENCIAL
  // en endpoints no productivos (TEST) para fixtures controlados de homologacion.
  const rawPan = isProductionEndpoint
    ? undefined
    : readEnv(runtimeEnv, 'FARMALINK_HOMOLOGATION_CREDENCIAL');
  const trimmedPan = rawPan?.trim();
  const normalizedPan =
    trimmedPan && /^[0-9][0-9.\s-]*$/.test(trimmedPan)
      ? trimmedPan.replace(/\D/g, '')
      : undefined;
  const pan = normalizedPan || undefined;

  const rawPlan =
    readEnv(runtimeEnv, 'FARMALINK_PARTICULAR_PLAN')
    ?? readEnv(runtimeEnv, 'FARMALINK_PLAN')
    ?? readEnv(runtimeEnv, 'FARMALINK_HOMOLOGATION_PLAN');
  const plan = rawPlan?.trim() || 'NO POSEE';

  const missing: string[] = [];
  if (organizationId !== FARMALINK_DEFAULT_ORG_ID) {
    missing.push('FARMALINK_ORG_ID');
  }
  if (!codEntidad) {
    missing.push('FARMALINK_PARTICULAR_COD_ENTIDAD');
  }
  if (plan !== 'NO POSEE' && plan !== 'No Posee') {
    missing.push('FARMALINK_PARTICULAR_PLAN');
  }

  return {
    organizationId,
    organizationType,
    ipOrigin,
    browserInfo,
    codEntidad,
    pan,
    plan,
    isProductionEndpoint,
    missing,
  };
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
  const cuir = response?.recElectronica?.cuir?.trim() || undefined;

  return {
    approved: (respuesta?.codigo === '00' || respuesta?.codigo === '0') && Boolean(nroRecElectronica),
    responseCode: respuesta?.codigo,
    responseDescription: respuesta?.descripcion,
    responseAdditionalData: respuesta?.datosAdicionales,
    reference: respuesta?.referencia,
    nroRecElectronica,
    cuir,
    raw,
  };
}

function trimmedString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function optionalFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (Array.isArray(value)) return value;
  return value !== undefined && value !== null ? [value] : [];
}

function normalizeStateToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

export function normalizeFarmalinkConsultaState(
  rawState: string | undefined,
  flags?: { anulada?: boolean; dispensada?: boolean; vencida?: boolean },
): FarmalinkConsultaEstado {
  if (flags?.anulada === true) return 'anulada';
  if (flags?.vencida === true) return 'vencida';
  if (flags?.dispensada === true) return 'dispensada';

  if (!rawState) return 'desconocido';
  const token = normalizeStateToken(rawState);
  if (!token) return 'desconocido';

  if (['VIGENTE', 'ACTIVA', 'ACTIVO', 'EMITIDA', 'HABILITADA', 'DISPONIBLE', 'PENDIENTE'].includes(token)) {
    return 'vigente';
  }
  if ([
    'DISPENSADA_PARCIAL',
    'DISPENSADO_PARCIAL',
    'PARCIALMENTE_DISPENSADA',
    'PARCIALMENTE_DISPENSADO',
    'PARCIAL',
  ].includes(token)) {
    return 'dispensada_parcial';
  }
  if (['DISPENSADA', 'DISPENSADO', 'DISPENSADA_TOTAL', 'DISPENSADO_TOTAL', 'UTILIZADA', 'CONSUMIDA'].includes(token)) {
    return 'dispensada';
  }
  if (['ANULADA', 'ANULADO', 'CANCELADA', 'CANCELADO', 'BAJA', 'REVOCADA', 'REVOCADO'].includes(token)) {
    return 'anulada';
  }
  if (['VENCIDA', 'VENCIDO', 'EXPIRADA', 'EXPIRADO', 'CADUCADA', 'CADUCADO'].includes(token)) {
    return 'vencida';
  }
  return 'desconocido';
}

function isNotFoundRejection(code: string | undefined, description: string | undefined): boolean {
  if (code === '33') return true;
  if (!description) return false;
  const normalized = normalizeStateToken(description);
  return normalized.includes('NUMERO_DE_RECETA_INVALIDO')
    || normalized.includes('NO_EXISTE')
    || normalized.includes('NO_ENCONTRAD')
    || normalized.includes('RECETA_INEXISTENTE');
}

function extractConsultaItems(body: FarmalinkConsultaRecetaBodyRs | undefined): FarmalinkConsultaItemSummary[] {
  const detail = body?.recElectronica?.detalleRecElectronica;
  if (!detail) return [];

  const references = asArray(detail.referenciaRx);
  if (references.length > 0) {
    return references.map((ref) => {
      const products = asArray(ref.items?.item);
      const firstProduct = products[0];
      const recommended = trimmedString(firstProduct?.recomendacionMedica)?.toUpperCase();
      return {
        lineNumber: optionalFiniteNumber(ref.nroLinea),
        quantity: optionalFiniteNumber(ref.cantidad),
        drugCode: trimmedString(ref.droga?.codigo),
        drugName: trimmedString(ref.droga?.nombre),
        productCode: trimmedString(firstProduct?.codProducto),
        productName: trimmedString(firstProduct?.nombre),
        ...(recommended === 'S' || recommended === 'N' ? { brandRecommended: recommended === 'S' } : {}),
      };
    });
  }

  return asArray(detail.item).map((item) => {
    const recommended = trimmedString(item.recomendacionMedica)?.toUpperCase();
    return {
      lineNumber: optionalFiniteNumber(item.nroItem),
      quantity: optionalFiniteNumber(item.cantidad),
      drugCode: trimmedString(item.codDroga),
      drugName: trimmedString(item.textoGenerico),
      productCode: trimmedString(item.codProducto),
      productName: trimmedString(item.nombre),
      ...(recommended === 'S' || recommended === 'N' ? { brandRecommended: recommended === 'S' } : {}),
    };
  });
}

export function extractFarmalinkConsultaResult(
  raw: FarmalinkConsultaRecetaResponse,
  expectedNroReceta?: string,
): FarmalinkConsultaResult {
  const safeRaw: FarmalinkConsultaRecetaResponse =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const body = safeRaw.consultaRecetaElectRs;
  const respuesta = body?.respuesta;
  const responseCode = trimmedString(
    respuesta?.codigo ?? safeRaw.error?.errorInterno?.codigo ?? safeRaw.error?.codigo,
  );
  const responseDescription = trimmedString(
    respuesta?.descripcion ?? safeRaw.error?.errorInterno?.descripcion ?? safeRaw.error?.descripcion,
  );
  const reference = trimmedString(respuesta?.referencia);

  const approvedCode = responseCode === '00' || responseCode === '0';
  if (!body || !approvedCode) {
    const state: FarmalinkConsultaEstado = isNotFoundRejection(responseCode, responseDescription)
      ? 'no_encontrada'
      : responseCode
        ? 'rechazada'
        : 'desconocido';
    return {
      found: false,
      ok: false,
      state,
      responseCode,
      responseDescription,
      reference,
      items: [],
      raw: safeRaw,
    };
  }

  const receta = body.receta ?? body.recElectronica?.receta;
  const recElectronica = body.recElectronica;
  const nroRecElectronica = trimmedString(
    receta?.nroRecElectronica ?? recElectronica?.nroRecElectronica,
  );
  const expectedNumber = trimmedString(expectedNroReceta);
  if (expectedNumber && nroRecElectronica && nroRecElectronica !== expectedNumber) {
    return {
      found: false,
      ok: false,
      state: 'desconocido',
      responseCode,
      responseDescription,
      reference,
      nroRecElectronica,
      items: [],
      raw: safeRaw,
    };
  }

  const cuir = trimmedString(receta?.cuir ?? recElectronica?.cuir);
  const validFrom = trimmedString(receta?.fechaVigenciaDesde ?? recElectronica?.fechaVigenciaDesde);
  const validTo = trimmedString(receta?.fechaVigenciaHasta ?? recElectronica?.fechaVigenciaHasta);
  const items = extractConsultaItems(body);

  if (!receta && !recElectronica && items.length === 0) {
    return {
      found: false,
      ok: false,
      state: 'desconocido',
      responseCode,
      responseDescription,
      reference,
      items: [],
      raw: safeRaw,
    };
  }

  const rawState = trimmedString(receta?.estado ?? recElectronica?.estado ?? body.estado);
  const state = normalizeFarmalinkConsultaState(rawState, {
    anulada: receta?.anulada === true || recElectronica?.anulada === true,
    dispensada: receta?.dispensada === true || recElectronica?.dispensada === true,
    vencida: receta?.vencida === true || recElectronica?.vencida === true,
  });

  return {
    found: true,
    ok: true,
    state,
    rawState,
    responseCode,
    responseDescription,
    reference,
    nroRecElectronica,
    cuir,
    validFrom,
    validTo,
    items,
    raw: safeRaw,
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

  async consultaReceta(request: FarmalinkConsultaRecetaRequest): Promise<FarmalinkConsultaRecetaResponse> {
    const accessToken = await this.generateAccessToken();
    return this.requestJson<FarmalinkConsultaRecetaResponse>(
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

  async consultaRecetaResult(request: FarmalinkConsultaRecetaRequest): Promise<FarmalinkConsultaResult> {
    const raw = await this.consultaReceta(request);
    return extractFarmalinkConsultaResult(
      raw,
      request.consultaRecetaElectRq.recElectronica.receta.nroRecElectronica,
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

