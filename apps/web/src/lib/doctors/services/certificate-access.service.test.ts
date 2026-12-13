import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  authorizeCertificateRead,
  filterDoctorLinkedPatientIds,
  hasActiveDoctorPatientLink,
  recordCertificateAccessAudit,
} from './certificate-access.service';

interface MockDbState {
  doctor: Record<string, unknown> | null;
  patient: Record<string, unknown> | null;
  doctorPatientRows: Array<Record<string, unknown>>;
  auditInserts: Array<Record<string, unknown>>;
}

function createMockAdmin(state: MockDbState) {
  return {
    from: (table: string) => {
      if (table === 'doctors') {
        const chain: Record<string, unknown> = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          maybeSingle: vi.fn(async () => ({ data: state.doctor, error: null })),
        };
        return chain;
      }

      if (table === 'patients') {
        const chain: Record<string, unknown> = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          maybeSingle: vi.fn(async () => ({ data: state.patient, error: null })),
        };
        return chain;
      }

      if (table === 'doctor_patient') {
        const filters: Record<string, unknown> = {};
        let inPatientIds: string[] | null = null;
        let requireEndedNull = false;

        const matching = () =>
          state.doctorPatientRows.filter((row) => {
            if (filters.doctor_id && row.doctor_id !== filters.doctor_id) return false;
            if (filters.patient_id && row.patient_id !== filters.patient_id) return false;
            if (filters.status && row.status !== filters.status) return false;
            if (requireEndedNull && row.ended_at !== null && row.ended_at !== undefined) {
              return false;
            }
            if (inPatientIds && !inPatientIds.includes(String(row.patient_id))) return false;
            return true;
          });

        const chain: Record<string, unknown> = {
          select: vi.fn(() => chain),
          eq: vi.fn((col: string, val: unknown) => {
            filters[col] = val;
            return chain;
          }),
          in: vi.fn((col: string, vals: string[]) => {
            if (col === 'patient_id') inPatientIds = vals;
            return chain;
          }),
          is: vi.fn((col: string, val: unknown) => {
            if (col === 'ended_at' && val === null) requireEndedNull = true;
            return chain;
          }),
          limit: vi.fn(() => chain),
          maybeSingle: vi.fn(async () => ({
            data: matching()[0] ?? null,
            error: null,
          })),
          then: (resolve: (val: unknown) => void) =>
            Promise.resolve({ data: matching(), error: null }).then(resolve),
        };
        return chain;
      }

      if (table === 'audit_logs') {
        return {
          insert: vi.fn(async (payload: Record<string, unknown>) => {
            state.auditInserts.push(payload);
            return { error: null };
          }),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };
}

describe('certificate-access.service', () => {
  let state: MockDbState;

  beforeEach(() => {
    state = {
      doctor: { id: 'doc-1', user_id: 'uid-doc-1', active: true },
      patient: { user_id: 'uid-pat-1' },
      doctorPatientRows: [
        { doctor_id: 'doc-1', patient_id: 'pat-1', status: 'active', ended_at: null },
      ],
      auditInserts: [],
    };
  });

  it('allows patient owner to read own signed, non-revoked certificate', async () => {
    const admin = createMockAdmin(state);
    const result = await authorizeCertificateRead(
      admin as never,
      { id: 'cert-1', doctor_id: 'doc-1', patient_id: 'pat-1', status: 'signed' },
      'uid-pat-1',
    );
    expect(result).toEqual({ authorized: true, actor: 'patient', doctorId: null });
  });

  it('denies patient owner on draft or revoked certificates', async () => {
    const admin = createMockAdmin(state);
    const draftResult = await authorizeCertificateRead(
      admin as never,
      { id: 'cert-draft', doctor_id: 'doc-1', patient_id: 'pat-1', status: 'draft' },
      'uid-pat-1',
    );
    expect(draftResult).toEqual({
      authorized: false,
      reason: 'certificate_unavailable_for_patient',
    });

    const revokedResult = await authorizeCertificateRead(
      admin as never,
      {
        id: 'cert-rev',
        doctor_id: 'doc-1',
        patient_id: 'pat-1',
        status: 'signed',
        revoked_at: '2026-12-13T00:00:00.000Z',
      },
      'uid-pat-1',
    );
    expect(revokedResult).toEqual({
      authorized: false,
      reason: 'certificate_unavailable_for_patient',
    });
  });

  it('allows actively linked doctor to read signed certificates (including another issuer) and own drafts', async () => {
    const admin = createMockAdmin(state);

    const signedFromColleague = await authorizeCertificateRead(
      admin as never,
      { id: 'cert-1', doctor_id: 'doc-2', patient_id: 'pat-1', status: 'signed' },
      'uid-doc-1',
    );
    expect(signedFromColleague).toEqual({
      authorized: true,
      actor: 'doctor',
      doctorId: 'doc-1',
    });

    const ownDraft = await authorizeCertificateRead(
      admin as never,
      { id: 'cert-2', doctor_id: 'doc-1', patient_id: 'pat-1', status: 'draft' },
      'uid-doc-1',
    );
    expect(ownDraft).toEqual({
      authorized: true,
      actor: 'doctor',
      doctorId: 'doc-1',
    });
  });

  it('denies actively linked doctor from reading another doctor draft', async () => {
    const admin = createMockAdmin(state);
    const result = await authorizeCertificateRead(
      admin as never,
      { id: 'cert-other-draft', doctor_id: 'doc-2', patient_id: 'pat-1', status: 'draft' },
      'uid-doc-1',
    );
    expect(result).toEqual({
      authorized: false,
      reason: 'draft_owned_by_another_doctor',
    });
  });

  it('denies doctor immediately when doctor_patient link is missing or inactive', async () => {
    state.doctorPatientRows = [
      {
        doctor_id: 'doc-1',
        patient_id: 'pat-1',
        status: 'inactive',
        ended_at: '2026-12-13T01:00:00.000Z',
      },
    ];
    const admin = createMockAdmin(state);

    expect(await hasActiveDoctorPatientLink(admin as never, 'doc-1', 'pat-1')).toBe(false);

    const result = await authorizeCertificateRead(
      admin as never,
      { id: 'cert-1', doctor_id: 'doc-1', patient_id: 'pat-1', status: 'signed' },
      'uid-doc-1',
    );
    expect(result).toEqual({
      authorized: false,
      reason: 'doctor_patient_link_inactive',
    });
  });

  it('denies unrelated or unauthenticated callers', async () => {
    const admin = createMockAdmin(state);

    expect(
      await authorizeCertificateRead(
        admin as never,
        { id: 'cert-1', doctor_id: 'doc-1', patient_id: 'pat-1', status: 'signed' },
        '',
      ),
    ).toEqual({ authorized: false, reason: 'unauthenticated' });

    expect(
      await authorizeCertificateRead(
        admin as never,
        { id: 'cert-1', doctor_id: 'doc-1', patient_id: 'pat-1', status: 'signed' },
        'uid-other-user',
      ),
    ).toEqual({ authorized: false, reason: 'not_authorized_actor' });
  });

  it('filters patient IDs to only active doctor_patient links and audits zero-PII events', async () => {
    state.doctorPatientRows = [
      { doctor_id: 'doc-1', patient_id: 'pat-1', status: 'active', ended_at: null },
      {
        doctor_id: 'doc-1',
        patient_id: 'pat-revoked',
        status: 'inactive',
        ended_at: '2026-12-13T01:00:00.000Z',
      },
    ];
    const admin = createMockAdmin(state);

    const linked = await filterDoctorLinkedPatientIds(admin as never, 'doc-1', [
      'pat-1',
      'pat-revoked',
      'pat-missing',
    ]);
    expect(Array.from(linked)).toEqual(['pat-1']);

    const audited = await recordCertificateAccessAudit(admin as never, {
      actorUserId: 'uid-doc-1',
      certificateId: 'cert-1',
      actorRole: 'doctor',
      mode: 'signed_url',
      outcome: 'denied',
      reason: 'doctor_patient_link_inactive',
    });
    expect(audited).toBe(true);
    expect(state.auditInserts).toEqual([
      {
        user_id: 'uid-doc-1',
        action: 'certificate_access_denied',
        resource_type: 'medical_certificate',
        resource_id: 'cert-1',
        metadata: {
          actor_role: 'doctor',
          mode: 'signed_url',
          outcome: 'denied',
          reason: 'doctor_patient_link_inactive',
        },
      },
    ]);

    const noInsertAdmin = { from: () => ({ select: vi.fn() }) };
    expect(
      await recordCertificateAccessAudit(noInsertAdmin as never, {
        actorUserId: 'uid-doc-1',
        certificateId: 'cert-1',
        actorRole: 'doctor',
        mode: 'pdf_stream',
        outcome: 'granted',
      }),
    ).toBe(false);
  });
});
