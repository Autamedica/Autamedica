import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clampArPresentationSearchLimit,
  extractCodProductoFromCatalogItemId,
  lookupFarmalinkArPresentationByCode,
  normalizeFarmalinkCode,
  normalizePvpReferencia,
  sanitizeArPresentationSearchQuery,
  searchFarmalinkArPresentations,
} from './farmalink-ar-presentations.service';

const routeMocks = vi.hoisted(() => ({
  auth: vi.fn(),
  adminClient: vi.fn(),
  resolveDoctor: vi.fn(),
  buildDoctorLinkError: vi.fn(),
  capture: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor', 'organization_admin', 'platform_admin', 'admin'],
  withAuthRole: routeMocks.auth,
  isAuthed: (value: unknown) => !(value instanceof Response),
}));
vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: routeMocks.adminClient,
}));
vi.mock('@/lib/doctors/api/current-doctor-resolver', () => ({
  resolveCurrentDoctor: routeMocks.resolveDoctor,
  buildDoctorLinkErrorResponse: routeMocks.buildDoctorLinkError,
}));
vi.mock('@/lib/observability/sentry', () => ({
  captureSentryException: routeMocks.capture,
}));

import { GET } from '@/pages/api/doctors/prescriptions/ar-presentations';

function makeSearchClient(
  rows: Array<Record<string, unknown>>,
  error: { message: string } | null = null,
) {
  let capturedOrFilter = '';
  let capturedLimit = 0;
  let capturedSelect = '';
  const query = {
    select: (columns: string) => {
      capturedSelect = columns;
      return query;
    },
    or: (expr: string) => {
      capturedOrFilter = expr;
      return query;
    },
    order: () => query,
    limit: async (value: number) => {
      capturedLimit = value;
      return { data: error ? null : rows, error };
    },
  };
  const client = {
    from: vi.fn(() => query),
  } as unknown as SupabaseClient;
  return {
    client,
    getCapturedOrFilter: () => capturedOrFilter,
    getCapturedLimit: () => capturedLimit,
    getCapturedSelect: () => capturedSelect,
  };
}

describe('farmalink-ar-presentations service', () => {
  it('normalizes valid numeric codes with leading zeroes and rejects invalid or zero codes', () => {
    expect(normalizeFarmalinkCode('246')).toBe('00246');
    expect(normalizeFarmalinkCode('00246')).toBe('00246');
    expect(normalizeFarmalinkCode('07804')).toBe('07804');
    expect(normalizeFarmalinkCode('00000')).toBeNull();
    expect(normalizeFarmalinkCode('12-34')).toBeNull();
    expect(normalizeFarmalinkCode('')).toBeNull();
    expect(extractCodProductoFromCatalogItemId('farmalink:00246')).toBe('00246');
    expect(extractCodProductoFromCatalogItemId('DRG-AMOXICILINA')).toBeNull();
  });

  it('sanitizes PostgREST filter metacharacters and clamps search limits', () => {
    expect(sanitizeArPresentationSearchQuery('ibu,profeno(400)%_*\\')).toBe('ibu profeno 400');
    expect(clampArPresentationSearchLimit('999')).toBe(25);
    expect(clampArPresentationSearchLimit('0')).toBe(15);
    expect(clampArPresentationSearchLimit('10')).toBe(10);
  });

  it('queries public.farmalink_ar_presentations and omits codDroga from browser options', async () => {
    const { client, getCapturedOrFilter, getCapturedLimit, getCapturedSelect } = makeSearchClient([
      {
        cod_producto: '00246',
        cod_droga: '07804',
        principio_activo: 'FIXTURE_A',
        marca: 'BRAND_A',
        presentacion: 'COMP X 10',
        laboratorio: 'LAB_A',
        estado_match: 'matched',
        catalog_version: '2026.12-AR',
        pvp_referencia: '12450.50',
      },
      {
        cod_producto: '00999',
        cod_droga: '07788',
        principio_activo: 'EXCLUDED_ROW',
        marca: null,
        presentacion: 'COMP X 10',
        laboratorio: null,
        estado_match: 'excluded',
        catalog_version: '2026.12-AR',
      },
    ]);

    const result = await searchFarmalinkArPresentations(client, 'fixture,a', 50);
    expect(result).toEqual({
      ok: true,
      items: [
        {
          codProducto: '00246',
          principioActivo: 'FIXTURE_A',
          marca: 'BRAND_A',
          presentacion: 'COMP X 10',
          laboratorio: 'LAB_A',
          catalogVersion: '2026.12-AR',
          pvpReferencia: 12450.5,
        },
      ],
    });
    expect(getCapturedOrFilter()).toBe('principio_activo.ilike.%fixture a%,marca.ilike.%fixture a%');
    expect(getCapturedLimit()).toBe(25);
    expect(getCapturedSelect()).toContain('pvp_referencia');
    expect(getCapturedSelect()).not.toContain('cod_droga');
    if (result.ok) {
      expect(Object.prototype.hasOwnProperty.call(result.items[0], 'codDroga')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(result.items[0], 'cod_droga')).toBe(false);
    }
  });

  it('exposes pvpReferencia only as a positive number, otherwise null', async () => {
    expect(normalizePvpReferencia(12450.5)).toBe(12450.5);
    expect(normalizePvpReferencia('12450.50')).toBe(12450.5);
    for (const invalid of [null, undefined, 0, -1, '0', '', 'sin precio', Number.NaN]) {
      expect(normalizePvpReferencia(invalid)).toBeNull();
    }

    const base = {
      principio_activo: 'FIXTURE_A',
      marca: 'BRAND_A',
      presentacion: 'COMP X 10',
      laboratorio: 'LAB_A',
      estado_match: 'matched',
      catalog_version: '2026.12-AR',
    };
    const { client } = makeSearchClient([
      { ...base, cod_producto: '00246', pvp_referencia: null },
      { ...base, cod_producto: '00247', pvp_referencia: 0 },
      { ...base, cod_producto: '00248', pvp_referencia: -10 },
    ]);
    const result = await searchFarmalinkArPresentations(client, 'fixture', 10);
    expect(result.ok && result.items.map((item) => item.pvpReferencia)).toEqual([null, null, null]);
  });

  it('fails closed on invalid codes or database errors during lookup by cod_producto', async () => {
    await expect(lookupFarmalinkArPresentationByCode(null, '00000')).resolves.toEqual({
      ok: false,
      reason: 'invalid_code',
    });
    const brokenClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: { message: 'rls_denied' } }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;
    await expect(lookupFarmalinkArPresentationByCode(brokenClient, '00246')).resolves.toEqual({
      ok: false,
      reason: 'db_error',
    });
  });
});

describe('GET /api/doctors/prescriptions/ar-presentations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routeMocks.auth.mockResolvedValue({ user: { id: 'doctor-user-1' } });
    routeMocks.resolveDoctor.mockResolvedValue({ ok: true, doctorId: 'doctor-1' });
    routeMocks.buildDoctorLinkError.mockReturnValue(new Response(null, { status: 403 }));
  });

  function runRoute(queryString: string) {
    const request = new Request(
      `https://autamedica.test/api/doctors/prescriptions/ar-presentations${queryString}`,
      { method: 'GET' },
    );
    return GET({ request, locals: { runtime: { env: {} } } } as never);
  }

  it('rejects unauthenticated/anon requests before touching the server Supabase client', async () => {
    routeMocks.auth.mockResolvedValueOnce(new Response(null, { status: 401 }));
    const response = await runRoute('?q=prednisolona');
    expect(response.status).toBe(401);
    expect(routeMocks.adminClient).not.toHaveBeenCalled();
  });

  it('rejects queries shorter than 2 characters before creating the admin client', async () => {
    const response = await runRoute('?q=a');
    expect(response.status).toBe(400);
    expect(routeMocks.adminClient).not.toHaveBeenCalled();
  });

  it('blocks inactive or unlinked doctor accounts from querying the private table', async () => {
    const { client } = makeSearchClient([]);
    routeMocks.adminClient.mockReturnValue(client);
    routeMocks.resolveDoctor.mockResolvedValueOnce({ ok: false, reason: 'inactive_doctor' });

    const response = await runRoute('?q=prednisolona');
    expect(response.status).toBe(403);
    expect(client.from).not.toHaveBeenCalled();
  });

  it('returns server-side AR presentation options with codProducto for active authenticated doctors', async () => {
    const { client } = makeSearchClient([
      {
        cod_producto: '00246',
        cod_droga: '07804',
        principio_activo: 'PREDNISOLONA',
        marca: 'DELTISONA',
        presentacion: 'COMP X 20',
        laboratorio: 'SANOFI',
        estado_match: 'matched',
        catalog_version: '2026.12-AR',
        pvp_referencia: 12450.5,
      },
    ]);
    routeMocks.adminClient.mockReturnValue(client);

    const response = await runRoute('?q=prednisolona&limit=10');
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      success: boolean;
      data: { items: Array<Record<string, unknown>> };
    };
    expect(body.success).toBe(true);
    expect(body.data.items).toEqual([
      {
        codProducto: '00246',
        principioActivo: 'PREDNISOLONA',
        marca: 'DELTISONA',
        presentacion: 'COMP X 20',
        laboratorio: 'SANOFI',
        catalogVersion: '2026.12-AR',
        pvpReferencia: 12450.5,
      },
    ]);
    expect(body.data.items[0]).not.toHaveProperty('codDroga');
  });
});
