import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './renaper-lookup';
import { DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT } from '@/lib/prescriptions/eventual-patient-renaper';

const { loggerInfoMock, loggerWarnMock, loggerErrorMock } = vi.hoisted(() => ({
  loggerInfoMock: vi.fn(),
  loggerWarnMock: vi.fn(),
  loggerErrorMock: vi.fn(),
}));

vi.mock('@autamedica/shared', () => ({
  logger: {
    info: loggerInfoMock,
    warn: loggerWarnMock,
    error: loggerErrorMock,
  },
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  withAuthRole: vi.fn(),
  isAuthed: (val: unknown) => Boolean(val && typeof val === 'object' && 'user' in val),
}));

vi.mock('@/lib/interoperability/non-fhir.service', () => ({
  fetchOfficialIdentity: vi.fn(),
}));

import { createAstroAdminClient } from '@/lib/supabase';
import { withAuthRole } from '@/lib/api-auth';
import { fetchOfficialIdentity } from '@/lib/interoperability/non-fhir.service';

const SYNTHETIC_OFFICIAL_PERSON = {
  idtramiteprincipal: 999999,
  idtramitetarjetareimpresa: null,
  ejemplar: 'A',
  vencimiento: '2035-01-01',
  emision: '2020-01-01',
  apellido: 'DEMO PACIENTE',
  nombres: 'LAURA SYNTHETIC',
  fechaNacimiento: '1991-06-15',
  cuil: '27301234568',
  calle: 'AV FICTICIA SECRETA',
  numero: '9876',
  piso: '4',
  departamento: 'B',
  cpostal: '2000',
  barrio: 'BARRIO PRIVADO',
  monoblock: null,
  ciudad: 'ROSARIO',
  municipio: 'ROSARIO',
  provincia: 'SANTA FE',
  pais: 'ARGENTINA',
  mensaf: null,
  origenf: null,
  fechaf: null,
  foto: 'SYNTHETIC_PHOTO_BASE64_DATA_DO_NOT_EXPOSE',
  sexo: 'F',
  numeroDocumento: '30123456',
  fechaConsulta: '2026-12-30',
  idciudadano: 'SYN-001',
  descripcionError: null,
  codigoError: null,
};

function buildAdminMock(options: {
  doctorRow: { id: string; user_id: string; active: boolean; care_country: string } | null;
  approved?: boolean;
}) {
  const auditInserts: Array<Record<string, unknown>> = [];

  const rpc = vi.fn().mockImplementation((fnName: string) => {
    if (fnName === 'admin_is_dispatch_doctor_approved') {
      return Promise.resolve({ data: options.approved ?? false, error: null });
    }
    return Promise.resolve({ data: null, error: null });
  });

  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'doctors') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: options.doctorRow, error: null }),
          }),
        }),
      };
    }
    if (table === 'audit_logs') {
      return {
        insert: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
          auditInserts.push(payload);
          return Promise.resolve({ error: null });
        }),
      };
    }
    return {};
  });

  return { admin: { from, rpc }, auditInserts };
}

function makeRequest(body: Record<string, unknown>, headers?: Record<string, string>) {
  return new Request('https://portal.localhost/api/doctors/patients/eventual/renaper-lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
    body: JSON.stringify(body),
  });
}

describe('POST /api/doctors/patients/eventual/renaper-lookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('authorization & country guards', () => {
    it('rejects unauthenticated requests with 401', async () => {
      vi.mocked(withAuthRole).mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHENTICATED' } }), { status: 401 }),
      );

      const response = await POST({
        request: makeRequest({ dni: '30123456', gender: 'female' }),
        locals: {},
      } as never);

      expect(response.status).toBe(401);
      expect(fetchOfficialIdentity).not.toHaveBeenCalled();
    });

    it('rejects cross-origin CSRF requests with 403', async () => {
      vi.mocked(withAuthRole).mockResolvedValueOnce({
        user: { id: 'doc-user-csrf' },
        supabase: {},
      } as never);

      const response = await POST({
        request: makeRequest({ dni: '30123456', gender: 'female' }, { origin: 'https://evil.example' }),
        locals: {},
      } as never);

      expect(response.status).toBe(403);
      expect(fetchOfficialIdentity).not.toHaveBeenCalled();
    });

    it('rejects pending/unapproved and inactive doctors with 403', async () => {
      const pending = buildAdminMock({
        doctorRow: { id: 'doc-pending-lookup', user_id: 'u-pending', active: true, care_country: 'AR' },
        approved: false,
      });
      vi.mocked(createAstroAdminClient).mockReturnValueOnce(pending.admin as never);
      vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-pending' }, supabase: {} } as never);

      const pendingResp = await POST({
        request: makeRequest({ dni: '30123456', gender: 'female' }),
        locals: {},
      } as never);
      expect(pendingResp.status).toBe(403);
      expect(fetchOfficialIdentity).not.toHaveBeenCalled();

      const inactive = buildAdminMock({
        doctorRow: { id: 'doc-inactive-lookup', user_id: 'u-inactive', active: false, care_country: 'AR' },
        approved: true,
      });
      vi.mocked(createAstroAdminClient).mockReturnValueOnce(inactive.admin as never);
      vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-inactive' }, supabase: {} } as never);

      const inactiveResp = await POST({
        request: makeRequest({ dni: '30123456', gender: 'female' }),
        locals: {},
      } as never);
      expect(inactiveResp.status).toBe(403);
      expect(fetchOfficialIdentity).not.toHaveBeenCalled();
    });

    it('rejects Brazilian doctors attempting Argentine RENAPER lookup with 403', async () => {
      const brDoc = buildAdminMock({
        doctorRow: { id: 'doc-br-lookup', user_id: 'u-br', active: true, care_country: 'BR' },
        approved: true,
      });
      vi.mocked(createAstroAdminClient).mockReturnValueOnce(brDoc.admin as never);
      vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-br' }, supabase: {} } as never);

      const response = await POST({
        request: makeRequest({ dni: '30123456', gender: 'female' }),
        locals: {},
      } as never);

      expect(response.status).toBe(403);
      expect(fetchOfficialIdentity).not.toHaveBeenCalled();
    });
  });

  describe('privacy masking & zero-PII audit/log redaction', () => {
    it('returns large official name and masked city/province while stripping street, CUIL, raw DNI, and photo from response and logs', async () => {
      const { admin, auditInserts } = buildAdminMock({
        doctorRow: { id: 'doc-ar-privacy-1', user_id: 'u-ar-privacy-1', active: true, care_country: 'AR' },
        approved: true,
      });
      vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
      vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-ar-privacy-1' }, supabase: {} } as never);
      vi.mocked(fetchOfficialIdentity).mockResolvedValueOnce({
        person: SYNTHETIC_OFFICIAL_PERSON,
        coverages: [{ cobertura: 'OSDE BINARIO', rnos: '126205', servicio: 'PUCO', fechaConsulta: '2026-12-30' }],
      });

      const response = await POST({
        request: makeRequest({ dni: '30123456', gender: 'female' }),
        locals: {},
      } as never);

      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toContain('no-store');

      const rawResponseText = await response.text();
      const parsed = JSON.parse(rawResponseText) as {
        success: boolean;
        data: {
          matched: boolean;
          identityStatus: string;
          source: string;
          officialFullName: string;
          maskedDni: string;
          sex: string;
          birthDate: string;
          maskedCuil: string;
          maskedAddress: string;
          coverageName: string;
          photoAvailable: boolean;
        };
      };

      expect(parsed.success).toBe(true);
      expect(parsed.data.matched).toBe(true);
      expect(parsed.data.identityStatus).toBe('verified_renaper');
      expect(parsed.data.source).toBe('msal_bus_renaper');
      expect(parsed.data.officialFullName).toBe('LAURA SYNTHETIC DEMO PACIENTE');
      expect(parsed.data.maskedDni).toBe('*****456');
      expect(parsed.data.sex).toBe('F');
      expect(parsed.data.birthDate).toBe('1991-06-15');
      expect(parsed.data.maskedCuil).toBe('27-******-8');
      expect(parsed.data.maskedAddress).toBe('*** · ROSARIO, SANTA FE');
      expect(parsed.data.coverageName).toBe('OSDE BINARIO');
      expect(parsed.data.photoAvailable).toBe(true);

      // Response MUST NEVER contain full address, raw CUIL, raw DNI, or photo bytes.
      expect(rawResponseText).not.toContain('AV FICTICIA');
      expect(rawResponseText).not.toContain('9876');
      expect(rawResponseText).not.toContain('BARRIO PRIVADO');
      expect(rawResponseText).not.toContain('27301234568');
      expect(rawResponseText).not.toContain('30123456');
      expect(rawResponseText).not.toContain('SYNTHETIC_PHOTO_BASE64_DATA');
      expect(rawResponseText).not.toContain('idtramiteprincipal');

      // Audit log MUST record actor/outcome without full address, CUIL, raw DNI, or photo.
      expect(auditInserts).toHaveLength(1);
      const serializedAudit = JSON.stringify(auditInserts[0]);
      expect(auditInserts[0].user_id).toBe('u-ar-privacy-1');
      expect(auditInserts[0].action).toBe('doctor_eventual_renaper_lookup');
      expect(serializedAudit).not.toContain('AV FICTICIA');
      expect(serializedAudit).not.toContain('9876');
      expect(serializedAudit).not.toContain('27301234568');
      expect(serializedAudit).not.toContain('30123456');
      expect(serializedAudit).not.toContain('SYNTHETIC_PHOTO_BASE64_DATA');

      // Application logger MUST NOT leak PII either.
      const serializedLogs = JSON.stringify([
        ...loggerInfoMock.mock.calls,
        ...loggerWarnMock.mock.calls,
        ...loggerErrorMock.mock.calls,
      ]);
      expect(serializedLogs).not.toContain('AV FICTICIA');
      expect(serializedLogs).not.toContain('9876');
      expect(serializedLogs).not.toContain('27301234568');
      expect(serializedLogs).not.toContain('30123456');
      expect(serializedLogs).not.toContain('SYNTHETIC_PHOTO_BASE64_DATA');
    });
  });

  describe('rate limit', () => {
    it('returns 429 RATE_LIMITED and audits when per-doctor lookup limit is exceeded', async () => {
      const doctorId = `doc-ar-rl-${Date.now()}`;
      const userId = `u-ar-rl-${Date.now()}`;

      for (let i = 0; i < DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT.maxRequests; i++) {
        const { admin } = buildAdminMock({
          doctorRow: { id: doctorId, user_id: userId, active: true, care_country: 'AR' },
          approved: true,
        });
        vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
        vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: userId }, supabase: {} } as never);
        vi.mocked(fetchOfficialIdentity).mockResolvedValueOnce({
          person: SYNTHETIC_OFFICIAL_PERSON,
          coverages: [],
        });

        const okResp = await POST({
          request: makeRequest({ dni: '30123456', gender: 'female' }),
          locals: {},
        } as never);
        expect(okResp.status).toBe(200);
      }

      const { admin: limitedAdmin, auditInserts } = buildAdminMock({
        doctorRow: { id: doctorId, user_id: userId, active: true, care_country: 'AR' },
        approved: true,
      });
      vi.mocked(createAstroAdminClient).mockReturnValueOnce(limitedAdmin as never);
      vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: userId }, supabase: {} } as never);

      const limitedResp = await POST({
        request: makeRequest({ dni: '30123456', gender: 'female' }),
        locals: {},
      } as never);

      expect(limitedResp.status).toBe(429);
      const limitedJson = (await limitedResp.json()) as { error?: { code?: string } };
      expect(limitedJson.error?.code).toBe('RATE_LIMITED');
      expect(auditInserts).toHaveLength(1);
      expect((auditInserts[0].metadata as Record<string, unknown>)?.outcome).toBe('rate_limited');
    });
  });

  describe('fallback when RENAPER is down, has no match, or mismatches DNI', () => {
    it('returns non-blocking manual fallback with identityStatus unverified when RENAPER returns not found', async () => {
      const { admin } = buildAdminMock({
        doctorRow: { id: 'doc-ar-notfound', user_id: 'u-ar-notfound', active: true, care_country: 'AR' },
        approved: true,
      });
      vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
      vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-ar-notfound' }, supabase: {} } as never);
      vi.mocked(fetchOfficialIdentity).mockRejectedValueOnce(
        Object.assign(new Error('renaper_person_not_found'), { code: 'RENAPER_PERSON_NOT_FOUND' }),
      );

      const response = await POST({
        request: makeRequest({ dni: '30999888', gender: 'male' }),
        locals: {},
      } as never);

      expect(response.status).toBe(200);
      const json = (await response.json()) as {
        data: { matched: boolean; fallbackToManual: boolean; identityStatus: string; reason: string };
      };
      expect(json.data.matched).toBe(false);
      expect(json.data.fallbackToManual).toBe(true);
      expect(json.data.identityStatus).toBe('unverified');
      expect(json.data.reason).toBe('not_found');
    });

    it('returns non-blocking manual fallback when RENAPER service is unavailable', async () => {
      const { admin } = buildAdminMock({
        doctorRow: { id: 'doc-ar-down', user_id: 'u-ar-down', active: true, care_country: 'AR' },
        approved: true,
      });
      vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
      vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-ar-down' }, supabase: {} } as never);
      vi.mocked(fetchOfficialIdentity).mockRejectedValueOnce(
        Object.assign(new Error('renaper_proxy_unavailable'), { code: 'RENAPER_PROXY_UNAVAILABLE' }),
      );

      const response = await POST({
        request: makeRequest({ dni: '30999777', gender: 'male' }),
        locals: {},
      } as never);

      expect(response.status).toBe(200);
      const json = (await response.json()) as {
        data: { matched: boolean; fallbackToManual: boolean; identityStatus: string; reason: string };
      };
      expect(json.data.matched).toBe(false);
      expect(json.data.fallbackToManual).toBe(true);
      expect(json.data.identityStatus).toBe('unverified');
      expect(json.data.reason).toBe('service_unavailable');
    });

    it('returns mismatch fallback and never exposes mismatched person when returned DNI differs', async () => {
      const { admin } = buildAdminMock({
        doctorRow: { id: 'doc-ar-mismatch', user_id: 'u-ar-mismatch', active: true, care_country: 'AR' },
        approved: true,
      });
      vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
      vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-ar-mismatch' }, supabase: {} } as never);
      vi.mocked(fetchOfficialIdentity).mockResolvedValueOnce({
        person: { ...SYNTHETIC_OFFICIAL_PERSON, numeroDocumento: '99887766' },
        coverages: [],
      });

      const response = await POST({
        request: makeRequest({ dni: '30123456', gender: 'female' }),
        locals: {},
      } as never);

      expect(response.status).toBe(200);
      const raw = await response.text();
      const json = JSON.parse(raw) as {
        data: { matched: boolean; fallbackToManual: boolean; identityStatus: string; reason: string };
      };
      expect(json.data.matched).toBe(false);
      expect(json.data.fallbackToManual).toBe(true);
      expect(json.data.identityStatus).toBe('mismatch');
      expect(json.data.reason).toBe('document_mismatch');
      expect(raw).not.toContain('LAURA SYNTHETIC');
    });
  });
});
