import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIRoute } from 'astro';

const ADMIN_USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VALID_HASH = 'a'.repeat(64);
const NOW_ISO = '2026-12-23T11:30:00.000Z';

const mocks = vi.hoisted(() => ({
  authorized: true,
  role: 'platform_admin',
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  auditInserts: [] as Array<Record<string, unknown>>,
}));

vi.mock('@autamedica/shared', async (importOriginal) => {
  const original = await importOriginal<typeof import('@autamedica/shared')>();
  return {
    ...original,
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    },
  };
});

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['admin', 'platform_admin'],
  withAuthRole: vi.fn(async () => {
    if (!mocks.authorized) {
      return new Response(JSON.stringify({ success: false, error: { code: 'FORBIDDEN' } }), {
        status: 403,
      });
    }
    return {
      user: {
        id: ADMIN_USER_ID,
        app_metadata: { role: mocks.role },
      },
      supabase: {},
    };
  }),
  isAuthed: (val: unknown) => !(val instanceof Response),
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({
    from(table: string) {
      const chain: Record<string, unknown> = {
        select: () => chain,
        or: () => chain,
        order: () => chain,
        limit: () => chain,
        insert: async (payload: Record<string, unknown>) => {
          mocks.auditInserts.push({ table, payload });
          return { data: null, error: null };
        },
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve({
            data: mocks.tables[table] ?? [],
            error: null,
          }).then(resolve),
      };
      return chain;
    },
  }),
}));

import { GET } from './overview';

function makeRequest(env: Record<string, string | undefined> = {}) {
  return {
    request: new Request('https://admin.autamedica.com/api/admin/documents/overview'),
    locals: {
      runtime: { env },
    },
  } as unknown as Parameters<APIRoute>[0];
}

beforeEach(() => {
  mocks.authorized = true;
  mocks.role = 'platform_admin';
  mocks.tables = {};
  mocks.auditInserts = [];
});

describe('GET /api/admin/documents/overview', () => {
  it('fails closed when the caller does not hold an admin role', async () => {
    mocks.authorized = false;
    const response = await GET(makeRequest());
    expect(response.status).toBe(403);
  });

  it('aggregates clinical documents across sources without Farmalink outbound calls or patient PII', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    mocks.tables = {
      doctors: [
        {
          id: 'doc-real',
          user_id: 'usr-doc-real',
          care_country: 'AR',
          license_type: 'MN',
          license_number: '12345',
          uf_brazil: null,
          refeps_id: 'REF-AR-999',
        },
        {
          id: 'doc-qa',
          user_id: 'usr-doc-qa',
          care_country: 'AR',
          license_type: 'MN',
          license_number: '99999',
          uf_brazil: null,
          refeps_id: 'DEMO-REFEPS-1',
        },
      ],
      patients: [
        { id: 'pat-secret-uuid-12345678', user_id: 'usr-pat-real', care_country: 'AR' },
        { id: 'pat-qa-uuid-87654321', user_id: 'usr-pat-qa', care_country: 'AR' },
      ],
      profiles: [
        {
          user_id: 'usr-doc-real',
          first_name: 'Elena',
          last_name: 'Ríos',
          email: 'elena.rios@autamedica.com',
          role: 'doctor',
        },
        {
          user_id: 'usr-doc-qa',
          first_name: 'QA',
          last_name: 'Doctor',
          email: 'qa.doctor@example.com',
          role: 'doctor',
        },
        {
          user_id: 'usr-pat-real',
          first_name: 'PacienteSecretoNombre',
          last_name: 'ApellidoPrivado',
          email: 'paciente.privado@gmail.com',
          role: 'patient',
        },
        {
          user_id: 'usr-pat-qa',
          first_name: 'Test',
          last_name: 'Patient',
          email: 'e2e+qa@autamedica.com',
          role: 'patient',
        },
      ],
      medical_certificates: [
        {
          id: 'cert-real-visible',
          doctor_id: 'doc-real',
          patient_id: 'pat-secret-uuid-12345678',
          cuir: 'CUIR-AR-REAL-1',
          status: 'signed',
          certificate_type: 'reposo_laboral',
          country_code: 'AR',
          start_date: '2026-12-23',
          end_date: '2026-12-24',
          days_of_rest: 2,
          rest_hours: 0,
          signed_pdf_url: `certificates/electronic/cert-real-visible/${VALID_HASH}.pdf`,
          signature_verified_at: NOW_ISO,
          signature_hash: VALID_HASH,
          signature_method: 'electronic_verified',
          revoked_at: null,
          created_at: NOW_ISO,
        },
        {
          id: 'cert-real-draft',
          doctor_id: 'doc-real',
          patient_id: 'pat-secret-uuid-12345678',
          cuir: 'CUIR-AR-REAL-2',
          status: 'draft',
          certificate_type: 'constancia_atencion',
          country_code: 'AR',
          start_date: '2026-12-23',
          end_date: null,
          days_of_rest: 0,
          rest_hours: 0,
          signed_pdf_url: null,
          signature_verified_at: null,
          signature_hash: null,
          signature_method: null,
          revoked_at: null,
          created_at: NOW_ISO,
        },
        {
          id: 'cert-qa-excluded',
          doctor_id: 'doc-qa',
          patient_id: 'pat-qa-uuid-87654321',
          cuir: 'DEMO-QA-CERT-1',
          status: 'draft',
          certificate_type: 'reposo_laboral',
          country_code: 'AR',
          start_date: '2026-12-23',
          end_date: null,
          days_of_rest: 1,
          rest_hours: 0,
          signed_pdf_url: null,
          signature_verified_at: null,
          signature_hash: null,
          signature_method: null,
          revoked_at: null,
          created_at: NOW_ISO,
        },
      ],
      prescriptions: [
        {
          id: 'rx-farmalink-pending',
          doctor_id: 'doc-real',
          patient_id: 'pat-secret-uuid-12345678',
          cuir: null,
          status: 'draft',
          country_code: 'AR',
          vendor_name: 'farmalink',
          vendor_id: null,
          signed_pdf_url: null,
          pdf_storage_path: null,
          pdf_sha256: null,
          signature_method: null,
          blocked_reason: null,
          qr_code_content: null,
          pdf_issued_at: null,
          created_at: NOW_ISO,
        },
      ],
      memed_prescriptions: [
        {
          id: 'memed-1',
          doctor_id: 'doc-real',
          patient_id: 'pat-secret-uuid-12345678',
          memed_id: 'MEMED-901',
          status: 'recorded_pending_signature_and_delivery',
          provider_data: { has_atestado: true, provider_reported_signed: false },
          digital_link_data: null,
          pdf_signature_verified: false,
          created_at: NOW_ISO,
        },
      ],
      medical_orders: [],
      medical_document_archives: [],
      medical_document_archive_patient_links: [],
      farmalink_issue_attempts: [
        {
          prescription_id: 'rx-farmalink-pending',
          attempt_id: 'att-1',
          state: 'reserved',
          vendor_id: null,
          response_code: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
        },
      ],
      platform_operational_domains: [
        { scope_key: 'BR', clinical_status: 'ready', updated_at: NOW_ISO },
        { scope_key: 'AR', clinical_status: 'ready', updated_at: NOW_ISO },
      ],
      audit_logs: [],
    };

    const response = await GET(makeRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
    expect(fetchSpy).not.toHaveBeenCalled();

    const body = (await response.json()) as {
      success: boolean;
      data: {
        metrics: {
          ratioLabel: string;
          patientVisible: number;
          total: number;
          qaExcludedCount: number;
        };
        certificates_metrics: {
          ratioLabel: string;
          qaExcludedCount: number;
        };
        integrations: Array<{
          provider: string;
          health: string;
          credentialsConfigured: boolean;
          arIssuancePromised: boolean;
          inCriticalDeliveryPath: boolean;
          pendingQueueCount: number;
        }>;
      };
    };

    expect(body.success).toBe(true);
    // Real documents: cert-real-visible (visible) + cert-real-draft + rx-farmalink-pending + memed-1 = 1/4
    expect(body.data.metrics.ratioLabel).toBe('1/4');
    expect(body.data.metrics.qaExcludedCount).toBe(1);
    // Real certificates: cert-real-visible + cert-real-draft + memed-1 = 1/3
    expect(body.data.certificates_metrics.ratioLabel).toBe('1/3');

    const farmalinkCard = body.data.integrations.find((item) => item.provider === 'farmalink');
    expect(farmalinkCard).toMatchObject({
      provider: 'farmalink',
      health: 'not_configured',
      credentialsConfigured: false,
      arIssuancePromised: false,
      inCriticalDeliveryPath: false,
      pendingQueueCount: 1,
    });

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('PacienteSecretoNombre');
    expect(serialized).not.toContain('ApellidoPrivado');
    expect(serialized).not.toContain('paciente.privado@gmail.com');

    expect(mocks.auditInserts).toHaveLength(1);
    expect(mocks.auditInserts[0].table).toBe('audit_logs');
    expect(mocks.auditInserts[0].payload).toMatchObject({
      user_id: ADMIN_USER_ID,
      action: 'admin_documents_overview_viewed',
      resource_type: 'clinical_documents',
    });
    expect(JSON.stringify(mocks.auditInserts)).not.toContain('PacienteSecretoNombre');
  });
});
