/**
 * Server-only reader and search service for `public.farmalink_ar_presentations`.
 *
 * Security & fail-closed contract (Ref #1476):
 * - The table has RLS enabled with zero public policies and no grants to anon/authenticated.
 * - Callers MUST pass a server-side admin SupabaseClient (never browser/anon).
 * - Issuance resolution fails closed (`FarmalinkMappingError('items.0.farmalinkCodes')`)
 *   when no unique exact row matches, on ambiguity (>1 row), on blocked match states,
 *   on free-text exceptions, or on database errors. Never infer codes from free text.
 * - Browser-facing search options intentionally omit `codDroga` so the private crosswalk
 *   is never exposed to clients; `codDroga` is resolved strictly server-side at issuance.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';

export const FARMALINK_AR_PRESENTATIONS_TABLE = 'farmalink_ar_presentations';
export const FARMALINK_CATALOG_ITEM_PREFIX = 'farmalink:';
export const FARMALINK_AR_SEARCH_MIN_QUERY = 2;
export const FARMALINK_AR_SEARCH_MAX_QUERY = 80;
export const FARMALINK_AR_SEARCH_DEFAULT_LIMIT = 15;
export const FARMALINK_AR_SEARCH_MAX_LIMIT = 25;

const BLOCKED_MATCH_STATES = new Set([
  'excluded',
  'rejected',
  'invalid',
  'ambiguous',
  'unmatched',
]);

export interface FarmalinkArPresentationRow {
  cod_producto: string;
  cod_droga: string;
  principio_activo: string;
  marca: string | null;
  presentacion: string;
  laboratorio: string | null;
  estado_match: string;
  fuente: string;
  catalog_version: string;
  pvp_referencia?: number | string | null;
}

export interface FarmalinkArPresentationOption {
  codProducto: string;
  principioActivo: string;
  marca: string | null;
  presentacion: string;
  laboratorio: string | null;
  catalogVersion: string;
  pvpReferencia: number | null;
}

export interface FarmalinkArLookupResult {
  ok: true;
  rows: FarmalinkArPresentationRow[];
}

export interface FarmalinkArLookupFailure {
  ok: false;
  reason: 'db_error' | 'invalid_code' | 'client_unavailable';
}

export type FarmalinkArQueryResult = FarmalinkArLookupResult | FarmalinkArLookupFailure;

export function normalizeFarmalinkCode(value: string | number | null | undefined): string | null {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    const digits = String(value);
    return digits.length <= 12 ? digits.padStart(5, '0') : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d{1,12}$/.test(trimmed) || /^0+$/.test(trimmed)) return null;
  return trimmed.padStart(5, '0');
}

export function extractCodProductoFromCatalogItemId(
  catalogItemId: string | null | undefined,
): string | null {
  if (typeof catalogItemId !== 'string') return null;
  const trimmed = catalogItemId.trim();
  if (!trimmed.toLowerCase().startsWith(FARMALINK_CATALOG_ITEM_PREFIX)) return null;
  return normalizeFarmalinkCode(trimmed.slice(FARMALINK_CATALOG_ITEM_PREFIX.length));
}

export function normalizePresentationMatchText(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function isEligibleFarmalinkArRow(row: unknown): row is FarmalinkArPresentationRow {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
  const record = row as Record<string, unknown>;
  const codProducto = normalizeFarmalinkCode(record.cod_producto as string | undefined);
  const codDroga = normalizeFarmalinkCode(record.cod_droga as string | undefined);
  if (!codProducto || !codDroga) return false;
  if (typeof record.principio_activo !== 'string' || !record.principio_activo.trim()) return false;
  if (typeof record.presentacion !== 'string' || !record.presentacion.trim()) return false;
  if (typeof record.estado_match === 'string') {
    const state = record.estado_match.trim().toLowerCase();
    if (!state || BLOCKED_MATCH_STATES.has(state)) return false;
  }
  return true;
}

/**
 * Reference PVP (list price, no coverage) as exposed to doctor clients.
 * Only a finite positive number is a real price; null/zero/negative/invalid
 * database values become `null` so no surface invents or shows a fake price.
 */
export function normalizePvpReferencia(value: unknown): number | null {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value.trim())
        : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function sanitizeArPresentationSearchQuery(raw: string): string {
  return raw
    .replace(/[,()*%_\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FARMALINK_AR_SEARCH_MAX_QUERY);
}

export function clampArPresentationSearchLimit(raw: number | string | null | undefined): number {
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return FARMALINK_AR_SEARCH_DEFAULT_LIMIT;
  return Math.min(Math.floor(parsed), FARMALINK_AR_SEARCH_MAX_LIMIT);
}

export async function lookupFarmalinkArPresentationByCode(
  supabase: SupabaseClient | null | undefined,
  rawCodProducto: string,
): Promise<FarmalinkArQueryResult> {
  const codProducto = normalizeFarmalinkCode(rawCodProducto);
  if (!codProducto) return { ok: false, reason: 'invalid_code' };
  if (typeof supabase?.from !== 'function') {
    return { ok: false, reason: 'client_unavailable' };
  }

  try {
    const { data, error } = await (supabase as unknown as SupabaseClient)
      .from(FARMALINK_AR_PRESENTATIONS_TABLE)
      .select(
        'cod_producto, cod_droga, principio_activo, marca, presentacion, laboratorio, estado_match, fuente, catalog_version',
      )
      .eq('cod_producto', codProducto)
      .maybeSingle();

    if (error) {
      logger.error('[farmalink-ar-presentations] lookup by cod_producto failed', {
        errorMessage: error.message,
      });
      return { ok: false, reason: 'db_error' };
    }
    if (!data) return { ok: true, rows: [] };
    if (!isEligibleFarmalinkArRow(data)) return { ok: true, rows: [] };
    return { ok: true, rows: [data] };
  } catch (error) {
    logger.error('[farmalink-ar-presentations] lookup by cod_producto threw', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return { ok: false, reason: 'db_error' };
  }
}

export async function lookupFarmalinkArPresentationsBySelection(
  supabase: SupabaseClient | null | undefined,
  criteria: {
    principioActivo: string;
    presentacion: string;
    marca?: string | null;
    catalogVersion?: string | null;
  },
): Promise<FarmalinkArQueryResult> {
  const principioActivo = criteria.principioActivo.trim();
  const presentacion = criteria.presentacion.trim();
  if (!principioActivo || !presentacion) return { ok: true, rows: [] };
  if (typeof supabase?.from !== 'function') {
    return { ok: false, reason: 'client_unavailable' };
  }

  try {
    let query = (supabase as unknown as SupabaseClient)
      .from(FARMALINK_AR_PRESENTATIONS_TABLE)
      .select(
        'cod_producto, cod_droga, principio_activo, marca, presentacion, laboratorio, estado_match, fuente, catalog_version',
      )
      .eq('principio_activo', principioActivo)
      .eq('presentacion', presentacion);

    const marca = criteria.marca?.trim();
    if (marca) {
      query = query.eq('marca', marca);
    }
    const catalogVersion = criteria.catalogVersion?.trim();
    if (catalogVersion) {
      query = query.eq('catalog_version', catalogVersion);
    }

    const rawResult = await query.limit(2);
    if (!rawResult || typeof rawResult !== 'object' || !('data' in rawResult)) {
      return { ok: false, reason: 'db_error' };
    }
    if (rawResult.error) {
      logger.error('[farmalink-ar-presentations] selection lookup failed', {
        errorMessage: rawResult.error.message,
      });
      return { ok: false, reason: 'db_error' };
    }
    if (!Array.isArray(rawResult.data)) {
      return { ok: false, reason: 'db_error' };
    }
    const rows = rawResult.data.filter(isEligibleFarmalinkArRow);
    return { ok: true, rows };
  } catch (error) {
    logger.error('[farmalink-ar-presentations] selection lookup threw', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return { ok: false, reason: 'db_error' };
  }
}

export async function searchFarmalinkArPresentations(
  supabase: SupabaseClient,
  rawQuery: string,
  limit = FARMALINK_AR_SEARCH_DEFAULT_LIMIT,
): Promise<{ ok: true; items: FarmalinkArPresentationOption[] } | { ok: false; details: string }> {
  const sanitized = sanitizeArPresentationSearchQuery(rawQuery);
  if (sanitized.length < FARMALINK_AR_SEARCH_MIN_QUERY) {
    return { ok: true, items: [] };
  }
  const safeLimit = clampArPresentationSearchLimit(limit);
  const pattern = `%${sanitized}%`;

  try {
    const { data, error } = await (supabase as unknown as SupabaseClient)
      .from(FARMALINK_AR_PRESENTATIONS_TABLE)
      .select(
        'cod_producto, principio_activo, marca, presentacion, laboratorio, estado_match, catalog_version, pvp_referencia',
      )
      .or(`principio_activo.ilike.${pattern},marca.ilike.${pattern}`)
      .order('principio_activo', { ascending: true })
      .order('marca', { ascending: true, nullsFirst: false })
      .order('presentacion', { ascending: true })
      .limit(safeLimit);

    if (error) {
      const details = error.message || 'database_query_failed';
      logger.error('[farmalink-ar-presentations] search failed', { details });
      return { ok: false, details };
    }

    const items: FarmalinkArPresentationOption[] = [];
    for (const row of Array.isArray(data) ? data : []) {
      const record = row as Record<string, unknown>;
      const codProducto = normalizeFarmalinkCode(record.cod_producto as string | undefined);
      const principioActivo = typeof record.principio_activo === 'string' ? record.principio_activo.trim() : '';
      const presentacion = typeof record.presentacion === 'string' ? record.presentacion.trim() : '';
      const catalogVersion = typeof record.catalog_version === 'string' ? record.catalog_version.trim() : '';
      const estadoMatch = typeof record.estado_match === 'string' ? record.estado_match.trim().toLowerCase() : 'matched';
      if (!codProducto || !principioActivo || !presentacion || !catalogVersion) continue;
      if (BLOCKED_MATCH_STATES.has(estadoMatch)) continue;

      items.push({
        codProducto,
        principioActivo,
        marca: typeof record.marca === 'string' && record.marca.trim() ? record.marca.trim() : null,
        presentacion,
        laboratorio:
          typeof record.laboratorio === 'string' && record.laboratorio.trim()
            ? record.laboratorio.trim()
            : null,
        catalogVersion,
        pvpReferencia: normalizePvpReferencia(record.pvp_referencia),
      });
    }

    return { ok: true, items };
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error('[farmalink-ar-presentations] search threw', { details });
    return { ok: false, details };
  }
}
