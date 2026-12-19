import { canIssueDocument, documentDenialMessage } from '@/lib/doctors/api/clinical-approval';
import type { APIRoute } from "astro";
import type { SupabaseClient } from "@supabase/supabase-js";
import { badRequest, forbidden, internalError, jsonOk } from "@/lib/api-helpers";
import { DOCTOR_ROLES, isAuthed, withAuthRole } from "@/lib/api-auth";
import { createAstroAdminClient } from "@/lib/supabase";
import { doctorHasPatientAccess } from "@/lib/doctors/lib/resolve-room";
import {
  filterDoctorLinkedPatientIds,
  hasActiveDoctorPatientLink,
} from "@/lib/doctors/services/certificate-access.service";
import { logger } from "@autamedica/shared";
import { z } from "zod";
import { resolveBrazilianCidDisclosure } from "@/lib/doctors/services/brazilian-certificate-cid";
import {
  isMemedAtestadoRow,
  mergeCertificateHistoryWithMemedAtestados,
  projectMemedAtestadosToCertificateHistory,
  type MemedAtestadoRow,
} from "@/lib/doctors/services/certificate-memed-handoff";
import { isMemedEnabled, isMemedPilotDoctor } from "@/lib/prescriptions/brazil/memed-pilot";

const MedicalCertificateCreateSchema = z.object({
  patient_id: z.string().uuid("ID de paciente inválido"),
  appointment_id: z.string().uuid().optional().nullable(),
  dispatch_request_id: z.string().uuid().optional().nullable(),
  certificate_type: z.enum([
    "reposo_laboral",
    "reposo_escolar",
    "aptitud_fisica",
    "constancia_atencion",
    "tratamiento",
    "otro",
  ]),
  days_of_rest: z.number().int().min(0).default(0),
  rest_hours: z.number().int().min(0).max(8760).default(0),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha de inicio inválido (AAAA-MM-DD)"),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha de fin inválido (AAAA-MM-DD)").optional().nullable(),
  diagnosis: z.string().optional().nullable(),
  hide_diagnosis: z.boolean().default(false),
  cid10_code: z.string().max(8).optional().nullable(),
  cid_requested_by_patient: z.boolean().default(false),
  observations: z.string().optional().nullable(),
  treatment: z.string().trim().max(2000).optional().nullable(),
  country_code: z.enum(["AR", "BR"]).default("AR"),
}).superRefine((value, context) => {
  if (value.days_of_rest > 0 && value.rest_hours > 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["rest_hours"],
      message: "Informe a dispensa em dias ou em horas, não nas duas unidades",
    });
  }
  if (value.rest_hours > 0 && value.end_date) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["end_date"],
      message: "A dispensa por horas não utiliza data de reintegração por dias",
    });
  }
  if ((value.days_of_rest > 0 || value.rest_hours > 0) && !value.diagnosis?.trim()) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["diagnosis"],
      message: "Informe o diagnóstico clínico para justificar o afastamento",
    });
  }
});

async function resolveAuthedDoctorContext(
  request: Request,
  locals: App.Locals,
) {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const admin = createAstroAdminClient(locals?.runtime?.env);
  const { data: doctor, error } = await admin
    .from("doctors")
    .select("id, active, user_id, license_type, uf_brazil, care_country")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (error) {
    const details = error.message || String(error);
    logger.error("[api/doctors/certificates] doctor lookup failed", {
      userId: auth.user.id,
      error,
    });
    return internalError("doctor_lookup_failed", details);
  }

  if (!doctor?.id || doctor.active !== true) {
    return forbidden("doctor_profile_required");
  }
  if (request.method === "POST" && !(await canIssueDocument(auth, "certificate", doctor.id))) {
    return forbidden(await documentDenialMessage(auth));
  }

  return {
    userId: auth.user.id,
    doctorId: doctor.id,
    licenseType: doctor.license_type as string | null,
    ufBrazil: doctor.uf_brazil as string | null,
    // Use the canonical country generated from the primary credential. A
    // provisional MN/CRM label without a verified jurisdiction is not enough.
    countryCode: doctor.care_country === "BR" ? "BR" as const
      : doctor.care_country === "AR" ? "AR" as const : null,
  };
}

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolveAuthedDoctorContext(request, locals);
  if (context instanceof Response) return context;

  const url = new URL(request.url);
  if (url.searchParams.get("context") === "country") {
    // These are operational availability indicators only, never provider
    // tokens or private integration configuration. Limit Memed to its
    // explicitly configured pilot until the clinical E2E is approved.
    const env = locals.runtime?.env;
    const externalProvider = context.countryCode === "AR" ? "farmalink"
      : context.countryCode === "BR" ? "memed" : null;
    const externalProviderEnabled = context.countryCode === "AR"
      ? env?.FARMALINK_ENABLED === "true"
      : context.countryCode === "BR"
        ? isMemedEnabled(env as unknown as Record<string, unknown> | undefined)
          && isMemedPilotDoctor(env as unknown as Record<string, unknown> | undefined, context.doctorId)
        : false;
    const response = jsonOk({ countryCode: context.countryCode, externalProvider, externalProviderEnabled });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  const patientId = url.searchParams.get("patientId");

  try {
    const admin = createAstroAdminClient(locals?.runtime?.env);

    if (patientId) {
      const hasAccess = await hasActiveDoctorPatientLink(admin as never, context.doctorId, patientId);
      if (!hasAccess) return forbidden("forbidden_patient_access");
    }

    // This migration-added provider link is not present in generated Supabase
    // types yet, so keep this route query on the existing untyped admin client.
    const query = (admin as unknown as SupabaseClient)
      .from("medical_certificates")
      .select('id,created_at,updated_at,doctor_id,patient_id,appointment_id,cuir,status,certificate_type,days_of_rest,rest_hours,start_date,end_date,diagnosis,hide_diagnosis,observations,qr_code_content,signed_pdf_url,country_code,cid10_code,cid_requested_by_patient,treatment,signature_method,signature_hash,signature_verified_at,revoked_at,expires_at,storage_bucket,memed_prescription_id,memed_issuance_status,memed_provider_reported_signed,memed_delivery_eligible');

    if (patientId) {
      query.eq("patient_id", patientId);
    } else {
      query.eq("doctor_id", context.doctorId);
    }

    const status = url.searchParams.get("status");
    if (status) {
      query.eq("status", status);
    }

    const certType = url.searchParams.get("certificateType");
    if (certType) {
      query.eq("certificate_type", certType);
    }

    const { data: certificates, error } = await query.order("created_at", { ascending: false });

    if (error) throw error;

    // For Brazil, surface Memed-issued atestados alongside internal drafts so the
    // doctor's Web atestados history never hides official Memed documents.
    let memedAtestadoRows: MemedAtestadoRow[] = [];
    const shouldIncludeMemedAtestados =
      context.countryCode === "BR" &&
      !certType &&
      (!status || ['recorded_pending_signature_and_delivery', 'provider_signed', 'patient_delivery_enabled', 'provider_reported_signed', 'provider_verified'].includes(status));

    if (shouldIncludeMemedAtestados) {
      const memedQuery = admin
        .from("memed_prescriptions")
        .select("id, doctor_id, patient_id, memed_id, status, provider_data, digital_link_data, pdf_signature_verified, created_at")
        .eq("doctor_id", context.doctorId)
        .neq("status", "deleted");

      if (patientId) {
        memedQuery.eq("patient_id", patientId);
      }

      const { data: memedRows, error: memedError } = await memedQuery
        .order("created_at", { ascending: false })
        .limit(50);

      if (memedError) {
        logger.warn("[api/doctors/certificates] memed_prescriptions atestado lookup skipped", {
          doctorId: context.doctorId,
          code: memedError.code,
          message: memedError.message,
        });
      } else {
        memedAtestadoRows = ((memedRows ?? []) as MemedAtestadoRow[]).filter(isMemedAtestadoRow);
        const memedIds = memedAtestadoRows.map((row) => row.memed_id);
        if (memedIds.length) {
          const { data: linkedDrafts, error: linkedDraftError } = await (admin as unknown as SupabaseClient)
            .from('medical_certificates')
            .select('id,doctor_id,patient_id,memed_prescription_id,cuir,certificate_type,days_of_rest,rest_hours,start_date,end_date,diagnosis,hide_diagnosis,observations,treatment,cid10_code,cid_requested_by_patient')
            .eq('doctor_id', context.doctorId)
            .in('memed_prescription_id', memedIds);
          if (linkedDraftError) throw linkedDraftError;
          const byMemedId = new Map((linkedDrafts ?? []).map((draft) => [draft.memed_prescription_id, draft]));
          memedAtestadoRows = memedAtestadoRows.map((row) => {
            const draft = byMemedId.get(row.memed_id);
            return draft ? { ...row, linked_certificate: draft } : row;
          });
        }
      }
    }

    const candidatePatientIds = Array.from(
      new Set(
        [
          ...(certificates ?? []).map((c) => c.patient_id),
          ...memedAtestadoRows.map((m) => m.patient_id),
        ].filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );
    const linkedPatientIds = patientId
      ? new Set([patientId])
      : await filterDoctorLinkedPatientIds(admin as never, context.doctorId, candidatePatientIds);

    const visibleCertificates = (certificates ?? []).filter((cert) => {
      if (cert.revoked_at) return false;
      if (!linkedPatientIds.has(cert.patient_id)) return false;
      if (patientId) {
        return cert.status === "signed" || cert.doctor_id === context.doctorId;
      }
      return true;
    });
    const visibleMemedAtestadoRows = memedAtestadoRows.filter((row) =>
      linkedPatientIds.has(row.patient_id),
    );

    // Enrich with patient names and DNI if available
    const patientIds = Array.from(
      new Set(
        [
          ...visibleCertificates.map((c) => c.patient_id),
          ...visibleMemedAtestadoRows.map((m) => m.patient_id),
        ].filter(Boolean),
      ),
    );
    const patientMap: Record<string, { fullName: string; dni: string }> = {};

    if (patientIds.length > 0) {
      type PrivateIdentityLookupRow = {
        patient_id: string;
        full_name: string | null;
        document_number: string | null;
      };
      const untypedAdmin = admin as unknown as SupabaseClient;
      const [{ data: patients }, privateIdentityResult] = await Promise.all([
        admin
          .from("patients")
          .select("id, user_id, dni, cpf, official_full_name")
          .in("id", patientIds),
        Promise.resolve()
          .then(() =>
            untypedAdmin
              .from("patient_private_identities")
              .select("patient_id, full_name, document_number")
              .eq("doctor_id", context.doctorId)
              .in("patient_id", patientIds),
          )
          .catch(() => ({ data: null as PrivateIdentityLookupRow[] | null })),
      ]);
      const privateIdentities = (privateIdentityResult?.data ?? []) as PrivateIdentityLookupRow[];

      const userIds = (patients ?? []).map((p) => p.user_id).filter(Boolean);
      const { data: profiles } = userIds.length > 0
        ? await admin
            .from("profiles")
            .select("user_id, first_name, last_name")
            .in("user_id", userIds)
        : { data: [] };

      const profileMap = new Map((profiles ?? []).map((pr) => [pr.user_id, pr]));
      const privateMap = new Map(
        (privateIdentities ?? []).map((pi) => [pi.patient_id, pi]),
      );

      for (const p of patients ?? []) {
        const prof = p.user_id ? profileMap.get(p.user_id) : null;
        const priv = privateMap.get(p.id);
        const profileName = prof ? `${prof.first_name ?? ""} ${prof.last_name ?? ""}`.trim() : "";
        const officialName = typeof p.official_full_name === "string" ? p.official_full_name.trim() : "";
        const privateName = typeof priv?.full_name === "string" ? priv.full_name.trim() : "";
        const fullName = profileName || officialName || privateName || "Paciente";
        const primaryDoc = context.countryCode === "BR" ? p.cpf : p.dni;
        const secondaryDoc = context.countryCode === "BR" ? p.dni : p.cpf;
        const documentNumber =
          (typeof primaryDoc === "string" && primaryDoc.trim()) ||
          (typeof secondaryDoc === "string" && secondaryDoc.trim()) ||
          (typeof priv?.document_number === "string" && priv.document_number.trim()) ||
          "";
        patientMap[p.id] = { fullName, dni: documentNumber };
      }
    }

    const linkedDraftIds = new Set(
      visibleMemedAtestadoRows.map((row) => row.linked_certificate?.id).filter(Boolean),
    );
    const enriched = visibleCertificates.filter((cert) => !linkedDraftIds.has(cert.id)).map((cert) => ({
      ...cert,
      source: "internal" as const,
      patientName: patientMap[cert.patient_id]?.fullName ?? "Paciente",
      patientDni: patientMap[cert.patient_id]?.dni ?? "",
    }));

    const projectedMemed = projectMemedAtestadosToCertificateHistory(
      visibleMemedAtestadoRows,
      patientMap,
    ).filter((item) => !status || item.status === status);

    return jsonOk(mergeCertificateHistoryWithMemedAtestados(enriched, projectedMemed));
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error("[api/doctors/certificates] GET error", error);
    return internalError("medical_certificates_get_failed", details);
  }
};

function extractPgErrorMetadata(error: unknown): {
  pgCode?: string;
  pgMessage: string;
  pgHint?: string;
} {
  if (error && typeof error === "object") {
    const rec = error as Record<string, unknown>;
    return {
      pgCode: typeof rec.code === "string" ? rec.code : undefined,
      pgMessage: typeof rec.message === "string" ? rec.message : String(error),
      pgHint: typeof rec.hint === "string" ? rec.hint : undefined,
    };
  }
  return { pgMessage: String(error) };
}

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolveAuthedDoctorContext(request, locals);
  if (context instanceof Response) return context;

  let hasDispatchRequestId = false;

  try {
    const body = await request.json();
    const result = MedicalCertificateCreateSchema.safeParse(body);
    if (!result.success) return badRequest(result.error.message);

    if (!context.countryCode || result.data.country_code !== context.countryCode) {
      return forbidden("certificate_doctor_country_mismatch");
    }
    let cid10Code: string | null;
    try {
      cid10Code = resolveBrazilianCidDisclosure({
        countryCode: result.data.country_code,
        code: result.data.cid10_code,
        patientRequested: result.data.cid_requested_by_patient,
        doctorLicenseType: context.licenseType,
        doctorUfBrazil: context.ufBrazil,
      });
    } catch (error) {
      return badRequest(error instanceof Error ? error.message : "cid10_invalid");
    }
    const admin = createAstroAdminClient(locals?.runtime?.env);
    const db = admin as unknown as SupabaseClient;
    const dispatchRequestId = result.data.dispatch_request_id ?? null;
    hasDispatchRequestId = Boolean(dispatchRequestId);

    // A dispatch encounter grants access only to its assigned doctor and linked patient.
    // Other certificates continue to require the patient's established care relationship.
    if (dispatchRequestId) {
      const { data: dispatch, error: dispatchError } = await db
        .from("pharmacy_dispatch_requests")
        .select("id, patient_id, assigned_doctor_id, care_country, status")
        .eq("id", dispatchRequestId)
        .eq("patient_id", result.data.patient_id)
        .eq("assigned_doctor_id", context.doctorId)
        .eq("care_country", context.countryCode)
        .in("status", ["matched", "in_call", "transferring", "transferred", "completed"])
        .maybeSingle();

      if (dispatchError) throw dispatchError;
      if (!dispatch) return forbidden("dispatch_patient_access_required");

      const { error: linkError } = await db
        .from("doctor_patient")
        .upsert(
          {
            doctor_id: context.doctorId,
            patient_id: result.data.patient_id,
            status: "active",
            ended_at: null,
          },
          { onConflict: "doctor_id,patient_id" },
        );
      if (linkError) throw linkError;
    } else {
      const hasAccess = await doctorHasPatientAccess(admin, context.doctorId, result.data.patient_id);
      if (!hasAccess) return forbidden("forbidden_patient_access");
    }

    // Generate an internal draft reference; this is not a national ReNaPDiS registration.
    const timestampHex = Date.now().toString(16).toUpperCase();
    const randomHex = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
    const cuir = `${result.data.country_code}-CERT-${timestampHex}-${randomHex}`;
    const qrContent = `https://autamedica.com/verify/${cuir}`;

    const insertPayload: Record<string, unknown> = {
      doctor_id: context.doctorId,
      patient_id: result.data.patient_id,
      appointment_id: result.data.appointment_id ?? null,
      ...(dispatchRequestId ? { dispatch_request_id: dispatchRequestId } : {}),
      cuir,
      status: "draft",
      certificate_type: result.data.certificate_type,
      days_of_rest: result.data.days_of_rest,
      rest_hours: result.data.rest_hours,
      start_date: result.data.start_date,
      end_date: result.data.end_date ?? null,
      diagnosis: result.data.diagnosis ?? null,
      hide_diagnosis: result.data.country_code === "BR" ? true : result.data.hide_diagnosis,
      cid10_code: cid10Code,
      cid_requested_by_patient: Boolean(cid10Code),
      cid_consent_recorded_at: cid10Code ? new Date().toISOString() : null,
      cid_consent_recorded_by: cid10Code ? context.userId : null,
      observations: result.data.observations ?? null,
      treatment: result.data.treatment ?? null,
      qr_code_content: qrContent,
      country_code: result.data.country_code,
    };

    const { data: created, error } = await db
      .from("medical_certificates")
      .insert(insertPayload)
      .select()
      .single();

    if (error) throw error;

    logger.info("[api/doctors/certificates] unsigned certificate draft saved", {
      certificateId: created.id,
      cuir: created.cuir,
      doctorId: context.doctorId,
      patientId: result.data.patient_id,
    });

    return jsonOk(created, 201);
  } catch (error) {
    const pgMeta = extractPgErrorMetadata(error);
    logger.error("[api/doctors/certificates] POST error", {
      code: pgMeta.pgCode,
      message: pgMeta.pgMessage,
      hint: pgMeta.pgHint,
      doctorId: context.doctorId,
      countryCode: context.countryCode,
      hasDispatchRequestId,
    });
    return internalError("medical_certificates_post_failed");
  }
};
