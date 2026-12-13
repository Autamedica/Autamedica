#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';

export const EXPECTED_PROD_PROJECT_ID = 'qxjjrpksmwwrmubhvjew';
export const EXPECTED_PROD_SUPABASE_URL = 'https://qxjjrpksmwwrmubhvjew.supabase.co';
export const STAGING_PROJECT_IDS = Object.freeze([
  'qqevyncgnanpmvauehys',
  'utvhhixbkyzavfskhskd',
]);
export const FORBIDDEN_PROJECT_IDS = STAGING_PROJECT_IDS;

export const DEFAULT_WEB_URLS = Object.freeze({
  www: 'https://www.autamedica.com',
  doctor: 'https://doctor.autamedica.com',
  patient: 'https://paciente.autamedica.com',
});

const PROD_WEB_HOSTS = new Set([
  'autamedica.com',
  'www.autamedica.com',
  'doctor.autamedica.com',
  'paciente.autamedica.com',
]);

const SUPPORTED_MODES = new Set(['readonly_preflight', 'readonly_qx_db', 'full_synthetic_e2e']);
const READONLY_REQUIRED_GATES = Object.freeze([
  'gate0_web_surfaces',
  'gate0_verify_fail_closed',
]);
export const READONLY_QX_DB_REQUIRED_GATES = Object.freeze(['gate0_qx_readonly']);
export const READONLY_TABLE_PROBES = Object.freeze([
  { table: 'prescriptions', select: 'id' },
  { table: 'medical_orders', select: 'id,signature_method,pdf_sha256' },
  { table: 'medical_certificates', select: 'id' },
  { table: 'medical_certificate_electronic_issuances', select: 'certificate_id' },
  { table: 'doctor_patient', select: 'doctor_id' },
  { table: 'doctor_duty_status', select: 'doctor_id' },
  { table: 'doctor_presence', select: 'doctor_id' },
  { table: 'audit_logs', select: 'id' },
  { table: 'prescription_audit_events', select: 'id' },
]);
const FULL_REQUIRED_GATES = Object.freeze([
  'gate0_web_surfaces',
  'gate0_verify_fail_closed',
  'gate0_qx_readonly',
  'gate1_ar_clinical_issuance',
  'gate2_rls_certificate_storage',
  'gate3_presence_dispatch_gate',
]);

const JWT_PREFIX = 'ey' + 'J';
const SUPABASE_PAT_PREFIX = 'sbp' + '_';
const SUPABASE_SECRET_PREFIX = 'sb_' + 'secret_';
const SUPABASE_PUB_PREFIX = 'sb_' + 'publishable_';

const JWT_RE = new RegExp(
  `\\b${JWT_PREFIX}[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}\\b`,
  'g',
);
const SUPA_TOKEN_RE = new RegExp(
  `\\b(?:${SUPABASE_PAT_PREFIX}[A-Za-z0-9]{10,}|${SUPABASE_SECRET_PREFIX}[A-Za-z0-9_-]{8,}|${SUPABASE_PUB_PREFIX}[A-Za-z0-9_-]{8,})\\b`,
  'g',
);
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi;
const CUIT_RE = /\b(?:20|23|24|27|30|33|34)-?\d{7,8}-?\d\b/g;
const DNI_RE = /\b(DNI|DOCUMENTO|DOC)[:\s#-]*\d{6,9}\b/gi;
const PHONE_RE = /\b(phone|tel|telefono|teléfono|celular)[:\s=]+[+\d][\d\s()-]{6,}/gi;

const SENSITIVE_KEY_RE = new RegExp(
  `^(?:password|${'service'}_role_key|serviceRoleKey|anon_key|anonKey|access_token|accessToken|refresh_token|refreshToken|authorization|cookie|set-cookie|dni|cuil|cuit|email|phone|fcm_token)$`,
  'i',
);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBytes = Buffer.alloc(4);
  lenBytes.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBytes = Buffer.alloc(4);
  crcBytes.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBytes, typeBytes, data, crcBytes]);
}

function buildMinimalValidPngBytes() {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const rawScanline = Buffer.from([0x00, 0x0f, 0x17, 0x2a]);
  const idatData = deflateSync(rawScanline);
  return new Uint8Array(
    Buffer.concat([
      signature,
      makePngChunk('IHDR', ihdr),
      makePngChunk('IDAT', idatData),
      makePngChunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

/** Valid 1x1 PNG asset accepted by both image validators and jsPDF. */
export const MINIMAL_VALID_PNG_BYTES = buildMinimalValidPngBytes();

/**
 * Hard fail-closed target guard: accepts ONLY production project qxjjrpksmwwrmubhvjew.
 */
export function assertProductionTarget(config = {}) {
  const rawProjectId = String(config.projectId ?? config.SUPABASE_PROJECT_ID ?? '').trim();
  const rawSupabaseUrl = String(config.supabaseUrl ?? config.PUBLIC_SUPABASE_URL ?? '').trim();

  if (!rawProjectId) {
    throw new Error('SUPABASE_PROJECT_ID is required and must match qxjjrpksmwwrmubhvjew');
  }

  for (const forbidden of FORBIDDEN_PROJECT_IDS) {
    if (rawProjectId === forbidden || rawSupabaseUrl.includes(forbidden)) {
      throw new Error(
        `Refusing non-production Supabase target (${forbidden}); only ${EXPECTED_PROD_PROJECT_ID} is permitted`,
      );
    }
  }

  if (rawProjectId !== EXPECTED_PROD_PROJECT_ID) {
    throw new Error(
      `Invalid SUPABASE_PROJECT_ID: expected ${EXPECTED_PROD_PROJECT_ID}, received ${rawProjectId}`,
    );
  }

  if (!rawSupabaseUrl) {
    throw new Error(
      `PUBLIC_SUPABASE_URL is required and must match ${EXPECTED_PROD_SUPABASE_URL}`,
    );
  }

  if (rawSupabaseUrl !== EXPECTED_PROD_SUPABASE_URL) {
    throw new Error(
      `Invalid PUBLIC_SUPABASE_URL: expected ${EXPECTED_PROD_SUPABASE_URL}, received ${rawSupabaseUrl}`,
    );
  }

  if (config.webUrls && typeof config.webUrls === 'object') {
    for (const [label, rawUrl] of Object.entries(config.webUrls)) {
      let parsed;
      try {
        parsed = new URL(String(rawUrl));
      } catch {
        throw new Error(`Invalid web URL for ${label}`);
      }
      if (parsed.protocol !== 'https:' || !parsed.hostname) {
        throw new Error(`Web URL for ${label} must use https://`);
      }
    }
  }

  return {
    projectId: rawProjectId,
    supabaseUrl: rawSupabaseUrl,
  };
}

/**
 * Hard fail-closed target guard for synthetic write/issuance/dispatch verification:
 * accepts ONLY isolated staging projects (qq/ut) and non-production web URLs,
 * explicitly refusing production qxjjrpksmwwrmubhvjew and *.autamedica.com hosts.
 */
export function assertStagingTarget(config = {}) {
  const rawProjectId = String(config.projectId ?? config.SUPABASE_PROJECT_ID ?? '').trim();
  const rawSupabaseUrl = String(config.supabaseUrl ?? config.PUBLIC_SUPABASE_URL ?? '').trim();

  if (
    rawProjectId === EXPECTED_PROD_PROJECT_ID ||
    rawSupabaseUrl.includes(EXPECTED_PROD_PROJECT_ID)
  ) {
    throw new Error(
      `Refusing synthetic write/issuance/dispatch verification against production (${EXPECTED_PROD_PROJECT_ID}); full_synthetic_e2e must target isolated staging`,
    );
  }

  if (!rawProjectId || !STAGING_PROJECT_IDS.includes(rawProjectId)) {
    throw new Error(
      `Invalid staging SUPABASE_PROJECT_ID: expected one of ${STAGING_PROJECT_IDS.join(', ')}, received '${rawProjectId}'`,
    );
  }

  const expectedStagingUrl = `https://${rawProjectId}.supabase.co`;
  if (rawSupabaseUrl !== expectedStagingUrl) {
    throw new Error(
      `Invalid staging PUBLIC_SUPABASE_URL: expected ${expectedStagingUrl}, received '${rawSupabaseUrl}'`,
    );
  }

  const webUrls = config.webUrls;
  if (!webUrls || typeof webUrls !== 'object') {
    throw new Error('Staging webUrls configuration is required for full_synthetic_e2e');
  }

  for (const [label, rawUrl] of Object.entries(webUrls)) {
    let parsed;
    try {
      parsed = new URL(String(rawUrl ?? '').trim());
    } catch {
      throw new Error(`Invalid staging web URL for ${label}`);
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      throw new Error(`Staging web URL for ${label} must use https://`);
    }
    const host = parsed.hostname.toLowerCase();
    if (PROD_WEB_HOSTS.has(host) || host.endsWith('.autamedica.com')) {
      throw new Error(
        `Refusing production web host (${host}) for full_synthetic_e2e; staging preview URL required`,
      );
    }
  }

  return {
    projectId: rawProjectId,
    supabaseUrl: rawSupabaseUrl,
  };
}

/**
 * Redacts PII, credentials, tokens, emails, DNIs, and CUILs recursively.
 */
export function redactPii(input, seen = new WeakSet()) {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') {
    return input
      .replace(BEARER_RE, 'Bearer [REDACTED_TOKEN]')
      .replace(JWT_RE, '[REDACTED_TOKEN]')
      .replace(SUPA_TOKEN_RE, '[REDACTED_KEY]')
      .replace(EMAIL_RE, '[REDACTED_EMAIL]')
      .replace(CUIT_RE, '[REDACTED_CUIT]')
      .replace(DNI_RE, (_, label) => `${String(label).toUpperCase()} [REDACTED_DNI]`)
      .replace(PHONE_RE, (_, label) => `${label}: [REDACTED_PHONE]`);
  }
  if (typeof input === 'number' || typeof input === 'boolean') return input;
  if (input instanceof Error) {
    return {
      name: input.name,
      message: redactPii(input.message, seen),
    };
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactPii(item, seen));
  }
  if (typeof input === 'object') {
    if (seen.has(input)) return '[Circular]';
    seen.add(input);
    const out = {};
    for (const [key, value] of Object.entries(input)) {
      if (SENSITIVE_KEY_RE.test(key) && value !== null && value !== undefined) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactPii(value, seen);
      }
    }
    return out;
  }
  return String(input);
}

/**
 * Strict fail-closed gate aggregator: never returns PASS if any gate failed,
 * errored, was skipped, or any required gate did not execute with PASS.
 */
export function evaluateGateSummary(gates, options = {}) {
  const mode = options.mode ?? 'readonly_preflight';
  const hasServiceRole = Boolean(options.hasServiceRole);
  const requiredGateIds =
    options.requiredGateIds ??
    (mode === 'full_synthetic_e2e'
      ? FULL_REQUIRED_GATES
      : mode === 'readonly_qx_db'
        ? READONLY_QX_DB_REQUIRED_GATES
        : hasServiceRole || options.requireServiceRole
          ? [...READONLY_REQUIRED_GATES, 'gate0_qx_readonly']
          : READONLY_REQUIRED_GATES);

  if (!Array.isArray(gates) || gates.length === 0) {
    return {
      overallStatus: 'FAIL',
      passed: false,
      mode,
      totalGates: 0,
      passedGates: 0,
      failedGates: 0,
      skippedGates: 0,
      missingRequiredGates: [...requiredGateIds],
      failureReasons: ['no_gates_executed'],
    };
  }

  let passedGates = 0;
  let failedGates = 0;
  let skippedGates = 0;
  const gateMap = new Map();
  const failureReasons = [];

  for (const gate of gates) {
    const id = String(gate?.id ?? 'unknown');
    const status = String(gate?.status ?? 'FAIL').toUpperCase();
    gateMap.set(id, status);
    if (status === 'PASS') {
      passedGates += 1;
    } else if (status === 'SKIP') {
      skippedGates += 1;
      failureReasons.push(`gate_skipped:${id}`);
    } else {
      failedGates += 1;
      failureReasons.push(`gate_failed:${id}:${status}`);
    }
  }

  const missingRequiredGates = [];
  for (const reqId of requiredGateIds) {
    const status = gateMap.get(reqId);
    if (!status) {
      missingRequiredGates.push(reqId);
      failureReasons.push(`missing_required_gate:${reqId}`);
    } else if (status !== 'PASS' && !failureReasons.some((r) => r.includes(reqId))) {
      failureReasons.push(`required_gate_not_passed:${reqId}:${status}`);
    }
  }

  const passed =
    failedGates === 0 &&
    skippedGates === 0 &&
    missingRequiredGates.length === 0 &&
    passedGates === gates.length;

  return {
    overallStatus: passed ? 'PASS' : 'FAIL',
    passed,
    mode,
    totalGates: gates.length,
    passedGates,
    failedGates,
    skippedGates,
    missingRequiredGates,
    failureReasons,
  };
}

function assertCondition(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function sha256Hex(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readJsonSafe(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { rawText: redactPii(text.slice(0, 400)) };
  }
}

function unwrapApiData(payload) {
  if (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
    return payload.data;
  }
  return payload;
}

function createSupabaseClient({ supabaseUrl, anonKey, serviceRoleKey }) {
  const serviceHeaders = (extra = {}) => ({
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
    ...extra,
  });

  const actorHeaders = (bearerToken, extra = {}) => ({
    apikey: anonKey,
    ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
    'Content-Type': 'application/json',
    ...extra,
  });

  async function requestService(relPath, options = {}) {
    const res = await fetchWithTimeout(`${supabaseUrl}${relPath}`, {
      ...options,
      headers: serviceHeaders(options.headers ?? {}),
    });
    const body = await readJsonSafe(res);
    return { status: res.status, ok: res.ok, body };
  }

  async function selectRows(table, queryString) {
    const { status, ok, body } = await requestService(`/rest/v1/${table}?${queryString}`, {
      method: 'GET',
    });
    if (!ok) {
      throw new Error(`Supabase SELECT ${table} failed (${status}): ${JSON.stringify(redactPii(body))}`);
    }
    return Array.isArray(body) ? body : [];
  }

  async function patchRows(table, filterQuery, patchBody) {
    const { status, ok, body } = await requestService(`/rest/v1/${table}?${filterQuery}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patchBody),
    });
    if (!ok) {
      throw new Error(`Supabase PATCH ${table} failed (${status}): ${JSON.stringify(redactPii(body))}`);
    }
    return Array.isArray(body) ? body : [];
  }

  async function insertRows(table, payload, upsertConflict) {
    const query = upsertConflict ? `?on_conflict=${encodeURIComponent(upsertConflict)}` : '';
    const prefer = upsertConflict
      ? 'resolution=merge-duplicates,return=representation'
      : 'return=representation';
    const { status, ok, body } = await requestService(`/rest/v1/${table}${query}`, {
      method: 'POST',
      headers: { Prefer: prefer },
      body: JSON.stringify(payload),
    });
    if (!ok) {
      throw new Error(`Supabase INSERT ${table} failed (${status}): ${JSON.stringify(redactPii(body))}`);
    }
    return Array.isArray(body) ? body : [];
  }

  async function deleteRows(table, filterQuery) {
    const { status, ok, body } = await requestService(`/rest/v1/${table}?${filterQuery}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=representation' },
    });
    return { status, ok, body };
  }

  async function rpc(fnName, params = {}) {
    const { status, ok, body } = await requestService(`/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (!ok) {
      throw new Error(`Supabase RPC ${fnName} failed (${status}): ${JSON.stringify(redactPii(body))}`);
    }
    return body;
  }

  async function createSyntheticUser({ email, password, role, firstName, lastName }) {
    const { status, ok, body } = await requestService('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          role,
          first_name: firstName,
          last_name: lastName,
        },
      }),
    });
    if (!ok || !body?.id) {
      throw new Error(`Failed creating synthetic user (${status}): ${JSON.stringify(redactPii(body))}`);
    }
    return body;
  }

  async function signInWithPassword(email, password) {
    const res = await fetchWithTimeout(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: actorHeaders(null),
      body: JSON.stringify({ email, password }),
    });
    const body = await readJsonSafe(res);
    if (!res.ok || !body?.access_token) {
      throw new Error(`Sign-in failed (${res.status}): ${JSON.stringify(redactPii(body))}`);
    }
    return body.access_token;
  }

  async function queryAsActor(bearerToken, relPath) {
    const res = await fetchWithTimeout(`${supabaseUrl}${relPath}`, {
      method: 'GET',
      headers: actorHeaders(bearerToken),
    });
    const body = await readJsonSafe(res);
    return { status: res.status, ok: res.ok, body };
  }

  async function downloadStorageAsActor(bearerToken, objectPath, visibility = 'authenticated') {
    const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
    const res = await fetchWithTimeout(
      `${supabaseUrl}/storage/v1/object/${visibility}/medical-documents/${encodedPath}`,
      {
        method: 'GET',
        headers: {
          apikey: anonKey,
          ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
        },
      },
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { status: res.status, ok: res.ok, bytes };
  }

  async function deleteStorageObjects(prefixes) {
    if (!Array.isArray(prefixes) || prefixes.length === 0) {
      return { status: 200, ok: true, deleted: 0 };
    }
    const { status, ok, body } = await requestService('/storage/v1/object/medical-documents', {
      method: 'DELETE',
      body: JSON.stringify({ prefixes }),
    });
    return { status, ok, body, deleted: Array.isArray(body) ? body.length : 0 };
  }

  async function deleteAuthUser(userId) {
    return requestService(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  }

  async function banAuthUser(userId) {
    return requestService(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      body: JSON.stringify({ ban_duration: '876000h' }),
    });
  }

  return {
    requestService,
    selectRows,
    patchRows,
    insertRows,
    deleteRows,
    rpc,
    createSyntheticUser,
    signInWithPassword,
    queryAsActor,
    downloadStorageAsActor,
    deleteStorageObjects,
    deleteAuthUser,
    banAuthUser,
  };
}

async function runGate(id, name, fn) {
  const startedAt = Date.now();
  const checks = [];
  const check = (checkName, detail = {}) => {
    checks.push({
      name: checkName,
      status: 'PASS',
      detail: redactPii(detail),
    });
  };
  try {
    await fn(check);
    return {
      id,
      name,
      status: 'PASS',
      durationMs: Date.now() - startedAt,
      checks,
    };
  } catch (err) {
    return {
      id,
      name,
      status: 'FAIL',
      durationMs: Date.now() - startedAt,
      checks,
      error: redactPii(err instanceof Error ? err.message : String(err)),
    };
  }
}

/**
 * Identifies Cloudflare edge WAF/challenge HTTP 403 blocks from response headers only.
 */
export function classifyEdgeHttpBlock(res) {
  if (!res || res.status !== 403) return null;
  const cfMitigated = String(res.headers?.get?.('cf-mitigated') ?? '').trim().toLowerCase();
  const server = String(res.headers?.get?.('server') ?? '').trim().toLowerCase();
  if (cfMitigated || server.includes('cloudflare')) {
    return 'cloudflare_edge_waf_403';
  }
  return null;
}

function formatEdgeHttpStatus(res) {
  const edgeBlock = classifyEdgeHttpBlock(res);
  return edgeBlock ? `${res.status} (${edgeBlock})` : String(res.status);
}

async function executeGate0WebSurfaces(webUrls) {
  return runGate('gate0_web_surfaces', 'Web surfaces reachability (read-only)', async (check) => {
    const doctorSurface = webUrls.doctor === webUrls.www ? `${webUrls.doctor}/doctors` : `${webUrls.doctor}/`;
    const patientSurface = webUrls.patient === webUrls.www ? `${webUrls.patient}/patients` : `${webUrls.patient}/`;
    const surfaces = [
      { key: 'www', url: `${webUrls.www}/` },
      { key: 'www_login', url: `${webUrls.www}/auth/login` },
      { key: 'doctor', url: doctorSurface },
      { key: 'patient', url: patientSurface },
    ];
    for (const surface of surfaces) {
      const res = await fetchWithTimeout(surface.url, { method: 'GET', redirect: 'follow' });
      const html = await res.text();
      assertCondition(res.status === 200, `${surface.key} returned HTTP ${formatEdgeHttpStatus(res)}`);
      assertCondition(html.trim().length > 200, `${surface.key} rendered empty or truncated body`);
      check(`surface_${surface.key}`, { httpStatus: res.status, bytes: html.length });
    }
  });
}

async function executeGate0VerifyFailClosed(webUrls) {
  return runGate('gate0_verify_fail_closed', 'Public verification routes fail closed (read-only)', async (check) => {
    const cuirRes = await fetchWithTimeout(`${webUrls.www}/api/verify/INVALID_AR_PILOT_REF_000`, {
      method: 'GET',
    });
    const cuirBody = await readJsonSafe(cuirRes);
    assertCondition(
      cuirRes.status === 200 || cuirRes.status === 404,
      `/api/verify/INVALID_REF returned unexpected HTTP ${formatEdgeHttpStatus(cuirRes)}`,
    );
    assertCondition(
      cuirBody?.valid === false && cuirBody?.prescription === null && cuirBody?.certificate === null,
      `/api/verify/INVALID_REF did not fail closed: ${JSON.stringify(redactPii(cuirBody))}`,
    );
    check('verify_cuir_invalid_ref', { httpStatus: cuirRes.status, valid: cuirBody.valid });

    const docRes = await fetchWithTimeout(
      `${webUrls.www}/api/verify/documentos/INVALID_AR_PILOT_REF_000`,
      { method: 'GET' },
    );
    const docBody = await readJsonSafe(docRes);
    assertCondition(
      docRes.status === 200 || docRes.status === 404,
      `/api/verify/documentos/INVALID_REF returned unexpected HTTP ${formatEdgeHttpStatus(docRes)}`,
    );
    assertCondition(
      docBody?.registered === false,
      `/api/verify/documentos/INVALID_REF did not fail closed: ${JSON.stringify(redactPii(docBody))}`,
    );
    check('verify_documentos_invalid_ref', {
      httpStatus: docRes.status,
      registered: docBody.registered,
    });
  });
}

async function executeGate0QxReadonly(db) {
  return runGate('gate0_qx_readonly', 'Production qx schema, private bucket and presence readiness (read-only)', async (check) => {
    const bucketRes = await db.requestService('/storage/v1/bucket/medical-documents', {
      method: 'GET',
    });
    assertCondition(
      bucketRes.ok && bucketRes.body?.public === false,
      `medical-documents bucket must exist and be private (status=${bucketRes.status})`,
    );
    check('medical_documents_bucket_private', { public: bucketRes.body.public });

    for (const probe of READONLY_TABLE_PROBES) {
      const rows = await db.selectRows(probe.table, `select=${probe.select}&limit=1`);
      check(`table_readable_${probe.table}`, {
        select: probe.select,
        sampleRowCount: rows.length,
      });
    }

    const arCapacity = await db.rpc('get_country_on_duty_capacity', { p_care_country: 'AR' });
    assertCondition(
      typeof arCapacity === 'number' && Number.isInteger(arCapacity) && arCapacity >= 0,
      `get_country_on_duty_capacity('AR') returned invalid count: ${String(arCapacity)}`,
    );
    check('rpc_get_country_on_duty_capacity_AR', { count: arCapacity });

    const onlineByCountry = await db.rpc('admin_get_online_doctors_by_country', {});
    assertCondition(
      Array.isArray(onlineByCountry) && onlineByCountry.some((row) => row.care_country === 'AR'),
      'admin_get_online_doctors_by_country did not return AR summary',
    );
    check('rpc_admin_get_online_doctors_by_country', { rows: onlineByCountry });
  });
}

function isWormConstraintFailure(res) {
  const text = JSON.stringify(res?.body ?? '').toLowerCase();
  return (
    text.includes('23503') ||
    text.includes('immutable') ||
    text.includes('42501') ||
    text.includes('permission denied') ||
    text.includes('foreign key') ||
    text.includes('restrict')
  );
}

async function cleanupSyntheticFixtures(db, fixtures) {
  const report = {
    storageObjectsRequested: fixtures.storagePaths.length,
    storageDeleteStatus: null,
    hardDeletedUsers: [],
    wormTombstonedUsers: [],
    deletedClinicalTables: [],
    wormRetainedClinicalTables: [],
    errors: [],
  };

  const trackError = (step, detail) => {
    report.errors.push({ step, detail: redactPii(detail) });
  };

  // 1. Immediately take synthetic doctors off duty and remove ephemeral duty/presence state.
  for (const doctorId of fixtures.doctorIds) {
    await db.patchRows('doctor_duty_status', `doctor_id=eq.${doctorId}`, {
      is_on_duty: false,
      current_active_request_id: null,
    }).catch((err) => trackError('duty_off', err.message));
    await db.deleteRows('dispatch_offers', `doctor_id=eq.${doctorId}`);
    await db.deleteRows('doctor_presence', `doctor_id=eq.${doctorId}`);
    await db.deleteRows('doctor_on_duty_sessions', `doctor_id=eq.${doctorId}`);
    await db.deleteRows('doctor_duty_status', `doctor_id=eq.${doctorId}`);
    await db.deleteRows('doctor_licenses', `doctor_id=eq.${doctorId}`);
  }

  for (const doctorId of fixtures.doctorIds) {
    await db.deleteRows('doctor_patient', `doctor_id=eq.${doctorId}`);
  }

  // 2. Delete all Storage artifacts uploaded during Gate 1 / Gate 2.
  if (fixtures.storagePaths.length > 0) {
    const uniquePaths = [...new Set(fixtures.storagePaths)];
    const res = await db.deleteStorageObjects(uniquePaths);
    report.storageDeleteStatus = res.status;
    if (!res.ok) {
      trackError('storage_delete', `status=${res.status}`);
    }
  }

  // 3. Delete audit_logs for synthetic resources/users.
  for (const certId of fixtures.certificateIds) {
    await db.deleteRows('audit_logs', `resource_id=eq.${certId}`);
  }
  for (const uid of fixtures.userIds) {
    await db.deleteRows('audit_logs', `user_id=eq.${uid}`);
  }

  // 4. Delete or cancel/revoke issued clinical rows (honoring WORM triggers when enforced).
  for (const rxId of fixtures.prescriptionIds) {
    await db.deleteRows('dispensation_orders', `prescription_id=eq.${rxId}`);
    await db.deleteRows('farmalink_issue_attempts', `prescription_id=eq.${rxId}`);
    const rxDel = await db.deleteRows('prescriptions', `id=eq.${rxId}`);
    if (rxDel.ok) {
      report.deletedClinicalTables.push('prescriptions');
    } else if (isWormConstraintFailure(rxDel)) {
      await db.patchRows('prescriptions', `id=eq.${rxId}`, {
        status: 'cancelled',
        cancellation_reason: 'synthetic_e2e_cleanup',
      }).catch((err) => trackError('prescription_cancel', err.message));
      report.wormRetainedClinicalTables.push('prescriptions');
    } else {
      trackError('prescription_delete', `status=${rxDel.status}`);
    }
  }

  for (const certId of fixtures.certificateIds) {
    const certDel = await db.deleteRows('medical_certificates', `id=eq.${certId}`);
    if (certDel.ok) {
      report.deletedClinicalTables.push('medical_certificates');
    } else if (isWormConstraintFailure(certDel)) {
      await db.patchRows('medical_certificates', `id=eq.${certId}`, {
        status: 'revoked',
      }).catch((err) => trackError('certificate_revoke', err.message));
      report.wormRetainedClinicalTables.push('medical_certificates');
    } else {
      trackError('certificate_delete', `status=${certDel.status}`);
    }
  }

  // 5. Delete non-WORM doctors/patients/profiles, then auth users (or tombstone on WORM FK).
  for (const actor of fixtures.actors) {
    if (actor.doctorId) {
      const docDel = await db.deleteRows('doctors', `id=eq.${actor.doctorId}`);
      if (!docDel.ok && isWormConstraintFailure(docDel)) {
        await db.patchRows('doctors', `id=eq.${actor.doctorId}`, {
          active: false,
          license_number: 'PENDING',
          refeps_id: null,
          professional_address: null,
          signature_image_url: null,
          stamp_image_url: null,
        }).catch((err) => trackError('doctor_tombstone', err.message));
      } else if (!docDel.ok) {
        trackError('doctor_delete', `status=${docDel.status}`);
      }
    }

    if (actor.patientId) {
      const patDel = await db.deleteRows('patients', `id=eq.${actor.patientId}`);
      if (!patDel.ok && isWormConstraintFailure(patDel)) {
        await db.patchRows('patients', `id=eq.${actor.patientId}`, {
          active: false,
          dni: null,
          address: null,
        }).catch((err) => trackError('patient_tombstone', err.message));
      } else if (!patDel.ok) {
        trackError('patient_delete', `status=${patDel.status}`);
      }
    }

    await db.deleteRows('profiles', `user_id=eq.${actor.userId}`).then(async (profDel) => {
      if (!profDel.ok && isWormConstraintFailure(profDel)) {
        await db.patchRows('profiles', `user_id=eq.${actor.userId}`, {
          active: false,
          deleted_at: new Date().toISOString(),
          sss_validation_status: 'pending',
          fcm_token: null,
          first_name: 'Redacted',
          last_name: 'Synthetic',
        }).catch((err) => trackError('profile_tombstone', err.message));
      }
    });

    const authDel = await db.deleteAuthUser(actor.userId);
    if (authDel.ok) {
      report.hardDeletedUsers.push(actor.label);
    } else if (actor.issuedWormArtifact || isWormConstraintFailure(authDel)) {
      const banRes = await db.banAuthUser(actor.userId);
      if (!banRes.ok) {
        trackError('auth_ban', `${actor.label}: status=${banRes.status}`);
      } else {
        report.wormTombstonedUsers.push(actor.label);
      }
    } else {
      trackError('auth_delete', `${actor.label}: status=${authDel.status}`);
    }
  }

  return report;
}

async function runFullSyntheticE2E({ db, webUrls, runId }) {
  const password = `${crypto.randomBytes(18).toString('base64url')}!A1`;
  const digits = String(parseInt(runId.slice(0, 6), 16) % 900_000 + 100_000);
  const todayIso = new Date().toISOString().slice(0, 10);
  const fixtures = {
    actors: [],
    userIds: [],
    doctorIds: [],
    patientIds: [],
    prescriptionIds: [],
    certificateIds: [],
    storagePaths: [],
  };

  let doctorA;
  let doctorC;
  let patientA;
  let patientB;
  let certId;
  let certStoragePath;
  let certPdfSha256;
  let cleanupReport = null;

  async function provisionActor(spec) {
    const email = `pilot-e2e-${runId}-${spec.slug}@synthetic.autamedica.test`;
    const authUser = await db.createSyntheticUser({
      email,
      password,
      role: spec.role,
      firstName: spec.firstName,
      lastName: spec.lastName,
    });
    const userId = authUser.id;
    const actor = {
      label: spec.slug,
      role: spec.role,
      userId,
      email,
      doctorId: null,
      patientId: null,
      token: null,
      issuedWormArtifact: false,
    };
    fixtures.actors.push(actor);
    fixtures.userIds.push(userId);

    await db.patchRows('profiles', `user_id=eq.${userId}`, {
      role: spec.role,
      active: true,
      deleted_at: null,
      first_name: spec.firstName,
      last_name: spec.lastName,
      nationality_country_code: 'AR',
      residence_country_code: 'AR',
      ...(spec.role === 'doctor' ? { sss_validation_status: 'valid' } : {}),
    });

    if (spec.role === 'doctor') {
      const doctorRows = await db.selectRows('doctors', `select=id&user_id=eq.${userId}`);
      assertCondition(doctorRows.length === 1, `Expected trigger-created doctor row for ${spec.slug}`);
      const doctorId = doctorRows[0].id;
      actor.doctorId = doctorId;
      fixtures.doctorIds.push(doctorId);

      await db.patchRows('doctors', `id=eq.${doctorId}`, {
        license_type: 'MN',
        license_number: spec.licenseNumber,
        uf_brazil: null,
        specialty: 'Clinica Medica',
        active: true,
        refeps_id: `REFEPS-AR-${spec.licenseNumber}`,
        professional_address: 'Av. Corrientes 1234, CABA',
      });
      await db.insertRows('doctor_licenses', {
        doctor_id: doctorId,
        license_number: spec.licenseNumber,
        license_type: 'MN',
        status: 'active',
      });
    } else {
      const patientRows = await db.selectRows('patients', `select=id&user_id=eq.${userId}`);
      assertCondition(patientRows.length === 1, `Expected trigger-created patient row for ${spec.slug}`);
      const patientId = patientRows[0].id;
      actor.patientId = patientId;
      fixtures.patientIds.push(patientId);

      await db.patchRows('patients', `id=eq.${patientId}`, {
        care_country: 'AR',
        dni: spec.dni,
        address: 'Av. Santa Fe 1500, CABA',
        birth_date: '1990-05-15',
        gender: 'female',
        active: true,
      });
    }

    actor.token = await db.signInWithPassword(email, password);
    return actor;
  }

  const gates = [];
  try {
    gates.push(await executeGate0WebSurfaces(webUrls));
    gates.push(await executeGate0VerifyFailClosed(webUrls));
    gates.push(await executeGate0QxReadonly(db));

    doctorA = await provisionActor({
      slug: 'doc-a',
      role: 'doctor',
      firstName: 'Ana',
      lastName: 'Piloto',
      licenseNumber: `99${digits}`,
    });
    doctorC = await provisionActor({
      slug: 'doc-c',
      role: 'doctor',
      firstName: 'Carlos',
      lastName: 'Aislado',
      licenseNumber: `98${digits}`,
    });
    patientA = await provisionActor({
      slug: 'pat-a',
      role: 'patient',
      firstName: 'Lucia',
      lastName: 'Piloto',
      dni: `99${digits}`,
    });
    patientB = await provisionActor({
      slug: 'pat-b',
      role: 'patient',
      firstName: 'Marcos',
      lastName: 'Aislado',
      dni: `98${digits}`,
    });

    await db.insertRows(
      'doctor_patient',
      {
        doctor_id: doctorA.doctorId,
        patient_id: patientA.patientId,
        status: 'active',
        ended_at: null,
      },
      'doctor_id,patient_id',
    );

    const pngBase64DataUrl = `data:image/png;base64,${Buffer.from(MINIMAL_VALID_PNG_BYTES).toString('base64')}`;

    // Gate 1: AR Prescription + Certificate E2E
    gates.push(
      await runGate(
        'gate1_ar_clinical_issuance',
        'AR prescription & electronic certificate issuance, PDF integrity and zero-PHI verification',
        async (check) => {
          for (const assetType of ['signature', 'stamp']) {
            const uploadRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/signature`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${doctorA.token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ type: assetType, image: pngBase64DataUrl }),
            });
            const uploadBody = await readJsonSafe(uploadRes);
            const uploadData = unwrapApiData(uploadBody);
            assertCondition(
              uploadRes.status === 200 && Boolean(uploadData?.url),
              `${assetType} upload returned ${uploadRes.status}: ${JSON.stringify(redactPii(uploadBody))}`,
            );
            fixtures.storagePaths.push(`${doctorA.userId}/signatures/${doctorA.doctorId}/${assetType}.png`);
            check(`doctor_${assetType}_uploaded`, { status: uploadRes.status, type: assetType });
          }

          // Prescription create + issue
          const createRxRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/prescriptions`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${doctorA.token}`,
              'Content-Type': 'application/json',
              'Idempotency-Key': `pilot-rx-${runId}`,
            },
            body: JSON.stringify({
              patient_id: patientA.patientId,
              country_code: 'AR',
              medication_name: 'Paracetamol 500mg',
              dosage: '500 mg',
              frequency: 'Cada 8 horas',
              duration: '3 dias',
              instructions: 'Tomar con agua luego de las comidas',
              diagnosis: 'Cuadro clinico sintetico de verificacion',
            }),
          });
          const createRxJson = await readJsonSafe(createRxRes);
          const rxCreated = unwrapApiData(createRxJson);
          assertCondition(
            createRxRes.status === 201 && rxCreated?.id,
            `Prescription create failed (${createRxRes.status}): ${JSON.stringify(redactPii(createRxJson))}`,
          );
          const rxId = rxCreated.id;
          fixtures.prescriptionIds.push(rxId);
          check('prescription_draft_created', { status: createRxRes.status });

          const issueRxRes = await fetchWithTimeout(
            `${webUrls.doctor}/api/doctors/prescriptions/${rxId}/issue`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${doctorA.token}`,
                'Content-Type': 'application/json',
              },
            },
          );
          const issueRxJson = await readJsonSafe(issueRxRes);
          const rxIssued = unwrapApiData(issueRxJson);
          assertCondition(
            issueRxRes.status === 200 && rxIssued?.cuir && (rxIssued.status === 'active' || rxIssued.status === 'sent'),
            `Prescription issue failed (${issueRxRes.status}): ${JSON.stringify(redactPii(issueRxJson))}`,
          );
          doctorA.issuedWormArtifact = true;
          patientA.issuedWormArtifact = true;

          const rxRows = await db.selectRows(
            'prescriptions',
            `select=id,status,cuir,signed_pdf_url,pdf_storage_path,pdf_sha256,pdf_byte_length,signature_method&id=eq.${rxId}`,
          );
          assertCondition(rxRows.length === 1 && rxRows[0].pdf_storage_path, 'Prescription storage evidence missing in DB');
          fixtures.storagePaths.push(rxRows[0].pdf_storage_path);
          check('prescription_issued_cuir', {
            status: rxRows[0].status,
            signatureMethod: rxRows[0].signature_method,
          });

          // Download prescription PDF as doctor and patient
          const docRxPdfRes = await fetchWithTimeout(
            `${webUrls.doctor}/api/doctors/prescriptions/${rxId}/pdf`,
            { method: 'GET', headers: { Authorization: `Bearer ${doctorA.token}` } },
          );
          assertCondition(docRxPdfRes.status === 200, `Doctor prescription PDF returned ${docRxPdfRes.status}`);
          const docRxBytes = new Uint8Array(await docRxPdfRes.arrayBuffer());
          const rxSha256 = sha256Hex(docRxBytes);
          const docRxHeaderSha = docRxPdfRes.headers.get('x-content-sha256');
          assertCondition(Buffer.from(docRxBytes.slice(0, 5)).toString('ascii') === '%PDF-', 'Prescription PDF missing %PDF- header');
          assertCondition(docRxHeaderSha === rxSha256, 'Prescription PDF X-Content-SHA256 mismatch');
          assertCondition(docRxPdfRes.headers.get('x-pdf-integrity') === 'verified', 'Prescription PDF X-PDF-Integrity not verified');
          const imageXObjectCount = (Buffer.from(docRxBytes).toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length;
          assertCondition(imageXObjectCount >= 2, `Expected embedded PNG graphic assets in prescription PDF, found ${imageXObjectCount}`);
          check('prescription_pdf_doctor_download_and_assets', {
            bytes: docRxBytes.byteLength,
            imageXObjectCount,
            integrity: docRxPdfRes.headers.get('x-pdf-integrity'),
          });

          const patRxPdfRes = await fetchWithTimeout(
            `${webUrls.patient}/api/patients/prescriptions/${rxId}/pdf`,
            { method: 'GET', headers: { Authorization: `Bearer ${patientA.token}` } },
          );
          assertCondition(patRxPdfRes.status === 200, `Patient prescription PDF returned ${patRxPdfRes.status}`);
          const patRxBytes = new Uint8Array(await patRxPdfRes.arrayBuffer());
          assertCondition(sha256Hex(patRxBytes) === rxSha256, 'Patient prescription PDF hash differs from doctor PDF');
          check('prescription_pdf_patient_download', { bytes: patRxBytes.byteLength });

          // Public verify prescription without PHI leakage
          const verifyRxRes = await fetchWithTimeout(`${webUrls.www}/api/verify/${encodeURIComponent(rxIssued.cuir)}`);
          const verifyRxJson = await readJsonSafe(verifyRxRes);
          const verifyRxText = JSON.stringify(verifyRxJson);
          assertCondition(
            verifyRxRes.status === 200 && verifyRxJson?.valid === true && verifyRxJson?.documentType === 'prescription',
            `Public prescription verify failed: ${JSON.stringify(redactPii(verifyRxJson))}`,
          );
          assertCondition(
            verifyRxJson.prescription?.patientName === 'Datos reservados' &&
              !verifyRxText.includes(patientA.email) &&
              !verifyRxText.includes(`99${digits}`),
            'Public prescription verify leaked patient PHI',
          );
          check('prescription_public_verify_zero_phi', {
            patientName: verifyRxJson.prescription?.patientName,
            signatureMethod: verifyRxJson.prescription?.signatureMethod,
          });

          const verifyDocRxRes = await fetchWithTimeout(
            `${webUrls.www}/api/verify/documentos/${encodeURIComponent(rxIssued.cuir)}?sha256=${rxSha256}`,
          );
          const verifyDocRxJson = await readJsonSafe(verifyDocRxRes);
          assertCondition(
            verifyDocRxRes.status === 200 && verifyDocRxJson?.registered === true && verifyDocRxJson?.verified === true,
            'Public documentos sha256 verification failed for prescription',
          );
          const mismatchRxRes = await fetchWithTimeout(
            `${webUrls.www}/api/verify/documentos/${encodeURIComponent(rxIssued.cuir)}?sha256=${'0'.repeat(64)}`,
          );
          const mismatchRxJson = await readJsonSafe(mismatchRxRes);
          assertCondition(
            mismatchRxJson?.registered === true && mismatchRxJson?.verified === false,
            'Public documentos sha256 mismatch check did not reject tampered hash',
          );
          check('prescription_public_hash_verify', { verified: true, tamperedRejected: true });

          // Certificate create + review + issue
          const createCertRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/certificates`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${doctorA.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              patient_id: patientA.patientId,
              certificate_type: 'constancia_atencion',
              days_of_rest: 0,
              rest_hours: 0,
              start_date: todayIso,
              diagnosis: null,
              hide_diagnosis: true,
              observations: 'Constancia clinica sintetica de verificacion piloto AR',
              country_code: 'AR',
            }),
          });
          const createCertJson = await readJsonSafe(createCertRes);
          const certCreated = unwrapApiData(createCertJson);
          assertCondition(
            createCertRes.status === 201 && certCreated?.id,
            `Certificate create failed (${createCertRes.status}): ${JSON.stringify(redactPii(createCertJson))}`,
          );
          certId = certCreated.id;
          fixtures.certificateIds.push(certId);
          check('certificate_draft_created', { status: createCertRes.status });

          const reviewCertRes = await fetchWithTimeout(
            `${webUrls.doctor}/api/doctors/certificates/${certId}/issue`,
            { method: 'GET', headers: { Authorization: `Bearer ${doctorA.token}` } },
          );
          const reviewCertJson = await readJsonSafe(reviewCertRes);
          const reviewCertData = unwrapApiData(reviewCertJson);
          assertCondition(
            reviewCertRes.status === 200 && /^[a-f0-9]{64}$/.test(reviewCertData?.snapshotHash ?? ''),
            `Certificate review failed (${reviewCertRes.status}): ${JSON.stringify(redactPii(reviewCertJson))}`,
          );

          const issueCertRes = await fetchWithTimeout(
            `${webUrls.doctor}/api/doctors/certificates/${certId}/issue`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${doctorA.token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ confirmed: true, snapshotHash: reviewCertData.snapshotHash }),
            },
          );
          const issueCertJson = await readJsonSafe(issueCertRes);
          const certIssued = unwrapApiData(issueCertJson);
          assertCondition(
            issueCertRes.status === 200 &&
              certIssued?.status === 'signed' &&
              certIssued?.signature_method === 'electronic_verified' &&
              certIssued?.signed_pdf_url,
            `Certificate issue failed (${issueCertRes.status}): ${JSON.stringify(redactPii(issueCertJson))}`,
          );
          certStoragePath = certIssued.signed_pdf_url;
          fixtures.storagePaths.push(certStoragePath);

          const certIssuanceRows = await db.selectRows(
            'medical_certificate_electronic_issuances',
            `select=certificate_id,pdf_hash,pdf_path&certificate_id=eq.${certId}`,
          );
          assertCondition(
            certIssuanceRows.length === 1 && certIssuanceRows[0].pdf_hash === certIssued.signature_hash,
            'Certificate electronic issuance evidence missing or mismatched',
          );
          check('certificate_issued_electronic_verified', {
            signatureMethod: certIssued.signature_method,
            storageBucket: 'medical-documents',
          });

          const docCertPdfRes = await fetchWithTimeout(
            `${webUrls.doctor}/api/doctors/certificates/${certId}/pdf`,
            { method: 'GET', headers: { Authorization: `Bearer ${doctorA.token}` } },
          );
          assertCondition(docCertPdfRes.status === 200, `Doctor certificate PDF returned ${docCertPdfRes.status}`);
          const docCertBytes = new Uint8Array(await docCertPdfRes.arrayBuffer());
          certPdfSha256 = sha256Hex(docCertBytes);
          assertCondition(Buffer.from(docCertBytes.slice(0, 5)).toString('ascii') === '%PDF-', 'Certificate PDF missing %PDF- header');
          assertCondition(certPdfSha256 === certIssued.signature_hash, 'Certificate PDF SHA-256 mismatch against signature_hash');
          const certImgCount = (Buffer.from(docCertBytes).toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length;
          assertCondition(certImgCount >= 2, `Expected embedded PNG graphic assets in certificate PDF, found ${certImgCount}`);
          check('certificate_pdf_integrity_and_assets', {
            bytes: docCertBytes.byteLength,
            imageXObjectCount: certImgCount,
          });

          // Public verify certificate without PHI leakage
          const verifyCertRes = await fetchWithTimeout(`${webUrls.www}/api/verify/${encodeURIComponent(certIssued.cuir)}`);
          const verifyCertJson = await readJsonSafe(verifyCertRes);
          const verifyCertText = JSON.stringify(verifyCertJson);
          assertCondition(
            verifyCertRes.status === 200 && verifyCertJson?.valid === true && verifyCertJson?.documentType === 'certificate',
            `Public certificate verify failed: ${JSON.stringify(redactPii(verifyCertJson))}`,
          );
          assertCondition(
            verifyCertJson.certificate?.patientName === 'Datos reservados' &&
              !verifyCertText.includes(patientA.email) &&
              !verifyCertText.includes(`99${digits}`),
            'Public certificate verify leaked patient PHI',
          );
          check('certificate_public_verify_zero_phi', {
            patientName: verifyCertJson.certificate?.patientName,
          });

          const verifyDocCertRes = await fetchWithTimeout(
            `${webUrls.www}/api/verify/documentos/${encodeURIComponent(certIssued.cuir)}?sha256=${certPdfSha256}`,
          );
          const verifyDocCertJson = await readJsonSafe(verifyDocCertRes);
          assertCondition(
            verifyDocCertRes.status === 200 && verifyDocCertJson?.registered === true && verifyDocCertJson?.verified === true,
            'Public documentos sha256 verification failed for certificate',
          );

          const auditRows = await db.selectRows(
            'audit_logs',
            `select=id,action,resource_type&resource_id=eq.${certId}`,
          );
          assertCondition(auditRows.length >= 1, 'Expected audit_logs entry for certificate access');
          check('audit_logs_recorded', { count: auditRows.length });
        },
      ),
    );

    // Gate 2: RLS & Private Certificate Storage Matrix
    gates.push(
      await runGate(
        'gate2_rls_certificate_storage',
        'Private medical-documents bucket + medical_certificates RLS matrix (API, DB, Storage)',
        async (check) => {
          assertCondition(Boolean(certId && certStoragePath), 'Gate 1 certificate required for Gate 2');

          // Web API /api/doctors/certificates/:id/pdf matrix
          const apiActors = [
            { label: 'patientA', token: patientA.token, expected: 200 },
            { label: 'doctorA', token: doctorA.token, expected: 200 },
            { label: 'patientB', token: patientB.token, expected: 404 },
            { label: 'doctorC', token: doctorC.token, expected: 404 },
            { label: 'anon', token: null, expected: 401 },
          ];
          for (const actor of apiActors) {
            const headers = actor.token ? { Authorization: `Bearer ${actor.token}` } : {};
            const res = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/certificates/${certId}/pdf`, {
              method: 'GET',
              headers,
            });
            assertCondition(
              res.status === actor.expected,
              `API certificate PDF ${actor.label}: expected HTTP ${actor.expected}, got ${res.status}`,
            );
            if (actor.expected === 200) {
              const bytes = new Uint8Array(await res.arrayBuffer());
              assertCondition(sha256Hex(bytes) === certPdfSha256, `API PDF hash mismatch for ${actor.label}`);
            }
            check(`api_pdf_${actor.label}`, { httpStatus: res.status });
          }

          // Direct PostgREST DB RLS matrix
          const dbActors = [
            { label: 'patientA', token: patientA.token, expectRows: 1 },
            { label: 'doctorA', token: doctorA.token, expectRows: 1 },
            { label: 'patientB', token: patientB.token, expectRows: 0 },
            { label: 'doctorC', token: doctorC.token, expectRows: 0 },
            { label: 'anon', token: null, expectRows: 0 },
          ];
          for (const actor of dbActors) {
            const res = await db.queryAsActor(
              actor.token,
              `/rest/v1/medical_certificates?select=id&id=eq.${certId}`,
            );
            if (actor.expectRows > 0) {
              assertCondition(
                res.ok && Array.isArray(res.body) && res.body.length === actor.expectRows,
                `DB RLS ${actor.label}: expected ${actor.expectRows} rows, got status=${res.status} body=${JSON.stringify(redactPii(res.body))}`,
              );
              check(`db_rls_${actor.label}`, { rows: res.body.length });
            } else {
              const rowCount = Array.isArray(res.body) ? res.body.length : 0;
              assertCondition(
                rowCount === 0 && (res.ok || res.status === 401 || res.status === 403),
                `DB RLS ${actor.label}: expected 0 rows / denied, got status=${res.status} rows=${rowCount}`,
              );
              check(`db_rls_${actor.label}`, { status: res.status, rows: rowCount });
            }
          }

          // Direct Storage RLS matrix
          const storageActors = [
            { label: 'patientA', token: patientA.token, expectAllow: true },
            { label: 'doctorA', token: doctorA.token, expectAllow: true },
            { label: 'patientB', token: patientB.token, expectAllow: false },
            { label: 'doctorC', token: doctorC.token, expectAllow: false },
            { label: 'anon', token: null, expectAllow: false },
          ];
          for (const actor of storageActors) {
            const res = await db.downloadStorageAsActor(actor.token, certStoragePath, 'authenticated');
            if (actor.expectAllow) {
              assertCondition(
                res.ok && sha256Hex(res.bytes) === certPdfSha256,
                `Storage RLS ${actor.label}: expected 200 matching PDF, got ${res.status}`,
              );
            } else {
              assertCondition(
                !res.ok && res.status >= 400,
                `Storage RLS ${actor.label}: expected access denial >=400, got ${res.status}`,
              );
            }
            check(`storage_rls_${actor.label}`, { httpStatus: res.status, allowed: res.ok });
          }

          const publicDownload = await db.downloadStorageAsActor(null, certStoragePath, 'public');
          assertCondition(
            !publicDownload.ok && publicDownload.status >= 400,
            `Public bucket URL unexpectedly succeeded (${publicDownload.status})`,
          );
          check('storage_public_url_denied', { httpStatus: publicDownload.status });
        },
      ),
    );

    // Gate 3: Live Presence & Dispatch Eligibility Gate
    gates.push(
      await runGate(
        'gate3_presence_dispatch_gate',
        'Live doctor presence dispatch gate (on-duty + fresh <=120s vs stale+FCM vs off-duty)',
        async (check) => {
          const activeSearchRows = await db.selectRows(
            'pharmacy_dispatch_requests',
            'select=id&status=eq.searching&care_country=eq.AR&limit=1',
          );
          assertCondition(
            activeSearchRows.length === 0,
            'active_ar_dispatch_search_in_progress: refusing synthetic on-duty toggle while a real AR patient is searching',
          );

          const capOff0 = await db.rpc('get_country_on_duty_capacity', { p_care_country: 'AR' });

          let capOn = 0;
          let capStaleWithFcm = 0;
          let capRefreshed = 0;
          try {
            const toggleOnRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/on-duty/toggle`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${doctorA.token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ onDuty: true }),
            });
            const toggleOnJson = unwrapApiData(await readJsonSafe(toggleOnRes));
            assertCondition(
              toggleOnRes.status === 200 && toggleOnJson?.onDuty === true,
              `On-duty toggle ON failed (${toggleOnRes.status}): ${JSON.stringify(redactPii(toggleOnJson))}`,
            );

            const hbDutyRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/on-duty/heartbeat`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${doctorA.token}` },
            });
            assertCondition(hbDutyRes.status === 200, `On-duty heartbeat failed (${hbDutyRes.status})`);

            const hbPresenceRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/presence/heartbeat`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${doctorA.token}` },
            });
            const hbPresenceJson = unwrapApiData(await readJsonSafe(hbPresenceRes));
            assertCondition(
              hbPresenceRes.status === 200 && hbPresenceJson?.online === true,
              `Presence heartbeat failed (${hbPresenceRes.status})`,
            );

            const dutyRows = await db.selectRows(
              'doctor_duty_status',
              `select=doctor_id,is_on_duty,last_heartbeat_at&doctor_id=eq.${doctorA.doctorId}`,
            );
            assertCondition(
              dutyRows.length === 1 && dutyRows[0].is_on_duty === true && Boolean(dutyRows[0].last_heartbeat_at),
              'doctor_duty_status row missing or not on-duty after toggle+heartbeat',
            );

            capOn = await db.rpc('get_country_on_duty_capacity', { p_care_country: 'AR' });
            assertCondition(
              capOn >= capOff0 + 1,
              `Expected AR dispatch capacity to increase when synthetic doctor went on duty (before=${capOff0}, after=${capOn})`,
            );
            const onlineSummary = await db.rpc('admin_get_online_doctors_by_country', {});
            const arOnline = onlineSummary.find((row) => row.care_country === 'AR');
            assertCondition(Number(arOnline?.online_count ?? 0) >= 1, 'Expected >=1 AR online doctor in admin summary');
            check('on_duty_fresh_heartbeat_eligible', { capBefore: capOff0, capOn, arOnlineCount: arOnline.online_count });

            // Stale heartbeat (>120s) + FCM token MUST NOT be eligible
            const staleTimestamp = new Date(Date.now() - 5 * 60_000).toISOString();
            await db.patchRows('doctor_duty_status', `doctor_id=eq.${doctorA.doctorId}`, {
              is_on_duty: true,
              last_heartbeat_at: staleTimestamp,
            });
            await db.patchRows('profiles', `user_id=eq.${doctorA.userId}`, {
              fcm_token: `synthetic-fcm-ineligible-${runId}`,
            });
            capStaleWithFcm = await db.rpc('get_country_on_duty_capacity', { p_care_country: 'AR' });
            assertCondition(
              capStaleWithFcm < capOn,
              `Expected stale heartbeat + FCM token to become INELIGIBLE (capOn=${capOn}, capStaleWithFcm=${capStaleWithFcm})`,
            );
            check('stale_heartbeat_with_fcm_rejected', { capOn, capStaleWithFcm });

            // Refresh heartbeat -> eligible again
            const hbRefreshRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/on-duty/heartbeat`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${doctorA.token}` },
            });
            assertCondition(hbRefreshRes.status === 200, `Heartbeat refresh failed (${hbRefreshRes.status})`);
            capRefreshed = await db.rpc('get_country_on_duty_capacity', { p_care_country: 'AR' });
            assertCondition(
              capRefreshed > capStaleWithFcm,
              `Expected fresh heartbeat to restore dispatch eligibility (capStale=${capStaleWithFcm}, capRefreshed=${capRefreshed})`,
            );
          } finally {
            await fetchWithTimeout(`${webUrls.doctor}/api/doctors/on-duty/toggle`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${doctorA.token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ onDuty: false }),
            }).catch(() => undefined);
          }

          // Off-duty + fresh presence heartbeat MUST NOT be eligible
          const toggleOffVerifyRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/on-duty/toggle`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${doctorA.token}` },
          });
          const toggleOffJson = unwrapApiData(await readJsonSafe(toggleOffVerifyRes));
          assertCondition(
            toggleOffVerifyRes.status === 200 && toggleOffJson?.onDuty === false,
            `On-duty toggle OFF failed (${toggleOffVerifyRes.status})`,
          );
          const hbPresenceWhileOffRes = await fetchWithTimeout(`${webUrls.doctor}/api/doctors/presence/heartbeat`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${doctorA.token}` },
          });
          assertCondition(hbPresenceWhileOffRes.status === 200, 'Presence heartbeat while off-duty failed');

          const capOffFinal = await db.rpc('get_country_on_duty_capacity', { p_care_country: 'AR' });
          assertCondition(
            capOffFinal < capRefreshed,
            `Expected off-duty + fresh presence heartbeat to be INELIGIBLE (capRefreshed=${capRefreshed}, capOffFinal=${capOffFinal})`,
          );
          const syntheticOffers = await db.selectRows(
            'dispatch_offers',
            `select=id&doctor_id=eq.${doctorA.doctorId}`,
          );
          assertCondition(
            syntheticOffers.length === 0,
            'Synthetic on-duty window unexpectedly received a live dispatch offer',
          );
          check('off_duty_fresh_presence_rejected', { capRefreshed, capOffFinal, dispatchOffers: 0 });
        },
      ),
    );
  } finally {
    cleanupReport = await cleanupSyntheticFixtures(db, fixtures);
  }

  return { gates, cleanupReport };
}

function renderMarkdownReport(report) {
  const lines = [
    '# AR Pilot 4-Gates Production Verification Report',
    '',
    `- **Run ID**: \`${report.runId}\``,
    `- **Mode**: \`${report.mode}\``,
    `- **Project ID**: \`${report.target.projectId}\``,
    `- **Timestamp (UTC)**: \`${report.generatedAt}\``,
    `- **Overall Status**: **${report.summary.overallStatus}**`,
    `- **Gates Passed**: ${report.summary.passedGates} / ${report.summary.totalGates}`,
    '',
    '## Gate Outcomes',
    '',
    '| Gate | Status | Duration (ms) | Checks | Notes |',
    '| --- | --- | ---: | ---: | --- |',
  ];

  for (const gate of report.gates) {
    const notes = gate.error ? `Error: ${gate.error}` : 'OK';
    lines.push(
      `| \`${gate.id}\` | **${gate.status}** | ${gate.durationMs ?? 0} | ${(gate.checks ?? []).length} | ${notes} |`,
    );
  }

  if (report.cleanup) {
    lines.push(
      '',
      '## Synthetic Fixture Cleanup',
      '',
      `- Hard-deleted synthetic auth users: ${report.cleanup.hardDeletedUsers.length}`,
      `- WORM-protected tombstoned/banned synthetic actors: ${report.cleanup.wormTombstonedUsers.length}`,
      `- Storage objects requested for deletion: ${report.cleanup.storageObjectsRequested} (status=${report.cleanup.storageDeleteStatus})`,
      `- Cleanup errors: ${report.cleanup.errors.length}`,
    );
  }

  if (report.summary.failureReasons.length > 0) {
    lines.push('', '## Failure Reasons', '');
    for (const reason of report.summary.failureReasons) {
      lines.push(`- \`${reason}\``);
    }
  }

  return `${lines.join('\n')}\n`;
}

function parseCliArgs(argv) {
  let mode = 'readonly_preflight';
  let outDir = 'reports';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mode' && argv[i + 1]) {
      mode = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--mode=')) {
      mode = arg.slice('--mode='.length);
    } else if (arg === '--out-dir' && argv[i + 1]) {
      outDir = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--out-dir=')) {
      outDir = arg.slice('--out-dir='.length);
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }
  if (!SUPPORTED_MODES.has(mode)) {
    throw new Error(`Unsupported mode "${mode}". Allowed: ${[...SUPPORTED_MODES].join(', ')}`);
  }
  return { mode, outDir };
}

function resolveStagingWebUrls(env) {
  const base = String(env.STAGING_WEB_URL ?? env.E2E_WWW_URL ?? '').trim().replace(/\/+$/, '');
  const www = String(env.STAGING_WWW_URL ?? base).trim().replace(/\/+$/, '');
  const doctor = String(env.STAGING_DOCTOR_URL ?? env.E2E_DOCTOR_URL ?? www).trim().replace(/\/+$/, '');
  const patient = String(env.STAGING_PATIENT_URL ?? env.E2E_PATIENT_URL ?? www).trim().replace(/\/+$/, '');
  return { www, doctor, patient };
}

export async function runVerifier(options = {}) {
  const mode = options.mode ?? 'readonly_preflight';
  if (!SUPPORTED_MODES.has(mode)) {
    throw new Error(`Unsupported mode "${mode}"`);
  }
  const env = options.env ?? process.env;
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  const anonKey = String(env.PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  const runId = crypto.randomBytes(6).toString('hex');

  let target;
  let webUrls;
  let environment;
  let gates = [];
  let cleanup = null;

  if (mode === 'readonly_preflight' || mode === 'readonly_qx_db') {
    environment = mode === 'readonly_qx_db' ? 'production-qx-db-readonly' : 'production-readonly';
    webUrls = DEFAULT_WEB_URLS;
    target = assertProductionTarget({
      SUPABASE_PROJECT_ID: env.SUPABASE_PROJECT_ID,
      PUBLIC_SUPABASE_URL: env.PUBLIC_SUPABASE_URL,
      webUrls,
    });
    if (mode === 'readonly_preflight') {
      gates.push(await executeGate0WebSurfaces(webUrls));
      gates.push(await executeGate0VerifyFailClosed(webUrls));
    }
    if (mode === 'readonly_qx_db' && !serviceRoleKey) {
      throw new Error('readonly_qx_db requires admin credentials');
    }
    if (serviceRoleKey) {
      const db = createSupabaseClient({
        supabaseUrl: target.supabaseUrl,
        anonKey,
        serviceRoleKey,
      });
      gates.push(await executeGate0QxReadonly(db));
    }
  } else {
    environment = 'staging-isolated';
    webUrls = resolveStagingWebUrls(env);
    target = assertStagingTarget({
      SUPABASE_PROJECT_ID: env.SUPABASE_PROJECT_ID,
      PUBLIC_SUPABASE_URL: env.PUBLIC_SUPABASE_URL,
      webUrls,
    });
    if (!serviceRoleKey || !anonKey) {
      throw new Error(
        'full_synthetic_e2e requires SUPABASE_SERVICE_ROLE_KEY and PUBLIC_SUPABASE_ANON_KEY',
      );
    }
    const db = createSupabaseClient({
      supabaseUrl: target.supabaseUrl,
      anonKey,
      serviceRoleKey,
    });
    const fullResult = await runFullSyntheticE2E({
      db,
      webUrls,
      runId,
    });
    gates = fullResult.gates;
    cleanup = fullResult.cleanupReport;
  }

  const summary = evaluateGateSummary(gates, {
    mode,
    hasServiceRole: Boolean(serviceRoleKey),
    requireServiceRole: mode !== 'readonly_preflight',
  });

  if (cleanup && cleanup.errors.length > 0) {
    summary.overallStatus = 'FAIL';
    summary.passed = false;
    summary.failureReasons.push('synthetic_cleanup_errors');
  }

  return redactPii({
    runId,
    mode,
    environment,
    target: {
      projectId: target.projectId,
      supabaseUrl: target.supabaseUrl,
    },
    generatedAt: new Date().toISOString(),
    summary,
    gates,
    cleanup,
  });
}

async function main() {
  const { mode, outDir } = parseCliArgs(process.argv.slice(2));
  const report = await runVerifier({ mode });

  await fs.mkdir(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'ar-pilot-gates-report.json');
  const mdPath = path.join(outDir, 'ar-pilot-gates-report.md');
  await fs.writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await fs.writeFile(mdPath, renderMarkdownReport(report), 'utf8');

  process.stdout.write(
    `[ar-pilot-gates] mode=${report.mode} status=${report.summary.overallStatus} passed=${report.summary.passedGates}/${report.summary.totalGates} report=${jsonPath}\n`,
  );

  if (!report.summary.passed) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    process.stderr.write(
      `[ar-pilot-gates] fatal: ${redactPii(err instanceof Error ? err.message : String(err))}\n`,
    );
    process.exit(1);
  });
}
