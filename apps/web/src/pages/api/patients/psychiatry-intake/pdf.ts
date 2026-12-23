import type { APIRoute } from 'astro'
import { auditPatientAccess } from '@/lib/patients/api/private-access'
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context'
import { createAstroAdminClient } from '@/lib/supabase'

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ success: false, error: message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  })
}

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return jsonError('unauthorized', 401)

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    await auditPatientAccess(admin, context, 'intake', 'download')

    const { data: intake, error: intakeError } = await admin
      .from('psychiatry_intakes' as never)
      .select('id, completion_percentage, completed_at, updated_at')
      .eq('patient_id', context.patientId)
      .maybeSingle()

    if (intakeError) {
      return jsonError('db_error', 500)
    }

    if (!intake) {
      return jsonError('no_psychiatry_intake', 404)
    }

    const { data: sections, error: sectionsError } = await admin
      .from('psychiatry_intake_sections' as never)
      .select('section, phase, data')
      .eq('intake_id', (intake as { id: string }).id)
      .order('updated_at', { ascending: true })

    if (sectionsError) {
      return jsonError('db_error_sections', 500)
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('first_name, last_name')
      .eq('user_id', context.userId)
      .single()

    const { data: patientRow } = await admin
      .from('patients')
      .select('birth_date, gender')
      .eq('user_id', context.userId)
      .single()

    const { data: clinicalStateByCase, error: clinicalStateByCaseError } = await admin
      .from('clinical_case_states' as never)
      .select('state')
      .eq('case_id', (intake as { id: string }).id)
      .eq('patient_id', context.patientId)
      .maybeSingle()

    if (clinicalStateByCaseError) return jsonError('db_error', 500)

    let clinicalState = clinicalStateByCase
    if (!clinicalState) {
      const { data: fallbackState, error: fallbackStateError } = await admin
        .from('clinical_case_states' as never)
        .select('state')
        .eq('patient_id', context.patientId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!fallbackStateError && fallbackState) {
        clinicalState = fallbackState
      }
    }

    const patientName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || 'Paciente'
    const patientAge = patientRow?.birth_date
      ? Math.floor((Date.now() - new Date(patientRow.birth_date).getTime()) / (365.25 * 24 * 60 * 60 * 1000))
      : null

    const triage = (clinicalState as { state?: { triage?: unknown } } | null)?.state?.triage

    // DYNAMIC IMPORT to reduce worker entry size
    const { generatePsychiatryIntakePdf } = await import('@/lib/patients/services/psychiatry-intake-pdf-report.service')

    let pdfResult: { buffer: Uint8Array; filename: string };
    try {
      pdfResult = generatePsychiatryIntakePdf({
        patient: {
          name: patientName,
          age: patientAge,
          gender: patientRow?.gender ?? null,
        },
        intake: {
          id: (intake as { id: string }).id,
          completionPercentage: (intake as { completion_percentage?: number }).completion_percentage ?? 0,
          completedAt: (intake as { completed_at?: string | null }).completed_at ?? null,
          updatedAt: (intake as { updated_at?: string | null }).updated_at ?? null,
        },
        sections: sections as unknown as Array<{ section: string; phase: string; data: Record<string, unknown> }>,
        triage: triage && typeof triage === 'object'
          ? (triage as Parameters<typeof generatePsychiatryIntakePdf>[0]['triage'])
          : null,
      })
    } catch {
      return jsonError('pdf_generation_critical_failure', 500)
    }

    return new Response(pdfResult.buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${pdfResult.filename}"`,
        'Content-Length': String(pdfResult.buffer.byteLength),
        'Cache-Control': 'private, no-store',
      },
    })
  } catch {
    return jsonError('pdf_generation_critical_failure', 500)
  }
}
