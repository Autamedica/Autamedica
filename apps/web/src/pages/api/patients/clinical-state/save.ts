/**
 * API: Save Clinical Case State
 *
 * POST /api/patients/clinical-state/save
 * Body: { state: ClinicalCaseState }
 *
 * Persists the canonical clinical state for resume and server-side prompt building.
 */
import type { APIRoute } from 'astro'
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context'
import { createAstroAdminClient } from '@/lib/supabase'
import { createClinicalStateAdapter } from '@/lib/patients/lib/repos/clinical-state.adapter'
import { logger } from '@autamedica/shared'
import type { ClinicalCaseState } from '@/lib/patients/clinical-state/types'
import { auditPatientAccess } from '@/lib/patients/api/private-access'

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  })
}

function isValidState(state: unknown): state is ClinicalCaseState {
  if (!state || typeof state !== 'object') return false
  const s = state as Record<string, unknown>
  return (
    typeof s.caseId === 'string' &&
    typeof s.patientId === 'string' &&
    typeof s.workflow === 'object' &&
    s.workflow !== null &&
    typeof s.integrity === 'object' &&
    s.integrity !== null
  )
}

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) {
    return json({ success: false, error: 'unauthorized' }, 401)
  }

  const raw = await request.json().catch(() => ({})) as Record<string, unknown>
  const state = raw.state as unknown

  if (!isValidState(state)) {
    return json({ success: false, error: 'invalid_state' }, 400)
  }

  // Security: enforce that the patient_id matches the authenticated user's patient
  if (state.patientId !== context.patientId) {
    return json({ success: false, error: 'patient_mismatch' }, 403)
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const repo = createClinicalStateAdapter(admin)
    // The opaque case ID belongs to the current intake. An upsert keyed by
    // case_id alone must never reassign a different patient's record.
    const { data: intake, error } = await admin.from('psychiatry_intakes')
      .select('id').eq('id', state.caseId).eq('patient_id', context.patientId).maybeSingle()
    if (error || !intake) return json({ success: false, error: 'case_unavailable' }, 403)
    await auditPatientAccess(admin, context, 'clinical_state', 'self_update')
    await repo.save(state)

    return json({
      success: true,
      data: {
        caseId: state.caseId,
        integrityScore: state.integrity?.intakeIntegrityScore ?? 100,
        integrityStatus: state.integrity?.stateSyncStatus ?? 'healthy',
      },
    })
  } catch {
    logger.error('[private record] Failed')
    return json({ success: false, error: 'save_failed' }, 500)
  }
}

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) {
    return json({ success: false, error: 'unauthorized' }, 401)
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const repo = createClinicalStateAdapter(admin)
    await auditPatientAccess(admin, context, 'clinical_state', 'self_access')
    const url = new URL(request.url)
    const caseId = url.searchParams.get('caseId')
    const state = caseId
      ? await repo.loadByCaseId(caseId, context.patientId)
      : await repo.loadByPatientId(context.patientId)

    return json({
      success: true,
      data: { state: state?.patientId === context.patientId ? state : null },
    })
  } catch {
    logger.error('[private record] GET failed')
    return json({ success: false, error: 'load_failed' }, 500)
  }
}
