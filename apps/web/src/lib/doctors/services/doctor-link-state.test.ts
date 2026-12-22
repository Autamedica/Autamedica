import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-client';
import {
  buildDoctorJurisdictionSummary,
  deriveDoctorVerificationViewModel,
  formatDoctorLicenseDisplay,
  inferArgentinaLicenseType,
  mapDoctorApiError,
  type DoctorVerificationInput,
} from './doctor-link-state';

describe('doctor-link-state verification state machine (Ref #1063)', () => {
  it('never treats a verified Argentine doctor (valid or exempt) as pending', () => {
    const arValidDoctor: DoctorVerificationInput = {
      id: 'doc-ar-valid',
      active: true,
      careCountry: 'AR',
      licenseType: 'MN',
      licenseNumber: '000123',
      enrollmentJurisdiction: 'CABA',
      clinicalApproved: true,
      profile: {
        role: 'doctor',
        active: true,
        sssValidationStatus: 'valid',
        sssLastCheckedAt: '2026-12-10T10:00:00Z',
      },
      licenses: [
        {
          license_type: 'MN',
          license_number: '000123',
          province: 'CABA',
          status: 'active',
        },
      ],
    };

    const vmEs = deriveDoctorVerificationViewModel(arValidDoctor, 'es');
    expect(vmEs.state).toBe('verified');
    expect(vmEs.isVerified).toBe(true);
    expect(vmEs.canPractice).toBe(true);
    expect(vmEs.actor).toBe('none');
    expect(vmEs.jurisdiction.careCountry).toBe('AR');
    expect(vmEs.jurisdiction.formattedLicense).toBe('MN 000123');

    const arExemptDoctor: DoctorVerificationInput = {
      ...arValidDoctor,
      clinicalApproved: null,
      profile: {
        role: 'doctor',
        active: true,
        sssValidationStatus: 'exempt',
      },
    };
    const vmExempt = deriveDoctorVerificationViewModel(arExemptDoctor, 'es');
    expect(vmExempt.state).toBe('verified');
    expect(vmExempt.isVerified).toBe(true);
  });

  it('never treats a verified Brazilian CRM doctor as pending even when AR sssValidationStatus is pending', () => {
    const brVerifiedDoctor: DoctorVerificationInput = {
      id: 'doc-br-valid',
      active: true,
      careCountry: 'BR',
      licenseType: 'CRM',
      ufBrazil: 'SP',
      licenseNumber: '000456',
      profile: {
        role: 'doctor',
        active: true,
        sssValidationStatus: 'pending',
      },
      licenses: [
        {
          license_type: 'CRM',
          license_number: '000456',
          uf_brazil: 'SP',
          status: 'active',
          cfm_validation_status: 'valid',
          cfm_evidence_path: 'synthetic/crm-proof.pdf',
          cfm_review_notes: 'Synthetic CFM manual review confirmed in test.',
          cfm_reviewed_by: '00000000-0000-4000-8000-000000000099',
          cfm_reviewed_at: '2026-12-12T12:00:00Z',
          cfm_last_checked_at: '2026-12-12T12:00:00Z',
        },
      ],
    };

    const vmPt = deriveDoctorVerificationViewModel(brVerifiedDoctor, 'pt');
    expect(vmPt.state).toBe('verified');
    expect(vmPt.isVerified).toBe(true);
    expect(vmPt.canPractice).toBe(true);
    expect(vmPt.jurisdiction.careCountry).toBe('BR');
    expect(vmPt.jurisdiction.formattedLicense).toBe('CRM-SP 000456');

    // Switching UI language to Spanish must NOT alter BR professional jurisdiction or verification status.
    const vmEs = deriveDoctorVerificationViewModel(brVerifiedDoctor, 'es');
    expect(vmEs.state).toBe('verified');
    expect(vmEs.isVerified).toBe(true);
    expect(vmEs.jurisdiction.careCountry).toBe('BR');
    expect(vmEs.jurisdiction.formattedLicense).toBe('CRM-SP 000456');
    expect(vmEs.jurisdiction.jurisdictionLabel).toBe('UF SP · Brasil');
  });

  it('informs who must act, what is missing, next step, and allowed actions meanwhile for pending states in ES and PT', () => {
    const pendingReviewDoctor: DoctorVerificationInput = {
      id: 'doc-ar-review',
      active: false,
      careCountry: 'AR',
      licenseType: 'MP',
      licenseNumber: '000789',
      enrollmentJurisdiction: 'Córdoba',
      profile: {
        role: 'doctor',
        active: true,
        sssValidationStatus: 'pending_review',
        sssLastCheckedAt: '2026-12-15T09:00:00Z',
      },
    };

    const esVm = deriveDoctorVerificationViewModel(pendingReviewDoctor, 'es', 'corr-11112222');
    expect(esVm.state).toBe('pending_review');
    expect(esVm.isVerified).toBe(false);
    expect(esVm.actor).toBe('admin');
    expect(esVm.actorLabel).toContain('AutaMedica');
    expect(esVm.whatIsMissing.length).toBeGreaterThan(15);
    expect(esVm.nextStep.length).toBeGreaterThan(15);
    expect(esVm.allowedMeanwhile.length).toBeGreaterThan(15);
    expect(esVm.ctaHref).toBe('/doctors/perfil#license-verification');
    expect(esVm.correlationId).toBe('corr-11112222');

    const ptVm = deriveDoctorVerificationViewModel(pendingReviewDoctor, 'pt', 'corr-11112222');
    expect(ptVm.state).toBe('pending_review');
    expect(ptVm.actor).toBe('admin');
    expect(ptVm.actorLabel).toContain('equipe AutaMedica');
    expect(ptVm.allowedMeanwhile).toContain('Enquanto isso');
    // Switching language to PT must preserve Argentina/Córdoba/MP jurisdiction.
    expect(ptVm.jurisdiction.careCountry).toBe('AR');
    expect(ptVm.jurisdiction.formattedLicense).toBe('MP 000789');
    expect(ptVm.jurisdiction.jurisdictionLabel).toBe('Córdoba · Argentina');

    // Doctor action needed when AR license is not yet verified automatically.
    const unverifiedArDoctor: DoctorVerificationInput = {
      ...pendingReviewDoctor,
      profile: { role: 'doctor', active: true, sssValidationStatus: 'pending' },
    };
    const doctorActionVm = deriveDoctorVerificationViewModel(unverifiedArDoctor, 'es');
    expect(doctorActionVm.state).toBe('pending_verification');
    expect(doctorActionVm.actor).toBe('doctor');

    // External action needed when license is suspended.
    const suspendedDoctor: DoctorVerificationInput = {
      ...pendingReviewDoctor,
      licenses: [{ license_type: 'MP', license_number: '000789', province: 'Córdoba', status: 'suspended' }],
    };
    const suspendedVm = deriveDoctorVerificationViewModel(suspendedDoctor, 'pt');
    expect(suspendedVm.state).toBe('suspended');
    expect(suspendedVm.actor).toBe('external');
  });

  it('tracks independent verification status per license when a doctor holds multiple registrations', () => {
    const dualDoctor: DoctorVerificationInput = {
      id: 'doc-dual-1',
      active: true,
      careCountry: 'AR',
      licenseType: 'MN',
      licenseNumber: '001001',
      enrollmentJurisdiction: 'CABA',
      profile: {
        role: 'doctor',
        active: true,
        sssValidationStatus: 'valid',
      },
      licenses: [
        {
          license_type: 'MN',
          license_number: '001001',
          province: 'CABA',
          status: 'active',
        },
        {
          license_type: 'CRM',
          license_number: '002002',
          uf_brazil: 'RS',
          status: 'inactive',
          cfm_validation_status: 'pending_review',
        },
      ],
    };

    const summary = buildDoctorJurisdictionSummary(dualDoctor, 'es');
    expect(summary.licenses).toHaveLength(2);
    expect(summary.licenses[0]).toMatchObject({
      country: 'AR',
      formattedLicense: 'MN 001001',
      status: 'verified',
    });
    expect(summary.licenses[1]).toMatchObject({
      country: 'BR',
      formattedLicense: 'CRM-RS 002002',
      status: 'pending_review',
    });
  });

  it('distinguishes rejected credentials with actionable correction reason and approved_inactive_sync desync', () => {
    const rejectedDoctor: DoctorVerificationInput = {
      id: 'doc-rej-1',
      active: false,
      careCountry: 'AR',
      licenseType: 'MN',
      licenseNumber: '003003',
      profile: {
        role: 'doctor',
        active: true,
        sssValidationStatus: 'rejected',
      },
      credentialFiles: [
        {
          kind: 'degree',
          review_status: 'rejected',
          correction_reason: 'Imagen borrosa en el número de matrícula',
        },
      ],
    };

    const rejectedVm = deriveDoctorVerificationViewModel(rejectedDoctor, 'es');
    expect(rejectedVm.state).toBe('rejected');
    expect(rejectedVm.actor).toBe('doctor');
    expect(rejectedVm.whatIsMissing).toContain('Imagen borrosa en el número de matrícula');

    const desyncedDoctor: DoctorVerificationInput = {
      id: 'doc-sync-1',
      active: false,
      careCountry: 'AR',
      licenseType: 'MN',
      licenseNumber: '004004',
      profile: {
        role: 'doctor',
        active: true,
        sssValidationStatus: 'valid',
      },
    };
    const desyncVm = deriveDoctorVerificationViewModel(desyncedDoctor, 'pt');
    expect(desyncVm.state).toBe('approved_inactive_sync');
    expect(desyncVm.isVerified).toBe(false);
    expect(desyncVm.actor).toBe('admin');
  });

  it('infers MN vs MP cleanly and formats AR and BR licenses consistently', () => {
    expect(inferArgentinaLicenseType({ licenseType: 'MP', province: 'Buenos Aires' })).toBe('MP');
    expect(inferArgentinaLicenseType({ licenseNumber: 'MP 55112', province: 'CABA' })).toBe('MP');
    expect(inferArgentinaLicenseType({ licenseNumber: '12345', province: 'Córdoba' })).toBe('MP');
    expect(inferArgentinaLicenseType({ licenseNumber: '12345', province: 'CABA' })).toBe('MN');

    expect(
      formatDoctorLicenseDisplay({
        careCountry: 'BR',
        licenseType: 'CRM',
        ufBrazil: 'RS',
        licenseNumber: '009988',
      }),
    ).toBe('CRM-RS 009988');
    expect(
      formatDoctorLicenseDisplay({
        careCountry: 'AR',
        licenseType: 'MP',
        province: 'Mendoza',
        licenseNumber: 'MP-007766',
      }),
    ).toBe('MP 007766');
    expect(
      formatDoctorLicenseDisplay({
        careCountry: 'AR',
        licenseType: 'MN',
        licenseNumber: 'PENDING-12345678',
      }),
    ).toBeNull();
  });

  it('never leaks raw doctor_verification_pending or doctor_not_found codes to clinicians in ES or PT', () => {
    const pendingApiError = new ApiError('doctor_verification_pending', 403, 'FORBIDDEN', {
      correlationId: 'abcd1234-0000-4000-8000-000000000001',
      verificationState: 'pending_review',
      actor: 'admin',
      recoveryHref: '/doctors/perfil#license-verification',
    });

    for (const locale of ['es', 'pt'] as const) {
      const mappedPending = mapDoctorApiError(pendingApiError, locale);
      expect(mappedPending.isLinkOrVerificationBlock).toBe(true);
      expect(mappedPending.message).not.toContain('doctor_verification_pending');
      expect(mappedPending.title).not.toContain('doctor_verification_pending');
      expect(mappedPending.actorLabel).toBeTruthy();
      expect(mappedPending.nextStep).toBeTruthy();
      expect(mappedPending.ctaHref).toBe('/doctors/perfil#license-verification');
      expect(mappedPending.correlationId).toBe('abcd1234-0000-4000-8000-000000000001');

      const mappedNotFound = mapDoctorApiError(
        new ApiError('doctor_not_found', 403, 'FORBIDDEN', {
          correlationId: 'efgh5678-0000-4000-8000-000000000002',
        }),
        locale,
      );
      expect(mappedNotFound.isLinkOrVerificationBlock).toBe(true);
      expect(mappedNotFound.message).not.toContain('doctor_not_found');
      expect(mappedNotFound.title).not.toContain('doctor_not_found');
      expect(mappedNotFound.ctaHref).toBe('/doctors/perfil');
      expect(mappedNotFound.correlationId).toBe('efgh5678-0000-4000-8000-000000000002');
    }
  });
});
