import type { APIRoute } from 'astro'
import { z } from 'zod'
import { badRequest, internalError, jsonOk, unauthorized } from '@/lib/api-helpers'
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context'
import { auditPatientAccess } from '@/lib/patients/api/private-access'
import { privacyScopes, requestKinds, PRIVACY_VERSION } from '@/lib/patients/data/portal-privacy'
import { changeConsent, privacySnapshot, requestDataAction, patientAccessActivity } from '@/lib/patients/services/portal-privacy.service'
import { createAstroAdminClient } from '@/lib/supabase'

const consent = z.object({
  scope: z.enum(privacyScopes),
  granted: z.boolean(),
  version: z.literal(PRIVACY_VERSION),
  locale: z.enum(['pt', 'es']),
}).strict()
const dataAction = z.object({ kind: z.enum(requestKinds) }).strict()
const language = z.object({ language: z.enum(['es', 'pt']) }).strict()

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()
  try {
    const db = createAstroAdminClient(locals.runtime?.env)
    await auditPatientAccess(db, context, 'privacy', 'self_access')
    if (new URL(request.url).searchParams.get('activity') === 'sessions') {
      return jsonOk(await patientAccessActivity(db, context))
    }
    return jsonOk(await privacySnapshot(db, context))
  } catch {
    return internalError('privacy_unavailable')
  }
}

export const PATCH: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()
  if (!request.headers.get('content-type')?.includes('application/json')) return badRequest('invalid_input')
  const body = await request.json().catch(() => null)
  const setting = language.safeParse(body)
  const choice = consent.safeParse(body)
  try {
    const db = createAstroAdminClient(locals.runtime?.env)
    if (setting.success) {
      const existingMeta = (locals.session?.user?.user_metadata ?? {}) as Record<string, unknown>
      const { error } = await db.auth.admin.updateUserById(context.userId, {
        user_metadata: { ...existingMeta, patient_locale: setting.data.language },
      })
      if (error) return internalError('language_not_saved')
      return jsonOk(setting.data)
    }
    if (!choice.success || (locals.locale && choice.data.locale !== locals.locale)) return badRequest('invalid_choice')
    const { scope, granted, locale } = choice.data
    return jsonOk({ receipts: await changeConsent(db, context, scope, granted, locale) })
  } catch {
    return internalError('consent_not_saved')
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()
  if (!request.headers.get('content-type')?.includes('application/json')) return badRequest('invalid_input')
  const parsed = dataAction.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return badRequest('invalid_request')
  try {
    const result = await requestDataAction(createAstroAdminClient(locals.runtime?.env), context, parsed.data.kind)
    return jsonOk(result, 201)
  } catch {
    return internalError('request_not_saved')
  }
}
