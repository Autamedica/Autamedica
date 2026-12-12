/**
 * POST /api/doctors/onboarding-complete
 *
 * Thin controller: auth + zod validation + delegation to the use case.
 * All writes live in `completeOnboardingUseCase` and `SupabaseDoctorsRepo`.
 */
import type { APIRoute } from 'astro'
import { z } from 'zod'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { jsonOk, internalError } from '@/lib/api-helpers'
import { validateBody } from '@/lib/validation'
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth'
import { createSupabaseDoctorsRepo } from '@/lib/doctors/adapters/supabase-doctors.repo'
import { completeOnboardingUseCase } from '@/lib/doctors/usecases/complete-onboarding.usecase'
import { captureSentryException } from '@/lib/observability/sentry'
import { recordClinicalFailureAudit } from '@/lib/observability/clinical-failure-audit'

const OnboardingCompleteSchema = z.object({
  first_name: z.string().trim().min(1).optional(),
  last_name: z.string().trim().min(1).optional(),
})

const onboardingFailureMessage = (request: Request) =>
  request.headers.get('accept-language')?.toLowerCase().startsWith('pt')
    ? 'Não foi possível salvar o perfil. Mantenha o formulário aberto e tente novamente.'
    : 'No se pudo guardar el perfil. Mantén el formulario abierto y vuelve a intentarlo.'

export const POST: APIRoute = async ({ request, locals }) => {
  let actorUserId: string | null = null
  try {
    const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
    if (!isAuthed(auth)) return auth
    actorUserId = auth.user.id

    const raw = (await request.json().catch(() => ({}))) as unknown
    const validated = validateBody(OnboardingCompleteSchema, raw)
    if (validated.success === false) return validated.error

    const admin = createAstroAdminClient(locals.runtime?.env)
    const doctorsRepo = createSupabaseDoctorsRepo(admin)

    const outcome = await completeOnboardingUseCase(
      { doctorsRepo },
      {
        userId: auth.user.id,
        firstName: validated.data.first_name ?? null,
        lastName: validated.data.last_name ?? null,
      },
    )

    if (outcome.kind === 'error') {
      const errorCode = outcome.message === 'profile_update_failed' ? outcome.message : 'doctor_onboarding_failed'
      logger.error('[API] doctor onboarding-complete failed', { errorCode })
      captureSentryException(new Error(errorCode), {
        runtimeEnv: locals.runtime?.env,
        layer: 'controller',
        surface: 'api/doctors/onboarding-complete',
        owner: 'Clinical Core',
        context: { errorCode },
        tags: { route: '/api/doctors/onboarding-complete', method: 'POST' },
      })
      const auditRecorded = await recordClinicalFailureAudit(admin, {
        actorUserId: auth.user.id,
        action: 'doctor_onboarding_failed',
        resourceType: 'doctor_profile',
        surface: 'api/doctors/onboarding-complete',
        errorCode,
        provider: 'supabase',
      })
      if (!auditRecorded) {
        captureSentryException(new Error('clinical_failure_audit_write_failed'), {
          runtimeEnv: locals.runtime?.env,
          layer: 'controller',
          surface: 'api/doctors/onboarding-complete/audit',
          owner: 'Clinical Core',
          context: { errorCode: 'clinical_failure_audit_write_failed' },
          tags: { route: '/api/doctors/onboarding-complete', method: 'POST' },
        })
      }
      return internalError(onboardingFailureMessage(request))
    }

    return jsonOk(null)
  } catch (err) {
    logger.error('[API] doctor onboarding-complete error', { errorCode: 'doctor_onboarding_unexpected_error' })
    captureSentryException(err, {
      runtimeEnv: locals.runtime?.env,
      layer: 'controller',
      surface: 'api/doctors/onboarding-complete',
      owner: 'Clinical Core',
      context: { errorCode: 'doctor_onboarding_unexpected_error' },
      tags: { route: '/api/doctors/onboarding-complete', method: 'POST' },
    })
    if (actorUserId) {
      try {
        const admin = createAstroAdminClient(locals.runtime?.env)
        const auditRecorded = await recordClinicalFailureAudit(admin, {
          actorUserId,
          action: 'doctor_onboarding_failed',
          resourceType: 'doctor_profile',
          surface: 'api/doctors/onboarding-complete',
          errorCode: 'doctor_onboarding_unexpected_error',
          provider: 'supabase',
        })
        if (!auditRecorded) {
          captureSentryException(new Error('clinical_failure_audit_write_failed'), {
            runtimeEnv: locals.runtime?.env,
            layer: 'controller',
            surface: 'api/doctors/onboarding-complete/audit',
            owner: 'Clinical Core',
            context: { errorCode: 'clinical_failure_audit_write_failed' },
            tags: { route: '/api/doctors/onboarding-complete', method: 'POST' },
          })
        }
      } catch {
        captureSentryException(new Error('clinical_failure_audit_write_failed'), {
          runtimeEnv: locals.runtime?.env,
          layer: 'controller',
          surface: 'api/doctors/onboarding-complete/audit',
          owner: 'Clinical Core',
          context: { errorCode: 'clinical_failure_audit_write_failed' },
          tags: { route: '/api/doctors/onboarding-complete', method: 'POST' },
        })
      }
    }
    return internalError(onboardingFailureMessage(request))
  }
}
