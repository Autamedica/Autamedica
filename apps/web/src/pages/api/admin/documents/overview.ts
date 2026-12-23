import type { APIRoute } from 'astro';
import { extractAdminAuditContext } from '@/lib/admin/audit-context';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { internalError, jsonOk } from '@/lib/api-helpers';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  buildDocumentOperationalAlerts,
  evaluateArchiveVisibility,
  evaluateCertificateVisibility,
  evaluateMedicalOrderVisibility,
  evaluateMemedDocumentVisibility,
  evaluatePrescriptionVisibility,
  filterAndSummarizeClinicalDocuments,
  formatPatientReference,
  type ArchiveSourceRow,
  type CertificateSourceRow,
  type ClinicalDocumentRecord,
  type IntegrationObservabilityCard,
  type MedicalOrderSourceRow,
  type PrescriptionSourceRow,
} from '@/lib/documents/clinical-document-visibility';
import {
  isMemedAtestadoRow,
  type MemedAtestadoRow,
} from '@/lib/doctors/services/certificate-memed-handoff';
import {
  classifyAccountQa,
  isUndefinedColumnError,
} from '@/lib/admin/country-qa-governance';

export const prerender = false;

interface DoctorLookup {
  id: string;
  user_id: string | null;
  care_country: string | null;
  license_type: string | null;
  license_number: string;
  uf_brazil: string | null;
  refeps_id: string | null;
}

interface PatientLookup {
  id: string;
  user_id: string | null;
  care_country: string | null;
}

interface ProfileLookup {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  role: string | null;
  is_qa?: boolean | null;
  qa_marked_at?: string | null;
}

interface ScopeRow {
  scope_key: string;
  clinical_status: string;
  updated_at: string;
}

interface AuditLogRow {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

interface FarmalinkAttemptRow {
  prescription_id: string;
  attempt_id: string;
  state: string;
  vendor_id: string | null;
  response_code: string | null;
  created_at: string;
  updated_at: string;
}

function buildDoctorLabel(doctor: DoctorLookup | undefined, profile: ProfileLookup | undefined): string | null {
  if (!doctor) return null;
  const fullName = [profile?.first_name, profile?.last_name]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .trim();
  const prefix = doctor.license_type === 'CRM' && doctor.uf_brazil
    ? `CRM-${doctor.uf_brazil}`
    : doctor.license_type || 'Mat.';
  const license = doctor.license_number ? `${prefix} ${doctor.license_number}` : prefix;
  return fullName ? `${fullName} · ${license}` : license;
}

function isErrorEvent(row: AuditLogRow): boolean {
  const action = row.action.toLowerCase();
  const errorCode = row.metadata?.error_code ?? row.metadata?.error;
  return action.includes('fail') || action.includes('error') || Boolean(errorCode);
}

function resolveProviderTag(row: AuditLogRow): 'memed' | 'farmalink' | null {
  const explicit = typeof row.metadata?.provider === 'string' ? row.metadata.provider.toLowerCase() : '';
  const action = row.action.toLowerCase();
  if (explicit === 'memed' || action.includes('memed')) return 'memed';
  if (explicit === 'farmalink' || action.includes('farmalink')) return 'farmalink';
  return null;
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const actorRole = typeof auth.user.app_metadata?.role === 'string'
    ? auth.user.app_metadata.role
    : 'admin';

  try {
    const db = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient;
    const env = (locals.runtime?.env ?? {}) as Record<string, string | undefined>;

    const [
      certificatesRes,
      prescriptionsRes,
      memedRes,
      ordersRes,
      archivesRes,
      archiveLinksRes,
      farmalinkAttemptsRes,
      doctorsRes,
      patientsRes,
      profilesRes,
      scopesRes,
      auditLogsRes,
    ] = await Promise.all([
      db
        .from('medical_certificates')
        .select('id,doctor_id,patient_id,cuir,status,certificate_type,country_code,start_date,end_date,days_of_rest,rest_hours,signed_pdf_url,signature_verified_at,signature_hash,signature_method,revoked_at,created_at')
        .order('created_at', { ascending: false })
        .limit(300),
      db
        .from('prescriptions')
        .select('id,doctor_id,patient_id,cuir,status,country_code,vendor_name,vendor_id,signed_pdf_url,pdf_storage_path,pdf_sha256,signature_method,blocked_reason,qr_code_content,pdf_issued_at,created_at')
        .order('created_at', { ascending: false })
        .limit(300),
      db
        .from('memed_prescriptions')
        .select('id,doctor_id,patient_id,memed_id,status,provider_data,digital_link_data,pdf_signature_verified,created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      db
        .from('medical_orders')
        .select('id,doctor_id,patient_id,cuir,status,study_type,signed_pdf_url,pdf_storage_path,pdf_sha256,signature_method,signature_verified_at,qr_code_content,created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      db
        .from('medical_document_archives')
        .select('id,reference,doctor_id,status,document_date,registered_at,pdf_sha256,signature_type,issuer_snapshot')
        .order('registered_at', { ascending: false })
        .limit(200),
      db
        .from('medical_document_archive_patient_links')
        .select('archive_id,patient_id')
        .limit(500),
      db
        .from('farmalink_issue_attempts')
        .select('prescription_id,attempt_id,state,vendor_id,response_code,created_at,updated_at')
        .limit(200),
      db
        .from('doctors')
        .select('id,user_id,care_country,license_type,license_number,uf_brazil,refeps_id')
        .limit(500),
      db
        .from('patients')
        .select('id,user_id,care_country')
        .limit(1000),
      db
        .from('profiles')
        .select('user_id,first_name,last_name,email,role,is_qa,qa_marked_at')
        .limit(1000)
        .then(async (res) => {
          if (res.error && isUndefinedColumnError(res.error)) {
            return await db
              .from('profiles')
              .select('user_id,first_name,last_name,email,role')
              .limit(1000);
          }
          return res;
        }),
      db
        .from('platform_operational_domains')
        .select('scope_key,clinical_status,updated_at'),
      db
        .from('audit_logs')
        .select('id,action,resource_type,resource_id,metadata,created_at')
        .or('action.ilike.%memed%,action.ilike.%farmalink%,action.ilike.%prescription%,action.ilike.%certificate%,action.ilike.%medical_order%,action.ilike.%admin_document%,resource_type.ilike.%prescription%,resource_type.ilike.%certificate%,resource_type.ilike.%medical_order%')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const coreErrors = [
      certificatesRes.error,
      prescriptionsRes.error,
      doctorsRes.error,
      patientsRes.error,
      profilesRes.error,
    ].filter(Boolean);

    if (coreErrors.length > 0) {
      const details = coreErrors
        .map((err) => (err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err)))
        .join('; ');
      logger.error('[api/admin/documents/overview] core query failed', { details });
      return internalError('admin_documents_overview_unavailable', details);
    }

    const doctors = (doctorsRes.data ?? []) as DoctorLookup[];
    const patients = (patientsRes.data ?? []) as PatientLookup[];
    const profiles = (profilesRes.data ?? []) as ProfileLookup[];

    const doctorMap = new Map(doctors.map((d) => [d.id, d]));
    const patientMap = new Map(patients.map((p) => [p.id, p]));
    const profileMap = new Map(profiles.map((p) => [p.user_id, p]));

    const archiveLinks = archiveLinksRes.error
      ? []
      : ((archiveLinksRes.data ?? []) as Array<{ archive_id: string; patient_id: string }>);
    const linkedArchiveMap = new Map<string, string>();
    for (const link of archiveLinks) {
      if (link.archive_id && link.patient_id) {
        linkedArchiveMap.set(link.archive_id, link.patient_id);
      }
    }

    const farmalinkAttempts = farmalinkAttemptsRes.error
      ? []
      : ((farmalinkAttemptsRes.data ?? []) as FarmalinkAttemptRow[]);
    const farmalinkAttemptByPrescription = new Map<string, FarmalinkAttemptRow>();
    for (const attempt of farmalinkAttempts) {
      farmalinkAttemptByPrescription.set(attempt.prescription_id, attempt);
    }

    const resolveActorContext = (
      doctorId: string | null,
      patientId: string | null,
      extra?: { cuir?: string | null; vendorId?: string | null; farmalinkAttemptState?: string | null },
    ) => {
      const doctor = doctorId ? doctorMap.get(doctorId) : undefined;
      const doctorProfile = doctor?.user_id ? profileMap.get(doctor.user_id) : undefined;
      const patient = patientId ? patientMap.get(patientId) : undefined;
      const patientProfile = patient?.user_id ? profileMap.get(patient.user_id) : undefined;

      const doctorQa = classifyAccountQa({
        isQaFlag: doctorProfile?.is_qa,
        qaMarkedAt: doctorProfile?.qa_marked_at,
        email: doctorProfile?.email,
        refepsId: doctor?.refeps_id,
        licenseNumber: doctor?.license_number,
        cuir: extra?.cuir,
        vendorId: extra?.vendorId,
      });
      const patientQa = classifyAccountQa({
        isQaFlag: patientProfile?.is_qa,
        qaMarkedAt: patientProfile?.qa_marked_at,
        email: patientProfile?.email,
      });
      const isQa = doctorQa.isQa || patientQa.isQa;
      const qaSignal = doctorQa.signal ?? patientQa.signal;

      return {
        isQa,
        qaSignal,
        doctorLabel: buildDoctorLabel(doctor, doctorProfile),
        patientRef: formatPatientReference(patientId),
        farmalinkAttemptState: extra?.farmalinkAttemptState ?? null,
      };
    };

    const certificates = (certificatesRes.data ?? []) as CertificateSourceRow[];
    const prescriptions = (prescriptionsRes.data ?? []) as PrescriptionSourceRow[];
    const memedRows = memedRes.error ? [] : ((memedRes.data ?? []) as MemedAtestadoRow[]);
    const medicalOrders = ordersRes.error ? [] : ((ordersRes.data ?? []) as MedicalOrderSourceRow[]);
    const archives = archivesRes.error ? [] : ((archivesRes.data ?? []) as ArchiveSourceRow[]);

    const coreMemedVendorIds = new Set(
      prescriptions
        .filter((rx) => rx.vendor_name?.trim().toLowerCase() === 'memed' && rx.vendor_id?.trim())
        .map((rx) => rx.vendor_id?.trim() ?? ''),
    );

    const normalizedDocuments: ClinicalDocumentRecord[] = [
      ...certificates.map((cert) =>
        evaluateCertificateVisibility(
          cert,
          resolveActorContext(cert.doctor_id, cert.patient_id, { cuir: cert.cuir }),
        ),
      ),
      ...prescriptions.map((rx) => {
        const attempt = farmalinkAttemptByPrescription.get(rx.id);
        return evaluatePrescriptionVisibility(
          rx,
          resolveActorContext(rx.doctor_id, rx.patient_id, {
            cuir: rx.cuir,
            vendorId: rx.vendor_id,
            farmalinkAttemptState: attempt?.state ?? null,
          }),
        );
      }),
      ...memedRows
        .filter((row) => isMemedAtestadoRow(row) || !coreMemedVendorIds.has(row.memed_id))
        .map((row) =>
          evaluateMemedDocumentVisibility(
            row,
            resolveActorContext(row.doctor_id, row.patient_id, { vendorId: row.memed_id }),
          ),
        ),
      ...medicalOrders.map((order) => {
        const patient = order.patient_id ? patientMap.get(order.patient_id) : undefined;
        const doctor = order.doctor_id ? doctorMap.get(order.doctor_id) : undefined;
        const inferredCountry = patient?.care_country ?? doctor?.care_country ?? null;
        return evaluateMedicalOrderVisibility(
          { ...order, country_code: inferredCountry },
          resolveActorContext(order.doctor_id, order.patient_id, { cuir: order.cuir }),
        );
      }),
      ...archives.map((archive) => {
        const linkedPatientId = linkedArchiveMap.get(archive.id) ?? null;
        return evaluateArchiveVisibility(
          archive,
          Boolean(linkedPatientId),
          resolveActorContext(archive.doctor_id, linkedPatientId, { cuir: archive.reference }),
        );
      }),
    ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const scopes = scopesRes.error ? [] : ((scopesRes.data ?? []) as ScopeRow[]);
    const brScope = scopes.find((s) => s.scope_key === 'BR');
    const arScope = scopes.find((s) => s.scope_key === 'AR');

    const auditRows = auditLogsRes.error ? [] : ((auditLogsRes.data ?? []) as AuditLogRow[]);
    const recentEvents = auditRows.map((entry) => ({
      id: entry.id,
      action: entry.action,
      resource_type: entry.resource_type,
      resource_id: entry.resource_id,
      created_at: entry.created_at,
      provider: resolveProviderTag(entry),
      error_code:
        typeof entry.metadata?.error_code === 'string'
          ? entry.metadata.error_code
          : typeof entry.metadata?.error === 'string'
            ? entry.metadata.error
            : null,
      country_code:
        typeof entry.metadata?.country_code === 'string' ? entry.metadata.country_code : null,
    }));

    const latestEventFor = (provider: 'memed' | 'farmalink', wantError: boolean): AuditLogRow | undefined =>
      auditRows.find((row) => resolveProviderTag(row) === provider && isErrorEvent(row) === wantError);

    const memedSuccess = latestEventFor('memed', false);
    const memedFailure = latestEventFor('memed', true);
    const farmalinkSuccess = latestEventFor('farmalink', false);
    const farmalinkError = latestEventFor('farmalink', true);

    const memedApiUrl = env.MEMED_API_URL?.trim() ?? '';
    const memedCredsConfigured = Boolean(
      env.MEMED_API_KEY?.trim() && env.MEMED_SECRET_KEY?.trim() && memedApiUrl,
    );
    const memedRxEnabled = env.MEMED_RX_ENABLED === 'true';
    const memedClinicalStatus = brScope?.clinical_status ?? null;
    const memedEnvironment: IntegrationObservabilityCard['environment'] = !memedCredsConfigured
      ? 'not_configured'
      : memedApiUrl === 'https://api.memed.com.br/v1'
        ? 'production'
        : 'homologation';
    const memedHealth: IntegrationObservabilityCard['health'] = !memedCredsConfigured
      ? 'not_configured'
      : !memedRxEnabled || memedClinicalStatus === 'disabled'
        ? 'disabled'
        : 'healthy';

    const farmalinkBaseUrl = env.FARMALINK_BASE_URL?.trim() ?? '';
    const farmalinkCredsConfigured = [
      env.FARMALINK_OAUTH_USERNAME,
      env.FARMALINK_OAUTH_PASSWORD,
      env.FARMALINK_BASIC_USER,
      env.FARMALINK_BASIC_PASSWORD,
    ].every((value) => typeof value === 'string' && value.trim().length > 0);
    const farmalinkEnabled = env.FARMALINK_ENABLED === 'true';
    const farmalinkEnvironment: IntegrationObservabilityCard['environment'] =
      !farmalinkCredsConfigured || !farmalinkBaseUrl
        ? 'not_configured'
        : /(homolog|sandbox|qa|test|tst|dev)/i.test(farmalinkBaseUrl)
          ? 'homologation'
          : 'production';
    const farmalinkEffectiveActive =
      farmalinkEnabled && farmalinkCredsConfigured && Boolean(farmalinkBaseUrl);
    const farmalinkHealth: IntegrationObservabilityCard['health'] = !farmalinkCredsConfigured
      ? 'not_configured'
      : !farmalinkEnabled
        ? 'disabled'
        : farmalinkEffectiveActive
          ? 'healthy'
          : 'degraded';
    const farmalinkPendingQueueCount = farmalinkAttempts.filter((attempt) =>
      ['reserved', 'unknown', 'rejected'].includes(attempt.state),
    ).length;

    const integrations: IntegrationObservabilityCard[] = [
      {
        provider: 'memed',
        country: 'BR',
        environment: memedEnvironment,
        health: memedHealth,
        credentialsConfigured: memedCredsConfigured,
        featureEnabled: memedRxEnabled,
        effectiveActive: memedCredsConfigured && memedRxEnabled && memedClinicalStatus !== 'disabled',
        inCriticalDeliveryPath: true,
        arIssuancePromised: false,
        pendingQueueCount: normalizedDocuments.filter(
          (doc) =>
            doc.provider === 'memed' &&
            (doc.exclusionReason === 'provider_pending_signature' ||
              doc.exclusionReason === 'provider_pending_delivery'),
        ).length,
        lastSuccessAt: memedSuccess?.created_at ?? null,
        lastErrorAt: memedFailure?.created_at ?? null,
        lastErrorCode:
          typeof memedFailure?.metadata?.error_code === 'string'
            ? memedFailure.metadata.error_code
            : null,
        clinicalStatus: memedClinicalStatus,
        ownerRole: 'platform_admin',
      },
      {
        provider: 'farmalink',
        country: 'AR',
        environment: farmalinkEnvironment,
        health: farmalinkHealth,
        credentialsConfigured: farmalinkCredsConfigured,
        featureEnabled: farmalinkEnabled,
        effectiveActive: farmalinkEffectiveActive,
        // Certificates and medical orders operate via attributable electronic signature
        // outside Farmalink's critical path; AR RCTA/Farmalink issuance is never promised without credentials.
        inCriticalDeliveryPath: false,
        arIssuancePromised: false,
        pendingQueueCount: farmalinkPendingQueueCount,
        lastSuccessAt: farmalinkSuccess?.created_at ?? null,
        lastErrorAt: farmalinkError?.created_at ?? null,
        lastErrorCode:
          typeof farmalinkError?.metadata?.error_code === 'string'
            ? farmalinkError.metadata.error_code
            : null,
        clinicalStatus: arScope?.clinical_status ?? null,
        ownerRole: 'platform_admin',
      },
    ];

    const defaultAllMetrics = filterAndSummarizeClinicalDocuments(normalizedDocuments, {
      kind: 'all',
      country: 'all',
      state: 'all',
      days: 'all',
      qaScope: 'real_only',
    }).metrics;

    const certificatesMetrics = filterAndSummarizeClinicalDocuments(normalizedDocuments, {
      kind: 'certificate',
      country: 'all',
      state: 'all',
      days: 'all',
      qaScope: 'real_only',
    }).metrics;

    const alerts = buildDocumentOperationalAlerts({
      documents: normalizedDocuments,
      integrations,
    });

    try {
      const auditContext = extractAdminAuditContext(request, locals, actorRole);
      await db.from('audit_logs').insert({
        user_id: auth.user.id,
        action: 'admin_documents_overview_viewed',
        resource_type: 'clinical_documents',
        metadata: {
          ...auditContext,
          actor_role: actorRole,
          total_documents: normalizedDocuments.length,
          real_visible: defaultAllMetrics.patientVisible,
          real_total: defaultAllMetrics.total,
        },
      });
    } catch {
      // Non-fatal: do not block read observability if audit sink is mocked or unavailable
    }

    const response = jsonOk({
      generated_at: new Date().toISOString(),
      documents: normalizedDocuments,
      metrics: defaultAllMetrics,
      certificates_metrics: certificatesMetrics,
      integrations,
      alerts,
      recent_events: recentEvents,
    });
    response.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return response;
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error('[api/admin/documents/overview] unexpected error', { details });
    return internalError('admin_documents_overview_unavailable', details);
  }
};
