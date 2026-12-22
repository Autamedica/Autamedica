import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth'
import { internalError, jsonOk, forbidden } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from '@/lib/doctors/api/current-doctor-resolver'

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    // The generated Database types predate this PR's new RPC/dispatch tables.
    // Restrict the untyped client to the new schema surface; regenerate types after merge.
    const dispatchAdmin = admin as unknown as SupabaseClient
    const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
      requireActive: true,
      requireClinicalApproval: true,
      surface: 'api/doctors/on-duty/queue',
    })
    if (resolved.ok === false) {
      if (resolved.reason === 'lookup_failed') return internalError()
      if (resolved.reason === 'verification_pending') {
        return buildDoctorLinkErrorResponse(resolved, {
          legacyCode: 'doctor_pending_clinical_approval',
        })
      }
      return buildDoctorLinkErrorResponse(resolved, {
        legacyCode: 'care_country_credential_required',
      })
    }
    const doctor = resolved.doctor
    if (doctor.care_country !== 'AR' && doctor.care_country !== 'BR') {
      return forbidden('care_country_credential_required', {
        correlationId: resolved.correlationId,
        verificationState: 'license_unconfigured',
        actor: 'doctor',
        recoveryAction: 'complete_profile',
        recoveryHref: '/doctors/perfil#license-verification',
      })
    }

    // Duty is an explicit physician decision. Heartbeat is telemetry only:
    // an Android background delay must not hide an unexpired offer already
    // assigned to this doctor. Offer ownership + pending status + expires_at
    // below are the authoritative visibility gates.
    const { data: duty, error: dutyError } = await admin
      .from('doctor_duty_status')
      .select('is_on_duty')
      .eq('doctor_id', doctor.id)
      .maybeSingle()
    if (dutyError) return internalError('No se pudo comprobar guardia')
    if (!duty?.is_on_duty) {
      return jsonOk({ queue: [], count: 0, careCountry: doctor.care_country })
    }

    const readLiveOffers = () =>
      dispatchAdmin
        .from('dispatch_offers')
        .select('id, dispatch_request_id, expires_at')
        .eq('doctor_id', doctor.id)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .limit(25)

    let { data: offers, error: offersError } = await readLiveOffers()

    if (offersError) {
      logger.error('[api/doctors/on-duty/queue] offer_read_failed', { code: offersError.code ?? 'INTERNAL' })
      return internalError('No se pudo obtener las ofertas')
    }

    // If this approved on-duty physician has no active offer, advance expired/orphaned
    // queue entries once so a paid searching patient is not stranded between cron ticks.
    if (!offers || offers.length === 0) {
      try {
        await dispatchAdmin.rpc('advance_expired_dispatch_offers')
        const refreshed = await readLiveOffers()
        if (!refreshed.error) {
          offers = refreshed.data
        }
      } catch (advanceError) {
        logger.warn('[api/doctors/on-duty/queue] advance_expired_dispatch_offers_failed', advanceError)
      }
    }

    const offeredRequestIds = (offers || []).map(offer => offer.dispatch_request_id)
    if (offeredRequestIds.length === 0) return jsonOk({ queue: [], count: 0, careCountry: doctor.care_country })
    const offerByRequestId = new Map((offers || []).map(offer => [offer.dispatch_request_id, offer]))

    const { data, error } = await admin
      .from('pharmacy_dispatch_requests')
      .select('id, pharmacy_id, patient_dni, patient_cpf, patient_name, patient_phone, tier_requested, symptom_summary, status, created_at, care_country')
      .in('id', offeredRequestIds)
      .eq('status', 'searching')
      .eq('care_country', doctor.care_country)
      .order('created_at', { ascending: true })

    if (error) {
      logger.error('[api/doctors/on-duty/queue] DB error', { code: error.code ?? 'INTERNAL' })
      return internalError('No se pudo obtener las consultas ofrecidas')
    }

    const now = Date.now()
    const queue = (data || []).map((row) => {
      const createdTime = new Date(row.created_at).getTime()
      const diffMs = Math.max(0, now - createdTime)
      return {
        id: String(row.id),
        offerId: offerByRequestId.get(row.id)?.id ?? null,
        expiresAt: offerByRequestId.get(row.id)?.expires_at ?? null,
        pharmacyId: row.pharmacy_id ? String(row.pharmacy_id) : null,
        pharmacyName: 'Farmacia / Kiosco On-Demand',
        patientDni: String(row.care_country === 'BR' ? (row.patient_cpf ?? '') : (row.patient_dni ?? '')),
        patientName: String(row.patient_name || 'Paciente Kiosco'),
        patientPhone: String(row.patient_phone),
        reason: String(row.symptom_summary || 'Motivo no especificado'),
        status: row.status,
        createdAt: String(row.created_at),
        minutesWaiting: Math.floor(diffMs / 60000),
      }
    })

    return jsonOk({
      queue,
      count: queue.length,
      careCountry: doctor.care_country,
    })
  } catch (err) {
    logger.error('[api/doctors/on-duty/queue] GET error', err)
    return internalError('Error al obtener cola de solicitudes en farmacia')
  }
}

