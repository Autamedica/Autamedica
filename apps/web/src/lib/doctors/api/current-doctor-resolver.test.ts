import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const mocks = vi.hoisted(() => ({
  loggerInfo: vi.fn(),
  loggerWarn: vi.fn(),
  loggerError: vi.fn(),
  createAstroAdminClient: vi.fn(),
  createAstroServerClientFromRequest: vi.fn(),
}));

vi.mock('@autamedica/shared', () => ({
  logger: {
    info: mocks.loggerInfo,
    warn: mocks.loggerWarn,
    error: mocks.loggerError,
    debug: vi.fn(),
  },
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: mocks.createAstroAdminClient,
  createAstroServerClientFromRequest: mocks.createAstroServerClientFromRequest,
}));

import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from './current-doctor-resolver';
import { resolveDoctorContext } from './doctor-context';

interface MockDbFixture {
  doctor?: Record<string, unknown> | null;
  profile?: Record<string, unknown> | null;
  licenses?: Array<Record<string, unknown>>;
  credentialFiles?: Array<Record<string, unknown>>;
  clinicalApproved?: boolean;
  doctorError?: { code?: string; message?: string } | null;
}

function buildMockAdmin(fixture: MockDbFixture): SupabaseClient {
  const from = vi.fn((table: string) => {
    if (table === 'doctors') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: fixture.doctor ?? null,
              error: fixture.doctorError ?? null,
            }),
          }),
        }),
      };
    }
    if (table === 'profiles') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: fixture.profile ?? null,
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === 'doctor_licenses') {
      return {
        select: () => ({
          eq: async () => ({
            data: fixture.licenses ?? [],
            error: null,
          }),
        }),
      };
    }
    if (table === 'doctor_credential_files') {
      return {
        select: () => ({
          eq: async () => ({
            data: fixture.credentialFiles ?? [],
            error: null,
          }),
        }),
      };
    }
    return {};
  });

  const rpc = vi.fn(async (fnName: string) => {
    if (fnName === 'admin_is_dispatch_doctor_approved') {
      return { data: fixture.clinicalApproved ?? false, error: null };
    }
    return { data: null, error: null };
  });

  return { from, rpc } as unknown as SupabaseClient;
}

describe('current-doctor-resolver unified auth -> profiles -> doctors link (Ref #1063)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolves a verified doctor cleanly without falling into pending', async () => {
    const admin = buildMockAdmin({
      doctor: {
        id: '00000000-0000-4000-8000-000000000101',
        user_id: '00000000-0000-4000-8000-000000000201',
        active: true,
        care_country: 'BR',
        license_type: 'CRM',
        license_number: '000321',
        uf_brazil: 'SP',
        enrollment_jurisdiction: null,
        enrollment_entity: 'CREMESP',
        specialty: 'Clínica Médica',
      },
      profile: {
        user_id: '00000000-0000-4000-8000-000000000201',
        role: 'doctor',
        active: true,
        deleted_at: null,
        sss_validation_status: 'pending',
      },
      licenses: [
        {
          license_type: 'CRM',
          license_number: '000321',
          uf_brazil: 'SP',
          status: 'active',
          cfm_validation_status: 'valid',
          cfm_evidence_path: 'synthetic/proof.pdf',
          cfm_review_notes: 'Synthetic CFM approval evidence confirmed.',
          cfm_reviewed_by: '00000000-0000-4000-8000-000000000999',
          cfm_reviewed_at: '2026-12-10T10:00:00Z',
          cfm_last_checked_at: '2026-12-10T10:00:00Z',
        },
      ],
      clinicalApproved: true,
    });

    const result = await resolveCurrentDoctor(
      admin,
      '00000000-0000-4000-8000-000000000201',
      { requireActive: true, requireClinicalApproval: true, surface: 'test-verified-br' },
    );

    expect(result.ok).toBe(true);
    if (result.ok === false) return;
    expect(result.doctorId).toBe('00000000-0000-4000-8000-000000000101');
    expect(result.clinicalApproved).toBe(true);
    expect(result.verification.state).toBe('verified');
    expect(result.verification.isVerified).toBe(true);
    expect(result.verification.actor).toBe('none');
    expect(result.verification.careCountry).toBe('BR');
    expect(result.verification.formattedLicense).toBe('CRM-SP 000321');
  });

  it('handles profiles without doctors row with structured log, correlation ID, and recovery action', async () => {
    const admin = buildMockAdmin({
      doctor: null,
      profile: {
        user_id: '00000000-0000-4000-8000-000000000202',
        role: 'doctor',
        active: true,
        deleted_at: null,
        sss_validation_status: 'pending',
      },
    });

    const result = await resolveCurrentDoctor(
      admin,
      '00000000-0000-4000-8000-000000000202',
      { surface: 'test-profile-without-doctor' },
    );

    expect(result.ok).toBe(false);
    if (result.ok !== false) return;
    expect(result.reason).toBe('missing_doctor_record');
    expect(result.correlationId.length).toBeGreaterThan(8);
    expect(result.recovery).toEqual({
      action: 'complete_profile',
      href: '/doctors/perfil',
      actor: 'doctor',
    });
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      '[resolveCurrentDoctor] doctor_link_desync_missing_doctor_row',
      expect.objectContaining({
        correlationId: result.correlationId,
        surface: 'test-profile-without-doctor',
        profileRole: 'doctor',
      }),
    );

    const response = buildDoctorLinkErrorResponse(result);
    expect(response.status).toBe(403);
    const body = (await response.json()) as {
      success: boolean;
      error: { message: string; details: Record<string, unknown> };
    };
    expect(body.success).toBe(false);
    expect(body.error.message).toBe('doctor_profile_required');
    expect(body.error.details.correlationId).toBe(result.correlationId);
    expect(body.error.details.recoveryHref).toBe('/doctors/perfil');
    expect(body.error.details.actor).toBe('doctor');
  });

  it('handles reverse desync (doctors row without profiles row) with structured error log and admin recovery', async () => {
    const admin = buildMockAdmin({
      doctor: {
        id: '00000000-0000-4000-8000-000000000103',
        user_id: '00000000-0000-4000-8000-000000000203',
        active: true,
        care_country: 'AR',
        license_type: 'MN',
        license_number: '000999',
        uf_brazil: null,
        enrollment_jurisdiction: 'CABA',
        enrollment_entity: null,
        specialty: 'Cardiología',
      },
      profile: null,
    });

    const result = await resolveCurrentDoctor(
      admin,
      '00000000-0000-4000-8000-000000000203',
      { surface: 'test-doctor-without-profile' },
    );

    expect(result.ok).toBe(false);
    if (result.ok !== false) return;
    expect(result.reason).toBe('missing_profile_record');
    expect(result.doctorId).toBe('00000000-0000-4000-8000-000000000103');
    expect(result.verification.state).toBe('missing_profile_record');
    expect(result.recovery).toEqual({
      action: 'contact_support',
      href: '/doctors/perfil',
      actor: 'admin',
    });
    expect(mocks.loggerError).toHaveBeenCalledWith(
      '[resolveCurrentDoctor] doctor_link_desync_missing_profile_row',
      expect.objectContaining({
        correlationId: result.correlationId,
        doctorId: '00000000-0000-4000-8000-000000000103',
      }),
    );
  });

  it('emits doctor_not_found only in impossible state (no profile and no doctor) with correlation ID and recovery', async () => {
    const admin = buildMockAdmin({ doctor: null, profile: null });

    const result = await resolveCurrentDoctor(
      admin,
      '00000000-0000-4000-8000-000000000204',
      { surface: 'test-impossible' },
    );

    expect(result.ok).toBe(false);
    if (result.ok !== false) return;
    expect(result.reason).toBe('doctor_not_found');
    expect(mocks.loggerError).toHaveBeenCalledWith(
      '[resolveCurrentDoctor] doctor_not_found',
      expect.objectContaining({
        correlationId: result.correlationId,
        hasProfile: false,
      }),
    );

    const response = buildDoctorLinkErrorResponse(result);
    const body = (await response.json()) as {
      error: { message: string; details: Record<string, unknown> };
    };
    expect(body.error.message).toBe('doctor_not_found');
    expect(body.error.details.correlationId).toBe(result.correlationId);
    expect(body.error.details.recoveryAction).toBe('complete_profile');
  });

  it('blocks unapproved doctors fail-closed on clinical gates while reporting actor and next step', async () => {
    const admin = buildMockAdmin({
      doctor: {
        id: '00000000-0000-4000-8000-000000000105',
        user_id: '00000000-0000-4000-8000-000000000205',
        active: true,
        care_country: 'AR',
        license_type: 'MP',
        license_number: '000555',
        uf_brazil: null,
        enrollment_jurisdiction: 'Buenos Aires',
        enrollment_entity: null,
        specialty: 'Pediatría',
      },
      profile: {
        user_id: '00000000-0000-4000-8000-000000000205',
        role: 'doctor',
        active: true,
        deleted_at: null,
        sss_validation_status: 'pending_review',
      },
      clinicalApproved: false,
    });

    const clinicalResult = await resolveCurrentDoctor(
      admin,
      '00000000-0000-4000-8000-000000000205',
      { requireClinicalApproval: true, surface: 'test-clinical-gate' },
    );

    expect(clinicalResult.ok).toBe(false);
    if (clinicalResult.ok !== false) return;
    expect(clinicalResult.reason).toBe('verification_pending');
    expect(clinicalResult.verification.state).toBe('pending_review');
    expect(clinicalResult.verification.actor).toBe('admin');

    const response = buildDoctorLinkErrorResponse(clinicalResult);
    expect(response.status).toBe(403);
    const body = (await response.json()) as {
      error: { message: string; details: Record<string, unknown> };
    };
    expect(body.error.message).toBe('doctor_verification_pending');
    expect(body.error.details.verificationState).toBe('pending_review');
    expect(body.error.details.actor).toBe('admin');
    expect(body.error.details.recoveryHref).toBe('/doctors/perfil#license-verification');

    // Non-clinical self-service endpoints (e.g. availability/accounting) still resolve the same doctor.
    const selfServiceResult = await resolveCurrentDoctor(
      admin,
      '00000000-0000-4000-8000-000000000205',
      { requireActive: false, requireClinicalApproval: false, surface: 'test-self-service' },
    );
    expect(selfServiceResult.ok).toBe(true);
  });

  it('resolves doctor context via profiles.role when JWT metadata lacks role', async () => {
    const admin = buildMockAdmin({
      doctor: {
        id: '00000000-0000-4000-8000-000000000106',
        user_id: '00000000-0000-4000-8000-000000000206',
        active: true,
        care_country: 'AR',
        license_type: 'MN',
        license_number: '000666',
        uf_brazil: null,
        enrollment_jurisdiction: 'CABA',
        enrollment_entity: null,
        specialty: 'Clínica Médica',
      },
      profile: {
        user_id: '00000000-0000-4000-8000-000000000206',
        role: 'doctor',
        active: true,
        deleted_at: null,
        sss_validation_status: 'valid',
      },
    });
    mocks.createAstroAdminClient.mockReturnValue(admin);

    const ctx = await resolveDoctorContext(
      new Request('https://www.autamedica.com/api/doctors/appointments'),
      {
        session: {
          user: {
            id: '00000000-0000-4000-8000-000000000206',
            app_metadata: {},
            user_metadata: {},
          },
        },
      },
    );

    expect(ctx).toEqual({
      userId: '00000000-0000-4000-8000-000000000206',
      doctorId: '00000000-0000-4000-8000-000000000106',
    });
  });
});
