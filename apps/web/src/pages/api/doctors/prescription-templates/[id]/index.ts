import type { APIRoute } from "astro";
import { badRequest, internalError, jsonOk, notFound } from "@/lib/api-helpers";
import { DOCTOR_ROLES, isAuthed, withAuthRole } from "@/lib/api-auth";
import { createAstroAdminClient } from "@/lib/supabase";
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from "@/lib/doctors/api/current-doctor-resolver";
import { logger } from "@autamedica/shared";

async function resolveDoctorId(request: Request, locals: App.Locals): Promise<string | Response> {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const admin = createAstroAdminClient(locals.runtime?.env);
  const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
    requireActive: true,
    surface: "api/doctors/prescription-templates/[id]",
  });

  if (resolved.ok === false) {
    if (resolved.reason === "lookup_failed") {
      return internalError();
    }
    return buildDoctorLinkErrorResponse(resolved, {
      legacyCode: "doctor_profile_required",
    });
  }

  return resolved.doctorId;
}

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  const templateId = params.id;
  if (!templateId) return badRequest("missing_template_id");

  const doctorId = await resolveDoctorId(request, locals);
  if (doctorId instanceof Response) return doctorId;

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const { data, error } = await admin
      .from("doctor_prescription_templates")
      .delete()
      .eq("id", templateId)
      .eq("doctor_id", doctorId)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) return notFound("prescription_template_not_found");

    return jsonOk({ deleted: true });
  } catch (error) {
    logger.error("[api/doctors/prescription-templates/[id]] DELETE error", {
      templateId,
      error,
    });
    return internalError();
  }
};
