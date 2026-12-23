import { bodyDigest } from '@/lib/mfa/issuance';
import { canIssueDocument, documentDenialMessage } from '@/lib/doctors/api/clinical-approval';
import { requireIssueGrant } from '@/lib/mfa/session';
import type { APIRoute } from "astro";
import { badRequest, forbidden, internalError, jsonOk } from "@/lib/api-helpers";
import { DOCTOR_ROLES, isAuthed, withAuthRole } from "@/lib/api-auth";
import { createAstroAdminClient } from "@/lib/supabase";
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from "@/lib/doctors/api/current-doctor-resolver";
import { doctorHasPatientAccess } from "@/lib/doctors/lib/resolve-room";
import { logger } from "@autamedica/shared";
import { z } from "zod";
import { isMemedEnabled, isMemedPilotDoctor } from "@/lib/prescriptions/brazil/memed-pilot";

const MedicalOrderCreateSchema = z.object({
  patient_id: z.string().uuid(),
  study_type: z.enum(["laboratory", "imaging", "cardiology", "other"]),
  practices: z.array(z.object({
    name: z.string().min(1),
    code: z.string().optional().nullable(),
  })).min(1),
  diagnosis: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(["draft", "signed", "cancelled", "expired"]).default("draft"),
});

async function resolveAuthedDoctorContext(
  request: Request,
  locals: App.Locals,
) {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const admin = createAstroAdminClient(locals?.runtime?.env);
  const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
    requireActive: true,
    surface: "api/doctors/medical-orders",
  });

  if (resolved.ok === false) {
    if (resolved.reason === "lookup_failed") {
      return internalError('doctor_lookup_failed');
    }
    return buildDoctorLinkErrorResponse(resolved, {
      legacyCode: "doctor_profile_required",
    });
  }
  if (request.method === "POST" && !(await canIssueDocument(auth, "medical_order", resolved.doctorId))) {
    return forbidden(await documentDenialMessage(auth));
  }

  return { userId: auth.user.id, doctorId: resolved.doctorId, auth };
}

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolveAuthedDoctorContext(request, locals);
  if (context instanceof Response) return context;

  const url = new URL(request.url);
  const patientId = url.searchParams.get("patientId");
  if (!patientId) return badRequest("patientId is required");

  try {
    const admin = createAstroAdminClient(locals?.runtime?.env);

    // Verify doctor patient access
    const hasAccess = await doctorHasPatientAccess(admin, context.doctorId, patientId);
    if (!hasAccess) return forbidden("forbidden_patient_access");

    const query = admin
      .from("medical_orders")
      .select("*")
      .eq("patient_id", patientId)
      .eq("doctor_id", context.doctorId);

    const status = url.searchParams.get("status");
    if (status) query.eq("status", status);

    const studyType = url.searchParams.get("studyType");
    if (studyType) query.eq("study_type", studyType);

    const { data: orders, error } = await query.order("created_at", { ascending: false });

    if (error) throw error;

    return jsonOk(orders);
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error("[api/doctors/medical-orders] GET error", error);
    return internalError('medical_orders_get_failed', details);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolveAuthedDoctorContext(request, locals);
  if (context instanceof Response) return context;

  try {
    const raw = await request.text();
    const body = JSON.parse(raw);
    if (body && typeof body === 'object' && (body as Record<string, unknown>).provider === 'memed'
        && (body as Record<string, unknown>).document_type === 'exam_order') {
      const runtimeEnv = locals.runtime?.env as unknown as Record<string, unknown> | undefined;
      if (!isMemedEnabled(runtimeEnv)) return forbidden('memed_issuance_not_enabled');
      if (!isMemedPilotDoctor(runtimeEnv, context.doctorId)) return forbidden('memed_pilot_prescriber_only');
      const input = z.object({ patient_id: z.string().uuid(), provider: z.literal('memed'), document_type: z.literal('exam_order') }).safeParse(body);
      if (!input.success) return badRequest(input.error.message);
      const admin = createAstroAdminClient(locals?.runtime?.env);
      const hasAccess = await doctorHasPatientAccess(admin, context.doctorId, input.data.patient_id);
      if (!hasAccess) return forbidden('forbidden_patient_access');
      const { data: created, error } = await admin.from('medical_orders').insert({
        doctor_id: context.doctorId,
        patient_id: input.data.patient_id,
        study_type: 'other',
        practices: [],
        status: 'draft',
      }).select().single();
      if (error) throw error;
      return jsonOk(created, 201);
    }
    const result = MedicalOrderCreateSchema.safeParse(body);
    if (!result.success) return badRequest(result.error.message);

    const newId = crypto.randomUUID();
    const proof = result.data.status === 'signed' ? await requireIssueGrant(context.auth, request, locals?.runtime?.env, `order_create:${await bodyDigest(raw)}`, newId) : undefined;
    if (proof instanceof Response) return proof;
    const admin = createAstroAdminClient(locals?.runtime?.env, proof);

    // Verify doctor patient access
    const hasAccess = await doctorHasPatientAccess(admin, context.doctorId, result.data.patient_id);
    if (!hasAccess) return forbidden("forbidden_patient_access");

    const { data: created, error } = await admin
      .from("medical_orders")
      .insert({
        ...(proof ? { id: newId } : {}),
        doctor_id: context.doctorId,
        patient_id: result.data.patient_id,
        study_type: result.data.study_type,
        practices: result.data.practices,
        diagnosis: result.data.diagnosis,
        notes: result.data.notes,
        status: result.data.status,
      })
      .select()
      .single();

    if (error) throw error;

    return jsonOk(created, 201);
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error("[api/doctors/medical-orders] POST error", error);
    return internalError('medical_orders_post_failed', details);
  }
};
