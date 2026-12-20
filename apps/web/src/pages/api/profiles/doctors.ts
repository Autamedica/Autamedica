import { mfaRequired, sessionId } from '@/lib/mfa/session'
import type { APIRoute } from 'astro'
import type { Json } from '@autamedica/types'
import { createAstroAdminClient } from '@/lib/supabase'
import { logger } from '@autamedica/shared'
import { jsonOk, badRequest, forbidden, internalError, conflict } from '@/lib/api-helpers'
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { doctorProfileService } from '@/lib/doctors/services/doctor-profile.service'
import { validateStrictIsoCountryCode } from '@/lib/identity/country-identity'

function optionalString(body: Record<string, unknown>, key: string): string | null | undefined {
  if (!(key in body)) return undefined
  const value = body[key]
  if (value === null) return null
  if (typeof value !== 'string') return undefined
  return value.trim() || null
}

function optionalNumber(body: Record<string, unknown>, key: string): number | null | undefined {
  if (!(key in body)) return undefined
  const value = body[key]
  if (value === null || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

function getPgError(err: unknown): { code?: string; message?: string } {
  if (!err || typeof err !== 'object') return {}
  const record = err as { code?: unknown; message?: unknown }
  return {
    code: typeof record.code === 'string' ? record.code : undefined,
    message: typeof record.message === 'string' ? record.message : undefined,
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
    if (!isAuthed(auth)) return auth
    const { user } = auth

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return badRequest('invalid_body')

    const { license_number, specialty } = body
    if (typeof license_number !== 'string' || !license_number.trim()) {
      return badRequest('license_number is required')
    }
    if (typeof specialty !== 'string' || !specialty.trim()) {
      return badRequest('specialty is required')
    }

    const fullName = typeof body.fullName === 'string'
      ? body.fullName
      : (typeof body.full_name === 'string' ? body.full_name : null)

    const admin = createAstroAdminClient(locals.runtime?.env)
    const { data: callerProfile } = await admin
      .from('profiles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()

    const isAdminCaller = ['admin', 'platform_admin', 'organization_admin'].includes(
      callerProfile?.role ?? '',
    )

    if (isAdminCaller && !await sessionId(auth.supabase)) return mfaRequired(request)

    if (!isAdminCaller && /^PENDING(-|$)/i.test(license_number.trim())) {
      return badRequest('valid license_number is required')
    }

    const rawCareCountry = optionalString(body, 'care_country')?.toUpperCase()
    const careCountry = rawCareCountry === 'AR' || rawCareCountry === 'BR' ? rawCareCountry : undefined

    let nationalityCountryCode: string | null | undefined
    if ('nationality_country_code' in body) {
      const checkedNat = validateStrictIsoCountryCode(body.nationality_country_code, 'es')
      if (!checkedNat.ok) return badRequest(checkedNat.error ?? 'invalid_nationality_country_code')
      nationalityCountryCode = checkedNat.value ?? null
    }

    let residenceCountryCode: string | null | undefined
    if ('residence_country_code' in body) {
      const checkedRes = validateStrictIsoCountryCode(body.residence_country_code, 'es')
      if (!checkedRes.ok) return badRequest(checkedRes.error ?? 'invalid_residence_country_code')
      residenceCountryCode = checkedRes.value ?? null
    }

    const result = await doctorProfileService.createOrUpdate(admin, {
      userId: user.id,
      licenseNumber: license_number.trim(),
      specialty: specialty.trim(),
      careCountry,
      licenseType: optionalString(body, 'license_type'),
      ufBrazil: optionalString(body, 'uf_brazil'),
      rqeNumber: optionalString(body, 'rqe_number'),
      cpf: optionalString(body, 'cpf'),
      firstName: optionalString(body, 'first_name'),
      lastName: optionalString(body, 'last_name'),
      phone: optionalString(body, 'phone'),
      nationalityCountryCode,
      residenceCountryCode,
      subspecialty: optionalString(body, 'subspecialty'),
      yearsExperience: optionalNumber(body, 'years_experience'),
      education: 'education' in body ? (body.education as Json) ?? null : undefined,
      certifications: 'certifications' in body ? (body.certifications as Json) ?? null : undefined,
      schedule: body.schedule,
      consultationFee: optionalNumber(body, 'consultation_fee'),
      acceptedInsurance: 'accepted_insurance' in body ? (body.accepted_insurance as Json) ?? null : undefined,
      bio: optionalString(body, 'bio'),
      careGuideTemplate: (body.care_guide_template === 'neutral' || body.care_guide_template === 'female' || body.care_guide_template === 'empathetic')
        ? body.care_guide_template as 'neutral' | 'female' | 'empathetic'
        : undefined,
      languages: 'languages' in body ? (body.languages as Json) ?? null : undefined,
      refepsId: optionalString(body, 'refeps_id'),
      enrollmentEntity: optionalString(body, 'enrollment_entity'),
      enrollmentJurisdiction: optionalString(body, 'enrollment_jurisdiction'),
      professionalAddress: optionalString(body, 'professional_address'),
      payoutCbu: optionalString(body, 'payout_cbu'),
      payoutAlias: optionalString(body, 'payout_alias'),
      payoutPixKey: optionalString(body, 'payout_pix_key'),
      signatureUrl: optionalString(body, 'signature_url'),
      stampUrl: optionalString(body, 'stamp_url'),
      active: isAdminCaller && typeof body.active === 'boolean' ? body.active : undefined,
      allowActiveOverride: isAdminCaller,
      fullName,
    })

    return jsonOk(result)
  } catch (err) {
    const pgError = getPgError(err)
    if (pgError.code === '23505') {
      return conflict('license_number_already_exists')
    }
    if (pgError.code === '23514') {
      return badRequest('invalid_doctor_credential_fields')
    }
    if (pgError.code === '42501') {
      const reason = pgError.message?.includes('care_country_credential_change_requires_review')
        ? 'care_country_credential_change_requires_review'
        : 'doctor_credential_update_forbidden'
      return forbidden(reason)
    }
    logger.error('[API] doctor profile creation error', err as Error)
    return internalError()
  }
}
