import type { Locale } from '@/i18n/index';
import {
  getDoctorLicenseNumber,
  getDoctorUfBrazil,
  resolveDoctorCareCountry,
  type DoctorJurisdictionLike,
} from '@/lib/doctors/lib/doctor-jurisdiction';

/**
 * Canonical verification states mapped strictly to existing database columns:
 * - public.profiles (role, active, deleted_at, sss_validation_status, sss_last_checked_at)
 * - public.doctors (id, active, care_country, license_type, license_number, uf_brazil, enrollment_jurisdiction)
 * - public.doctor_licenses (status, license_type, license_number, province, uf_brazil, cfm_validation_status, cfm_last_checked_at)
 * - public.doctor_credential_files (kind, review_status, submitted_at, reviewed_at, correction_reason)
 * - app_private.is_doctor_dispatch_approved(doctor_id)
 */
export type DoctorVerificationState =
  | 'verified'
  | 'missing_doctor_record'
  | 'missing_profile_record'
  | 'inactive_role_mismatch'
  | 'license_unconfigured'
  | 'pending_verification'
  | 'pending_review'
  | 'rejected'
  | 'suspended'
  | 'approved_inactive_sync';

export type DoctorVerificationActor = 'doctor' | 'admin' | 'external' | 'none';
export type DoctorVerificationTone = 'verified' | 'info' | 'warning' | 'error';

export interface DoctorLicenseRecordLike {
  id?: string | null;
  license_type?: string | null;
  licenseType?: string | null;
  license_number?: string | null;
  licenseNumber?: string | null;
  province?: string | null;
  uf_brazil?: string | null;
  ufBrazil?: string | null;
  status?: string | null;
  cfm_validation_status?: string | null;
  cfmValidationStatus?: string | null;
  cfm_evidence_path?: string | null;
  cfmEvidencePath?: string | null;
  cfm_review_notes?: string | null;
  cfmReviewNotes?: string | null;
  cfm_reviewed_by?: string | null;
  cfmReviewedBy?: string | null;
  cfm_reviewed_at?: string | null;
  cfmReviewedAt?: string | null;
  cfm_last_checked_at?: string | null;
  cfmLastCheckedAt?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
  updated_at?: string | null;
  updatedAt?: string | null;
}

export interface DoctorCredentialFileLike {
  kind?: string | null;
  review_status?: string | null;
  reviewStatus?: string | null;
  status?: string | null;
  submitted_at?: string | null;
  submittedAt?: string | null;
  reviewed_at?: string | null;
  reviewedAt?: string | null;
  correction_reason?: string | null;
  correctionReason?: string | null;
}

export interface DoctorLinkSnapshotPayload {
  state: DoctorVerificationState;
  isVerified: boolean;
  canPractice: boolean;
  actor: DoctorVerificationActor;
  since: string | null;
  origin: 'automatic' | 'manual' | 'external' | null;
  reason: string | null;
  correlationId?: string | null;
  careCountry: 'AR' | 'BR' | null;
  licenseType: string | null;
  formattedLicense: string | null;
  jurisdictionLabel: string | null;
}

export interface DoctorLicenseSummary {
  country: 'AR' | 'BR' | null;
  licenseType: string;
  formattedLicense: string;
  jurisdictionLabel: string | null;
  status: 'verified' | 'pending_review' | 'pending' | 'rejected' | 'suspended';
  lastCheckedAt: string | null;
}

export interface DoctorJurisdictionSummary {
  careCountry: 'AR' | 'BR' | null;
  countryLabel: string;
  jurisdictionLabel: string | null;
  licenseType: string | null;
  formattedLicense: string | null;
  licenses: DoctorLicenseSummary[];
}

export interface DoctorVerificationViewModel {
  state: DoctorVerificationState;
  isVerified: boolean;
  canPractice: boolean;
  tone: DoctorVerificationTone;
  actor: DoctorVerificationActor;
  actorLabel: string;
  badgeLabel: string;
  title: string;
  whatIsMissing: string;
  nextStep: string;
  allowedMeanwhile: string;
  blockedCapabilities: string;
  ctaLabel: string;
  ctaHref: string;
  since: string | null;
  reason: string | null;
  correlationId: string | null;
  jurisdiction: DoctorJurisdictionSummary;
}

export interface DoctorVerificationInput extends DoctorJurisdictionLike {
  id?: string | null;
  active?: boolean | null;
  enrollment_jurisdiction?: string | null;
  enrollmentJurisdiction?: string | null;
  updated_at?: string | null;
  updatedAt?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
  clinicalApproved?: boolean | null;
  clinical_approved?: boolean | null;
  guardApproved?: boolean | null;
  guard_approved?: boolean | null;
  verification?: DoctorLinkSnapshotPayload | null;
  licenses?: DoctorLicenseRecordLike[] | null;
  doctor_licenses?: DoctorLicenseRecordLike[] | null;
  doctorLicenses?: DoctorLicenseRecordLike[] | null;
  credentialFiles?: DoctorCredentialFileLike[] | null;
  credential_files?: DoctorCredentialFileLike[] | null;
  profile?: {
    role?: string | null;
    active?: boolean | null;
    deleted_at?: string | null;
    deletedAt?: string | null;
    sss_validation_status?: string | null;
    sssValidationStatus?: string | null;
    sss_last_checked_at?: string | null;
    sssLastCheckedAt?: string | null;
    matricula_nacional?: string | null;
    matriculaNacional?: string | null;
  } | null;
}

export interface MappedDoctorApiError {
  code: string;
  title: string;
  message: string;
  actorLabel?: string;
  nextStep?: string;
  allowedMeanwhile?: string;
  ctaLabel?: string;
  ctaHref?: string;
  correlationId?: string;
  verificationState?: DoctorVerificationState;
  isLinkOrVerificationBlock: boolean;
}

const DOCTOR_ROLES = new Set(['doctor', 'organization_admin', 'platform_admin', 'admin']);

export function isPlaceholderLicenseNumber(value: string | null | undefined): boolean {
  const trimmed = String(value ?? '').trim();
  return trimmed === '' || /^PENDING(-|$)/i.test(trimmed);
}

export function normalizeDigits(value: string | null | undefined): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function inferArgentinaLicenseType(input: {
  licenseType?: string | null;
  licenseNumber?: string | null;
  province?: string | null;
}): 'MN' | 'MP' {
  const rawNumber = String(input.licenseNumber ?? '').trim().toUpperCase();
  const prefixMatch = /^(MN|MP)(?=\s*[-.:/]?\s*\d)/.exec(rawNumber);
  if (prefixMatch?.[1] === 'MN' || prefixMatch?.[1] === 'MP') {
    return prefixMatch[1];
  }
  const explicit = String(input.licenseType ?? '').trim().toUpperCase();
  if (explicit === 'MN' || explicit === 'MP') {
    return explicit;
  }
  const province = String(input.province ?? '').trim().toUpperCase();
  if (province && province !== 'CABA' && province !== 'CAPITAL FEDERAL') {
    return 'MP';
  }
  return 'MN';
}

export function formatDoctorLicenseDisplay(input: {
  careCountry?: 'AR' | 'BR' | null;
  licenseType?: string | null;
  licenseNumber?: string | null;
  ufBrazil?: string | null;
  province?: string | null;
}): string | null {
  const rawNumber = String(input.licenseNumber ?? '').trim();
  if (isPlaceholderLicenseNumber(rawNumber)) return null;

  const type = String(input.licenseType ?? '').trim().toUpperCase();
  const uf = String(input.ufBrazil ?? '').trim().toUpperCase();
  const province = String(input.province ?? '').trim();

  if (input.careCountry === 'BR' || type === 'CRM') {
    const cleanNum = rawNumber.replace(/^CRM[-\s/]*[A-Z]{0,2}[-\s/]*/i, '').trim() || rawNumber;
    return uf ? `CRM-${uf} ${cleanNum}` : `CRM ${cleanNum}`;
  }

  if (input.careCountry === 'AR' || type === 'MN' || type === 'MP') {
    const arType = inferArgentinaLicenseType({
      licenseType: type || null,
      licenseNumber: rawNumber,
      province: province || null,
    });
    const cleanNum = rawNumber.replace(/^(MN|MP)\s*[-.:/]?\s*/i, '').trim() || rawNumber;
    return `${arType} ${cleanNum}`;
  }

  return type ? `${type} ${rawNumber}` : rawNumber;
}

export function isCfmLicenseApproved(
  license: DoctorLicenseRecordLike,
  doctorLicenseNumber?: string | null,
  doctorUfBrazil?: string | null,
): boolean {
  const type = String(license.licenseType ?? license.license_type ?? '').trim().toUpperCase();
  const status = String(license.status ?? '').trim().toLowerCase();
  const cfmStatus = String(
    license.cfmValidationStatus ?? license.cfm_validation_status ?? '',
  ).trim().toLowerCase();

  if (type !== 'CRM' || status !== 'active' || cfmStatus !== 'valid') {
    return false;
  }

  const licUf = String(license.ufBrazil ?? license.uf_brazil ?? '').trim().toUpperCase();
  const expectedUf = String(doctorUfBrazil ?? '').trim().toUpperCase();
  if (expectedUf && licUf && licUf !== expectedUf) {
    return false;
  }

  const licDigits = normalizeDigits(license.licenseNumber ?? license.license_number);
  const docDigits = normalizeDigits(doctorLicenseNumber);
  if (docDigits && licDigits && licDigits !== docDigits) {
    return false;
  }

  const evidence = String(license.cfmEvidencePath ?? license.cfm_evidence_path ?? '').trim();
  const notes = String(license.cfmReviewNotes ?? license.cfm_review_notes ?? '').trim();
  const reviewedBy = license.cfmReviewedBy ?? license.cfm_reviewed_by;
  const reviewedAt = license.cfmReviewedAt ?? license.cfm_reviewed_at;
  const checkedAt = license.cfmLastCheckedAt ?? license.cfm_last_checked_at;

  // When full audit columns are present (server/DB), enforce full CFM parity with SQL.
  // If audit columns are omitted in a summary DTO, status === 'active' && cfmStatus === 'valid' still applies.
  const hasAuditMetadata =
    'cfm_evidence_path' in license ||
    'cfmEvidencePath' in license ||
    'cfm_reviewed_at' in license ||
    'cfmReviewedAt' in license;

  if (hasAuditMetadata) {
    return Boolean(evidence && notes.length >= 10 && reviewedBy && reviewedAt && checkedAt);
  }

  return true;
}

function summarizeLicenseRow(
  row: DoctorLicenseRecordLike,
  sssStatus: string,
): DoctorLicenseSummary | null {
  const type = String(row.licenseType ?? row.license_type ?? '').trim().toUpperCase();
  const num = String(row.licenseNumber ?? row.license_number ?? '').trim();
  if (!type || isPlaceholderLicenseNumber(num)) return null;

  const uf = String(row.ufBrazil ?? row.uf_brazil ?? '').trim().toUpperCase() || null;
  const province = String(row.province ?? '').trim() || null;
  const country: 'AR' | 'BR' | null =
    type === 'CRM' ? 'BR' : type === 'MN' || type === 'MP' ? 'AR' : null;
  const rowStatus = String(row.status ?? '').trim().toLowerCase();
  const cfmStatus = String(
    row.cfmValidationStatus ?? row.cfm_validation_status ?? '',
  ).trim().toLowerCase();

  let status: DoctorLicenseSummary['status'] = 'pending';
  if (rowStatus === 'suspended') {
    status = 'suspended';
  } else if (country === 'BR') {
    if (isCfmLicenseApproved(row, num, uf)) {
      status = 'verified';
    } else if (cfmStatus === 'rejected') {
      status = 'rejected';
    } else if (cfmStatus === 'pending_review') {
      status = 'pending_review';
    } else {
      status = 'pending';
    }
  } else if (country === 'AR') {
    if (rowStatus === 'active' && (sssStatus === 'valid' || sssStatus === 'exempt')) {
      status = 'verified';
    } else if (sssStatus === 'rejected') {
      status = 'rejected';
    } else if (sssStatus === 'pending_review') {
      status = 'pending_review';
    } else {
      status = 'pending';
    }
  }

  const formattedLicense =
    formatDoctorLicenseDisplay({
      careCountry: country,
      licenseType: type,
      licenseNumber: num,
      ufBrazil: uf,
      province,
    }) ?? `${type} ${num}`;

  const jurisdictionLabel =
    country === 'BR'
      ? uf
        ? `${uf}, Brasil`
        : 'Brasil'
      : country === 'AR'
        ? province
          ? `${province}, Argentina`
          : 'Argentina'
        : province;

  return {
    country,
    licenseType: type,
    formattedLicense,
    jurisdictionLabel,
    status,
    lastCheckedAt:
      row.cfmLastCheckedAt ?? row.cfm_last_checked_at ?? row.updatedAt ?? row.updated_at ?? null,
  };
}

export function buildDoctorJurisdictionSummary(
  doctor: DoctorVerificationInput | null | undefined,
  locale: Locale = 'es',
): DoctorJurisdictionSummary {
  const isPt = locale === 'pt';
  const careCountry = resolveDoctorCareCountry(doctor);
  const ufBrazil = getDoctorUfBrazil(doctor);
  const licenseNumber = getDoctorLicenseNumber(doctor);
  const province = String(
    doctor?.enrollmentJurisdiction ?? doctor?.enrollment_jurisdiction ?? '',
  ).trim() || null;
  const rawLicenseType = String(doctor?.licenseType ?? doctor?.license_type ?? '').trim().toUpperCase() || null;
  const licenseType =
    careCountry === 'BR'
      ? 'CRM'
      : careCountry === 'AR'
        ? inferArgentinaLicenseType({
            licenseType: rawLicenseType,
            licenseNumber,
            province,
          })
        : rawLicenseType;

  const formattedLicense = formatDoctorLicenseDisplay({
    careCountry,
    licenseType,
    licenseNumber,
    ufBrazil,
    province,
  });

  const countryLabel =
    careCountry === 'BR'
      ? 'Brasil'
      : careCountry === 'AR'
        ? 'Argentina'
        : isPt
          ? 'País de atuação não definido'
          : 'País de ejercicio sin definir';

  const jurisdictionLabel =
    careCountry === 'BR'
      ? ufBrazil
        ? `UF ${ufBrazil} · Brasil`
        : 'Brasil'
      : careCountry === 'AR'
        ? province
          ? `${province} · Argentina`
          : 'Argentina'
        : province;

  const rawLicenses = doctor?.licenses ?? doctor?.doctorLicenses ?? doctor?.doctor_licenses ?? [];
  const sssStatus = String(
    doctor?.profile?.sssValidationStatus ?? doctor?.profile?.sss_validation_status ?? 'pending',
  ).trim().toLowerCase();

  const licenses = rawLicenses
    .map((row) => summarizeLicenseRow(row, sssStatus))
    .filter((entry): entry is DoctorLicenseSummary => entry !== null);

  return {
    careCountry,
    countryLabel,
    jurisdictionLabel,
    licenseType,
    formattedLicense,
    licenses,
  };
}

function resolveRawState(
  doctor: DoctorVerificationInput | null | undefined,
): {
  state: DoctorVerificationState;
  canPractice: boolean;
  since: string | null;
  origin: 'automatic' | 'manual' | 'external' | null;
  reason: string | null;
  correlationId: string | null;
} {
  if (!doctor) {
    return {
      state: 'missing_doctor_record',
      canPractice: false,
      since: null,
      origin: null,
      reason: null,
      correlationId: null,
    };
  }

  // If the server already computed the canonical snapshot (including SQL approval RPC), trust it.
  if (doctor.verification) {
    return {
      state: doctor.verification.state,
      canPractice: doctor.verification.canPractice,
      since: doctor.verification.since,
      origin: doctor.verification.origin,
      reason: doctor.verification.reason,
      correlationId: doctor.verification.correlationId ?? null,
    };
  }

  const profile = doctor.profile;
  if (profile === null) {
    return {
      state: 'missing_profile_record',
      canPractice: false,
      since: doctor.updatedAt ?? doctor.updated_at ?? null,
      origin: null,
      reason: null,
      correlationId: null,
    };
  }

  if (profile) {
    const profileBlocked =
      profile.active === false ||
      Boolean(profile.deletedAt ?? profile.deleted_at) ||
      (typeof profile.role === 'string' && profile.role.trim() !== '' && !DOCTOR_ROLES.has(profile.role));
    if (profileBlocked) {
      return {
        state: 'inactive_role_mismatch',
        canPractice: false,
        since: doctor.updatedAt ?? doctor.updated_at ?? null,
        origin: null,
        reason: null,
        correlationId: null,
      };
    }
  }

  const explicitApproved =
    doctor.clinicalApproved ??
    doctor.clinical_approved ??
    doctor.guardApproved ??
    doctor.guard_approved ??
    null;

  const careCountry = resolveDoctorCareCountry(doctor);
  const licenseNumber = getDoctorLicenseNumber(doctor);
  const ufBrazil = getDoctorUfBrazil(doctor);
  const licenses = doctor.licenses ?? doctor.doctorLicenses ?? doctor.doctor_licenses ?? [];
  const files = doctor.credentialFiles ?? doctor.credential_files ?? [];
  const rejectedFile = files.find(
    (f) => String(f.reviewStatus ?? f.review_status ?? f.status ?? '').toLowerCase() === 'rejected',
  );
  const rejectionReason =
    rejectedFile?.correctionReason ?? rejectedFile?.correction_reason ?? null;
  const sssStatus = String(
    profile?.sssValidationStatus ?? profile?.sss_validation_status ?? 'pending',
  ).trim().toLowerCase();
  const sssCheckedAt = profile?.sssLastCheckedAt ?? profile?.sss_last_checked_at ?? null;

  if (explicitApproved === true) {
    return {
      state: 'verified',
      canPractice: true,
      since: sssCheckedAt ?? doctor.updatedAt ?? doctor.updated_at ?? null,
      origin: careCountry === 'BR' ? 'manual' : 'automatic',
      reason: null,
      correlationId: null,
    };
  }

  if (isPlaceholderLicenseNumber(licenseNumber) || !careCountry) {
    return {
      state: 'license_unconfigured',
      canPractice: false,
      since: doctor.createdAt ?? doctor.created_at ?? null,
      origin: null,
      reason: null,
      correlationId: null,
    };
  }

  const hasSuspendedLicense = licenses.some(
    (row) => String(row.status ?? '').trim().toLowerCase() === 'suspended',
  );
  if (hasSuspendedLicense) {
    return {
      state: 'suspended',
      canPractice: false,
      since: sssCheckedAt ?? doctor.updatedAt ?? doctor.updated_at ?? null,
      origin: 'external',
      reason: rejectionReason,
      correlationId: null,
    };
  }

  if (careCountry === 'BR') {
    const matchingCrmRows = licenses.filter(
      (row) => String(row.licenseType ?? row.license_type ?? '').trim().toUpperCase() === 'CRM',
    );
    const hasApprovedCrm = matchingCrmRows.some((row) =>
      isCfmLicenseApproved(row, licenseNumber, ufBrazil),
    );
    const latestCrmCheck =
      matchingCrmRows
        .map((row) => row.cfmLastCheckedAt ?? row.cfm_last_checked_at ?? row.updatedAt ?? row.updated_at)
        .find(Boolean) ?? null;

    if (hasApprovedCrm) {
      if (doctor.active === true && explicitApproved !== false) {
        return {
          state: 'verified',
          canPractice: true,
          since: latestCrmCheck ?? doctor.updatedAt ?? doctor.updated_at ?? null,
          origin: 'manual',
          reason: null,
          correlationId: null,
        };
      }
      return {
        state: 'approved_inactive_sync',
        canPractice: false,
        since: latestCrmCheck ?? doctor.updatedAt ?? doctor.updated_at ?? null,
        origin: 'manual',
        reason: null,
        correlationId: null,
      };
    }

    const hasRejectedCrm =
      matchingCrmRows.some(
        (row) =>
          String(row.cfmValidationStatus ?? row.cfm_validation_status ?? '').toLowerCase() === 'rejected',
      ) || Boolean(rejectedFile);

    if (hasRejectedCrm) {
      return {
        state: 'rejected',
        canPractice: false,
        since: latestCrmCheck ?? rejectedFile?.reviewedAt ?? rejectedFile?.reviewed_at ?? null,
        origin: 'manual',
        reason: rejectionReason,
        correlationId: null,
      };
    }

    const hasSubmittedReview =
      matchingCrmRows.length > 0 ||
      files.some(
        (f) => String(f.reviewStatus ?? f.review_status ?? f.status ?? '').toLowerCase() === 'pending_review',
      );

    return {
      state: hasSubmittedReview ? 'pending_review' : 'pending_verification',
      canPractice: false,
      since: latestCrmCheck ?? doctor.updatedAt ?? doctor.updated_at ?? null,
      origin: hasSubmittedReview ? 'manual' : null,
      reason: null,
      correlationId: null,
    };
  }

  // Argentina (MN / MP + SSS / REFEPS)
  if (sssStatus === 'rejected' || Boolean(rejectedFile)) {
    return {
      state: 'rejected',
      canPractice: false,
      since: sssCheckedAt ?? rejectedFile?.reviewedAt ?? rejectedFile?.reviewed_at ?? null,
      origin: 'manual',
      reason: rejectionReason,
      correlationId: null,
    };
  }

  if (sssStatus === 'valid' || sssStatus === 'exempt') {
    const arLicenses = licenses.filter((row) => {
      const t = String(row.licenseType ?? row.license_type ?? '').trim().toUpperCase();
      return t === 'MN' || t === 'MP';
    });
    const hasActiveArLicense =
      arLicenses.length === 0
        ? true
        : arLicenses.some((row) => String(row.status ?? '').trim().toLowerCase() === 'active');

    if (doctor.active === true && hasActiveArLicense && explicitApproved !== false) {
      return {
        state: 'verified',
        canPractice: true,
        since: sssCheckedAt ?? doctor.updatedAt ?? doctor.updated_at ?? null,
        origin: sssStatus === 'exempt' ? 'manual' : 'automatic',
        reason: null,
        correlationId: null,
      };
    }

    return {
      state: 'approved_inactive_sync',
      canPractice: false,
      since: sssCheckedAt ?? doctor.updatedAt ?? doctor.updated_at ?? null,
      origin: 'manual',
      reason: null,
      correlationId: null,
    };
  }

  if (sssStatus === 'pending_review') {
    return {
      state: 'pending_review',
      canPractice: false,
      since: sssCheckedAt ?? doctor.updatedAt ?? doctor.updated_at ?? null,
      origin: 'automatic',
      reason: null,
      correlationId: null,
    };
  }

  return {
    state: 'pending_verification',
    canPractice: false,
    since: sssCheckedAt ?? doctor.updatedAt ?? doctor.updated_at ?? null,
    origin: null,
    reason: null,
    correlationId: null,
  };
}

export function deriveDoctorVerificationSnapshot(
  doctor: DoctorVerificationInput | null | undefined,
  correlationId?: string | null,
): DoctorLinkSnapshotPayload {
  const raw = resolveRawState(doctor);
  const jurisdiction = buildDoctorJurisdictionSummary(doctor, 'es');
  const actorMap: Record<DoctorVerificationState, DoctorVerificationActor> = {
    verified: 'none',
    missing_doctor_record: 'doctor',
    missing_profile_record: 'admin',
    inactive_role_mismatch: 'admin',
    license_unconfigured: 'doctor',
    pending_verification: 'doctor',
    pending_review: 'admin',
    rejected: 'doctor',
    suspended: 'external',
    approved_inactive_sync: 'admin',
  };

  return {
    state: raw.state,
    isVerified: raw.state === 'verified',
    canPractice: raw.canPractice,
    actor: actorMap[raw.state],
    since: raw.since,
    origin: raw.origin,
    reason: raw.reason,
    correlationId: correlationId ?? raw.correlationId ?? null,
    careCountry: jurisdiction.careCountry,
    licenseType: jurisdiction.licenseType,
    formattedLicense: jurisdiction.formattedLicense,
    jurisdictionLabel: jurisdiction.jurisdictionLabel,
  };
}

export function deriveDoctorVerificationViewModel(
  doctor: DoctorVerificationInput | null | undefined,
  locale: Locale = 'es',
  correlationIdOverride?: string | null,
): DoctorVerificationViewModel {
  const isPt = locale === 'pt';
  const snapshot = deriveDoctorVerificationSnapshot(doctor, correlationIdOverride);
  const jurisdiction = buildDoctorJurisdictionSummary(doctor, locale);
  const isBrJurisdiction = jurisdiction.careCountry === 'BR';
  const correlationId = snapshot.correlationId ?? null;

  const actorLabels: Record<DoctorVerificationActor, string> = isPt
    ? {
        doctor: 'Ação necessária: você (médico)',
        admin: 'Ação em andamento: equipe AutaMedica',
        external: 'Ação necessária: conselho/registro oficial',
        none: 'Conta habilitada',
      }
    : {
        doctor: 'Acción requerida: vos (médico)',
        admin: 'Acción en curso: equipo de AutaMedica',
        external: 'Acción requerida: registro oficial',
        none: 'Cuenta habilitada',
      };

  const allowedMeanwhileDefault = isPt
    ? 'Enquanto isso, você pode editar seus dados profissionais, configurar sua agenda, enviar assinatura/carimbo e consultar a Central de Ajuda.'
    : 'Mientras tanto podés completar tu perfil profesional, configurar tu disponibilidad, cargar firma y sello y consultar la Ayuda.';

  const blockedDefault = isPt
    ? 'Pacientes clínicos, emissão oficial de receitas/atestados e plantão de farmácia permanecem bloqueados até a validação.'
    : 'El panel de pacientes, la emisión oficial de recetas/certificados y la guardia de farmacia permanecen bloqueados hasta completar la verificación.';

  switch (snapshot.state) {
    case 'verified':
      return {
        state: 'verified',
        isVerified: true,
        canPractice: true,
        tone: 'verified',
        actor: 'none',
        actorLabel: actorLabels.none,
        badgeLabel: isPt ? 'Registro verificado' : 'Matrícula verificada',
        title: isPt ? 'Vínculo profissional ativo e verificado' : 'Vínculo profesional activo y verificado',
        whatIsMissing: isPt
          ? 'Nenhuma pendência de verificação profissional.'
          : 'No tenés pendientes de verificación profesional.',
        nextStep: isPt
          ? 'Você já pode atender pacientes, gerenciar agenda e emitir documentos na sua jurisdição.'
          : 'Ya podés atender pacientes, gestionar tu agenda y emitir documentos dentro de tu jurisdicción.',
        allowedMeanwhile: '',
        blockedCapabilities: '',
        ctaLabel: isPt ? 'Ver perfil profissional' : 'Ver perfil profesional',
        ctaHref: '/doctors/perfil',
        since: snapshot.since,
        reason: null,
        correlationId,
        jurisdiction,
      };

    case 'missing_doctor_record':
      return {
        state: 'missing_doctor_record',
        isVerified: false,
        canPractice: false,
        tone: 'warning',
        actor: 'doctor',
        actorLabel: actorLabels.doctor,
        badgeLabel: isPt ? 'Vínculo médico incompleto' : 'Vínculo médico incompleto',
        title: isPt
          ? 'Sua conta ainda não tem ficha profissional vinculada'
          : 'Tu cuenta todavía no tiene ficha médica vinculada',
        whatIsMissing: isPt
          ? 'Falta salvar seus dados de país de atuação, jurisdição, especialidade e número de registro profissional para criar seu vínculo médico.'
          : 'Falta guardar tu país de ejercicio, jurisdicción, especialidad y número de matrícula para completar el vínculo profesional.',
        nextStep: isPt
          ? 'Acesse seu perfil profissional e salve os dados da sua matrícula para vincular sua conta imediatamente.'
          : 'Ingresá a tu perfil profesional y guardá los datos de tu matrícula para vincular tu cuenta.',
        allowedMeanwhile: isPt
          ? 'Você já pode preencher seu perfil, ajustar preferências de idioma e revisar as perguntas frequentes.'
          : 'Mientras tanto podés completar tu perfil, ajustar tu idioma de interfaz y revisar la Ayuda.',
        blockedCapabilities: blockedDefault,
        ctaLabel: isPt ? 'Completar vínculo profissional' : 'Completar perfil médico',
        ctaHref: '/doctors/perfil',
        since: snapshot.since,
        reason: snapshot.reason,
        correlationId,
        jurisdiction,
      };

    case 'missing_profile_record':
    case 'inactive_role_mismatch':
      return {
        state: snapshot.state,
        isVerified: false,
        canPractice: false,
        tone: 'error',
        actor: 'admin',
        actorLabel: actorLabels.admin,
        badgeLabel: isPt ? 'Revisão de conta necessária' : 'Revisión de cuenta requerida',
        title: isPt
          ? 'Encontramos uma inconsistência no vínculo da sua conta médica'
          : 'Detectamos una inconsistencia en el vínculo de tu cuenta médica',
        whatIsMissing: isPt
          ? 'Seu registro de usuário e sua ficha profissional estão dessincronizados ou inativos.'
          : 'Tu registro de usuario y tu ficha profesional están desincronizados o inactivos.',
        nextStep: isPt
          ? 'Compartilhe o código de referência abaixo com o suporte da AutaMedica para reconciliar o vínculo.'
          : 'Compartí el código de referencia con soporte de AutaMedica para reconciliar tu vínculo profesional.',
        allowedMeanwhile: isPt
          ? 'Você pode consultar a Central de Ajuda ou revisar os dados visíveis do seu perfil.'
          : 'Mientras tanto podés consultar la Ayuda o revisar los datos visibles de tu perfil.',
        blockedCapabilities: blockedDefault,
        ctaLabel: isPt ? 'Ir para perfil e suporte' : 'Ir a perfil y soporte',
        ctaHref: '/doctors/perfil',
        since: snapshot.since,
        reason: snapshot.reason,
        correlationId,
        jurisdiction,
      };

    case 'license_unconfigured':
      return {
        state: 'license_unconfigured',
        isVerified: false,
        canPractice: false,
        tone: 'warning',
        actor: 'doctor',
        actorLabel: actorLabels.doctor,
        badgeLabel: isPt ? 'Matrícula não informada' : 'Matrícula sin completar',
        title: isPt
          ? 'Informe seu país de atuação e número de registro profissional'
          : 'Cargá tu país de ejercicio y número de matrícula',
        whatIsMissing: isPt
          ? 'Falta informar o país de atuação (Brasil ou Argentina), estado/província, tipo e número real da sua matrícula (CRM, MN ou MP).'
          : 'Falta informar el país de ejercicio (Argentina o Brasil), provincia/estado, tipo (MN/MP/CRM) y número real de matrícula.',
        nextStep: isPt
          ? 'Salve sua matrícula real no perfil profissional para iniciar a verificação.'
          : 'Guardá tu matrícula real en el perfil profesional para iniciar la verificación.',
        allowedMeanwhile: allowedMeanwhileDefault,
        blockedCapabilities: blockedDefault,
        ctaLabel: isPt ? 'Informar matrícula no perfil' : 'Cargar matrícula en el perfil',
        ctaHref: '/doctors/perfil#license-verification',
        since: snapshot.since,
        reason: snapshot.reason,
        correlationId,
        jurisdiction,
      };

    case 'pending_verification':
      return {
        state: 'pending_verification',
        isVerified: false,
        canPractice: false,
        tone: 'info',
        actor: isBrJurisdiction ? 'admin' : 'doctor',
        actorLabel: isBrJurisdiction ? actorLabels.admin : actorLabels.doctor,
        badgeLabel: isPt ? 'Verificação pendente' : 'Verificación pendiente',
        title: isBrJurisdiction
          ? isPt
            ? 'Seu CRM aguarda conferência documental'
            : 'Tu CRM aguarda verificación documental'
          : isPt
            ? 'Valide sua matrícula no registro nacional (SISA / REFEPS)'
            : 'Validá tu matrícula en el registro oficial (SISA / REFEPS)',
        whatIsMissing: isBrJurisdiction
          ? isPt
            ? 'Seu CRM foi salvo e precisa de conferência documental pelo time de credenciamento da AutaMedica.'
            : 'Tu CRM fue guardado y necesita verificación documental por parte del equipo de AutaMedica.'
          : isPt
            ? 'Falta executar a validação da sua matrícula com seu DNI profissional no perfil.'
            : 'Falta ejecutar la validación de tu matrícula ingresando tu DNI profesional en el perfil.',
        nextStep: isBrJurisdiction
          ? isPt
            ? 'Confira se UF, número do CRM e CPF estão corretos no seu perfil enquanto o time conclui a revisão.'
            : 'Verificá que la UF, el número de CRM y tu CPF estén completos en tu perfil mientras el equipo revisa tu credencial.'
          : isPt
            ? 'Abra seu perfil, confirme o número da matrícula salva e clique em "Validar".'
            : 'Abrí tu perfil profesional, confirmá la matrícula guardada y presioná "Validar".',
        allowedMeanwhile: allowedMeanwhileDefault,
        blockedCapabilities: blockedDefault,
        ctaLabel: isBrJurisdiction
          ? isPt
            ? 'Revisar credenciais no perfil'
            : 'Revisar credenciales en perfil'
          : isPt
            ? 'Validar matrícula agora'
            : 'Validar matrícula ahora',
        ctaHref: '/doctors/perfil#license-verification',
        since: snapshot.since,
        reason: snapshot.reason,
        correlationId,
        jurisdiction,
      };

    case 'pending_review':
      return {
        state: 'pending_review',
        isVerified: false,
        canPractice: false,
        tone: 'info',
        actor: 'admin',
        actorLabel: actorLabels.admin,
        badgeLabel: isPt ? 'Em revisão pela equipe' : 'En revisión por el equipo',
        title: isPt
          ? 'Sua habilitação profissional está em revisão manual'
          : 'Tu habilitación profesional está en revisión manual',
        whatIsMissing: isBrJurisdiction
          ? isPt
            ? 'Aguardando conferência da documentação e validação oficial do CRM junto ao CFM.'
            : 'Aguardando verificación documental y confirmación oficial del CRM ante el CFM.'
          : isPt
            ? 'A validação automática não confirmou o registro e sua solicitação foi encaminhada para revisão da equipe AutaMedica.'
            : 'La validación automática no pudo confirmar la matrícula y tu solicitud quedó en fila de revisión del equipo de AutaMedica.',
        nextStep: isPt
          ? 'Não é necessário recadastrar seus dados. Caso tenha corrigido sua matrícula, você pode atualizar o perfil e tentar validar novamente.'
          : 'No necesitás volver a registrarte. Si detectás un error en tu matrícula o jurisdicción, podés corregirlo en tu perfil y reintentar.',
        allowedMeanwhile: allowedMeanwhileDefault,
        blockedCapabilities: blockedDefault,
        ctaLabel: isPt ? 'Ver status no perfil' : 'Ver estado en el perfil',
        ctaHref: '/doctors/perfil#license-verification',
        since: snapshot.since,
        reason: snapshot.reason,
        correlationId,
        jurisdiction,
      };

    case 'rejected':
      return {
        state: 'rejected',
        isVerified: false,
        canPractice: false,
        tone: 'error',
        actor: 'doctor',
        actorLabel: actorLabels.doctor,
        badgeLabel: isPt ? 'Correção necessária' : 'Corrección requerida',
        title: isPt
          ? 'Não foi possível aprovar sua matrícula com os dados atuais'
          : 'No pudimos aprobar tu matrícula con los datos actuales',
        whatIsMissing: snapshot.reason
          ? isPt
            ? `Motivo informado: ${snapshot.reason}`
            : `Motivo informado: ${snapshot.reason}`
          : isPt
            ? 'Os dados da matrícula ou documentação enviada apresentaram divergência com o registro oficial.'
            : 'Los datos de matrícula o la documentación enviada presentaron divergencias con el registro oficial.',
        nextStep: isPt
          ? 'Revise país, estado/província, tipo e número da matrícula no seu perfil, salve as correções e solicite nova verificação.'
          : 'Revisá país, provincia/estado, tipo y número de matrícula en tu perfil, guardá los cambios y volvé a validar.',
        allowedMeanwhile: allowedMeanwhileDefault,
        blockedCapabilities: blockedDefault,
        ctaLabel: isPt ? 'Corrigir e reenviar dados' : 'Corregir y reenviar datos',
        ctaHref: '/doctors/perfil#license-verification',
        since: snapshot.since,
        reason: snapshot.reason,
        correlationId,
        jurisdiction,
      };

    case 'suspended':
      return {
        state: 'suspended',
        isVerified: false,
        canPractice: false,
        tone: 'error',
        actor: 'external',
        actorLabel: actorLabels.external,
        badgeLabel: isPt ? 'Matrícula suspensa' : 'Matrícula suspendida',
        title: isPt
          ? 'Sua matrícula consta como suspensa ou irregular'
          : 'Tu matrícula figura suspendida o irregular',
        whatIsMissing: isPt
          ? 'A habilitação profissional precisa estar ativa no conselho/registro oficial antes de retomar atendimentos.'
          : 'La matrícula debe figurar habilitada en el registro oficial (REFEPS / CFM) para retomar atención clínica.',
        nextStep: isPt
          ? 'Regularize a situação junto ao órgão emissor e solicite nova conferência à equipe da AutaMedica.'
          : 'Regularizá la matrícula ante el organismo emisor y solicitá una nueva verificación desde tu perfil o soporte.',
        allowedMeanwhile: isPt
          ? 'Você pode consultar seu perfil profissional e histórico administrativo.'
          : 'Mientras tanto podés consultar tu perfil profesional y la Ayuda.',
        blockedCapabilities: blockedDefault,
        ctaLabel: isPt ? 'Ver detalhes no perfil' : 'Ver detalles en el perfil',
        ctaHref: '/doctors/perfil#license-verification',
        since: snapshot.since,
        reason: snapshot.reason,
        correlationId,
        jurisdiction,
      };

    case 'approved_inactive_sync':
      return {
        state: 'approved_inactive_sync',
        isVerified: false,
        canPractice: false,
        tone: 'warning',
        actor: 'admin',
        actorLabel: actorLabels.admin,
        badgeLabel: isPt ? 'Sincronização de ativação pendente' : 'Sincronización de activación pendiente',
        title: isPt
          ? 'Sua matrícula foi validada, mas falta sincronizar a ativação do perfil'
          : 'Tu matrícula figura validada, pero falta sincronizar la activación clínica',
        whatIsMissing: isPt
          ? 'A validação da matrícula já consta como aprovada, porém o registro ativo da ficha ou da licença ainda não foi sincronizado em todos os módulos.'
          : 'La validación de tu matrícula ya fue aprobada, pero el estado activo de tu ficha o licencia no terminó de sincronizarse.',
        nextStep: isPt
          ? 'Atualize a página ou informe o código de referência ao suporte para concluir a sincronização sem perder sua aprovação.'
          : 'Actualizá la página o enviá el código de referencia a soporte para completar la sincronización sin perder tu aprobación.',
        allowedMeanwhile: allowedMeanwhileDefault,
        blockedCapabilities: blockedDefault,
        ctaLabel: isPt ? 'Verificar perfil profissional' : 'Revisar perfil profesional',
        ctaHref: '/doctors/perfil#license-verification',
        since: snapshot.since,
        reason: snapshot.reason,
        correlationId,
        jurisdiction,
      };
  }
}

function extractDetailsField(
  details: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = details?.[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

const KNOWN_VERIFICATION_STATES = new Set<DoctorVerificationState>([
  'verified',
  'missing_doctor_record',
  'missing_profile_record',
  'inactive_role_mismatch',
  'license_unconfigured',
  'pending_verification',
  'pending_review',
  'rejected',
  'suspended',
  'approved_inactive_sync',
]);

/**
 * Translates backend error responses (including raw codes such as
 * `doctor_verification_pending`, `doctor_not_found`, `doctor_profile_not_found`,
 * `doctor_profile_required`, `doctor_credentials_required`) into actionable
 * PT/ES copy with actor, next step, recovery link and optional correlation ID.
 * Never leaks raw snake_case internal codes to clinicians.
 */
export function mapDoctorApiError(
  error: unknown,
  locale: Locale = 'es',
  fallbackMessage?: string,
): MappedDoctorApiError {
  const isPt = locale === 'pt';
  const details =
    error && typeof error === 'object' && 'details' in error
      ? ((error as { details?: Record<string, unknown> }).details ?? undefined)
      : undefined;

  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
          ? (error as { message: string }).message
          : '';
  const normalized = rawMessage.trim().toLowerCase();
  const correlationId = extractDetailsField(details, 'correlationId');
  const rawState = extractDetailsField(details, 'verificationState');
  const verificationState =
    rawState && KNOWN_VERIFICATION_STATES.has(rawState as DoctorVerificationState)
      ? (rawState as DoctorVerificationState)
      : undefined;
  const recoveryHref = extractDetailsField(details, 'recoveryHref');

  if (verificationState && verificationState !== 'verified') {
    const vm = deriveDoctorVerificationViewModel(
      {
        verification: {
          state: verificationState,
          isVerified: false,
          canPractice: false,
          actor:
            (extractDetailsField(details, 'actor') as DoctorVerificationActor | undefined) ?? 'doctor',
          since: null,
          origin: null,
          reason: extractDetailsField(details, 'rejectionReason') ?? null,
          correlationId: correlationId ?? null,
          careCountry:
            details?.careCountry === 'BR' || details?.careCountry === 'AR'
              ? details.careCountry
              : null,
          licenseType: extractDetailsField(details, 'licenseType') ?? null,
          formattedLicense: extractDetailsField(details, 'formattedLicense') ?? null,
          jurisdictionLabel: extractDetailsField(details, 'jurisdictionLabel') ?? null,
        },
      },
      locale,
      correlationId,
    );
    return {
      code: normalized || verificationState,
      title: vm.title,
      message: vm.whatIsMissing,
      actorLabel: vm.actorLabel,
      nextStep: vm.nextStep,
      allowedMeanwhile: vm.allowedMeanwhile,
      ctaLabel: vm.ctaLabel,
      ctaHref: recoveryHref ?? vm.ctaHref,
      ...(correlationId ? { correlationId } : {}),
      verificationState,
      isLinkOrVerificationBlock: true,
    };
  }

  if (
    normalized.includes('doctor_verification_pending') ||
    normalized.includes('doctor_pending_clinical_approval') ||
    normalized.includes('doctor_verification_required') ||
    normalized.includes('doctor_credentials_required') ||
    normalized.includes('doctor_not_clinically_approved') ||
    normalized.includes('certificate_doctor_not_validated')
  ) {
    const vm = deriveDoctorVerificationViewModel(
      {
        verification: {
          state: 'pending_review',
          isVerified: false,
          canPractice: false,
          actor: 'admin',
          since: null,
          origin: null,
          reason: null,
          correlationId: correlationId ?? null,
          careCountry: null,
          licenseType: null,
          formattedLicense: null,
          jurisdictionLabel: null,
        },
      },
      locale,
      correlationId,
    );
    return {
      code: normalized || 'doctor_verification_pending',
      title: vm.title,
      message: vm.whatIsMissing,
      actorLabel: vm.actorLabel,
      nextStep: vm.nextStep,
      allowedMeanwhile: vm.allowedMeanwhile,
      ctaLabel: vm.ctaLabel,
      ctaHref: recoveryHref ?? '/doctors/perfil#license-verification',
      ...(correlationId ? { correlationId } : {}),
      verificationState: 'pending_review',
      isLinkOrVerificationBlock: true,
    };
  }

  if (
    normalized.includes('doctor_not_found') ||
    normalized.includes('doctor_profile_not_found') ||
    normalized.includes('doctor_profile_required') ||
    normalized.includes('active_doctor_profile_required') ||
    normalized.includes('care_country_credential_required') ||
    normalized.includes('doctor profile not found')
  ) {
    const vm = deriveDoctorVerificationViewModel(null, locale, correlationId);
    return {
      code: normalized || 'doctor_profile_required',
      title: vm.title,
      message: vm.whatIsMissing,
      actorLabel: vm.actorLabel,
      nextStep: vm.nextStep,
      allowedMeanwhile: vm.allowedMeanwhile,
      ctaLabel: vm.ctaLabel,
      ctaHref: recoveryHref ?? '/doctors/perfil',
      ...(correlationId ? { correlationId } : {}),
      verificationState: 'missing_doctor_record',
      isLinkOrVerificationBlock: true,
    };
  }

  const looksLikeRawCode = /^[a-z0-9_]+$/.test(normalized);
  const safeMessage =
    rawMessage && !looksLikeRawCode
      ? rawMessage
      : fallbackMessage ??
        (isPt
          ? 'Não foi possível concluir esta operação agora. Tente novamente em instantes.'
          : 'No pudimos completar esta operación en este momento. Intentá nuevamente en unos instantes.');

  return {
    code: looksLikeRawCode ? normalized : 'request_failed',
    title: isPt ? 'Não foi possível carregar esta seção' : 'No pudimos cargar esta sección',
    message: safeMessage,
    ...(correlationId ? { correlationId } : {}),
    isLinkOrVerificationBlock: false,
  };
}
