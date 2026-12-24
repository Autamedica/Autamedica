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
import { resolveDoctorQueueBillingState } from '@/lib/payments/consultation-credits.service'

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

    const { data, error } = await dispatchAdmin
      .from('pharmacy_dispatch_requests')
      .select('id, pharmacy_id, patient_id, patient_dni, patient_cpf, patient_name, patient_phone, tier_requested, symptom_summary, status, payment_funding_source, credit_id, created_at, care_country')
      .in('id', offeredRequestIds)
      .eq('status', 'searching')
      .eq('care_country', doctor.care_country)
      .order('created_at', { ascending: true })

    if (error) {
      logger.error('[api/doctors/on-duty/queue] DB error', { code: error.code ?? 'INTERNAL' })
      return internalError('No se pudo obtener las consultas ofrecidas')
    }

    const rows = (data || []) as Array<Record<string, unknown>>
    const requestIds = rows.map((row) => String(row.id))
    const patientIds = Array.from(
      new Set(
        rows
          .map((row) => (typeof row.patient_id === 'string' ? row.patient_id : null))
          .filter((id): id is string => Boolean(id)),
      ),
    )

    const paymentStatusByRequestId = new Map<string, string>()
    const creditsByPatientId = new Map<string, { available: number; reserved: number }>()

    if (requestIds.length > 0) {
      try {
        const { data: paymentRows } = await dispatchAdmin
          .from('pharmacy_dispatch_payments')
          .select('dispatch_request_id, status')
          .in('dispatch_request_id', requestIds)
        for (const p of (paymentRows ?? []) as Array<{ dispatch_request_id?: string; status?: string }>) {
          if (p.dispatch_request_id && p.status) {
            paymentStatusByRequestId.set(p.dispatch_request_id, p.status)
          }
        }
      } catch {
        // Optional enrichment: preserve queue availability if payment lookup is mocked/unavailable.
      }
    }

    if (patientIds.length > 0) {
      try {
        const { data: creditRows } = await dispatchAdmin
          .from('patient_consultation_credits')
          .select('patient_id, status')
          .in('patient_id', patientIds)
          .in('status', ['available', 'reserved'])
        for (const c of (creditRows ?? []) as Array<{ patient_id?: string; status?: string }>) {
          if (!c.patient_id) continue
          const current = creditsByPatientId.get(c.patient_id) ?? { available: 0, reserved: 0 }
          if (c.status === 'available') current.available += 1
          else if (c.status === 'reserved') current.reserved += 1
          creditsByPatientId.set(c.patient_id, current)
        }
      } catch {
        // Pre-migration / mocked fallback: rely on payment_funding_source / credit_id on dispatch row.
      }
    }

    const now = Date.now()
    const queue = rows.map((row) => {
      const id = String(row.id)
      const patientId = typeof row.patient_id === 'string' ? row.patient_id : null
      const createdAt = String(row.created_at)
      const createdTime = new Date(createdAt).getTime()
      const diffMs = Math.max(0, now - createdTime)
      const creditCounts = patientId ? creditsByPatientId.get(patientId) : undefined
      const billing = resolveDoctorQueueBillingState({
        paymentFundingSource: typeof row.payment_funding_source === 'string' ? row.payment_funding_source : null,
        creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
        paymentStatus: paymentStatusByRequestId.get(id) ?? (row.status === 'searching' ? 'approved' : null),
        availableCreditsCount: creditCounts?.available ?? 0,
        reservedCreditsCount: creditCounts?.reserved ?? 0,
      })
      return {
        id,
        offerId: offerByRequestId.get(id)?.id ?? null,
        expiresAt: offerByRequestId.get(id)?.expires_at ?? null,
        pharmacyId: row.pharmacy_id ? String(row.pharmacy_id) : null,
        pharmacyName: 'Farmacia / Kiosco On-Demand',
        patientDni: String(row.care_country === 'BR' ? (row.patient_cpf ?? '') : (row.patient_dni ?? '')),
        patientName: String(row.patient_name || 'Paciente Kiosco'),
        patientPhone: String(row.patient_phone),
        reason: String(row.symptom_summary || 'Motivo no especificado'),
        status: row.status,
        billingStatus: billing.billingStatus,
        fundedByCredit: billing.fundedByCredit,
        availableCreditsCount: billing.availableCreditsCount,
        reservedCreditsCount: billing.reservedCreditsCount,
        createdAt,
        minutesWaiting: Math.floor(diffMs / 60000),
      }
    })

    const queueSummary = {
      total: queue.length,
      accreditedCount: queue.filter((item) => item.billingStatus === 'consulta_acreditada').length,
      paidCount: queue.filter((item) => item.billingStatus === 'pagado').length,
      pendingPaymentCount: queue.filter((item) => item.billingStatus === 'pago_pendiente').length,
    }

    return jsonOk({
      queue,
      count: queue.length,
      queueSummary,
      careCountry: doctor.care_country,
    })
  } catch (err) {
    logger.error('[api/doctors/on-duty/queue] GET error', err)
    return internalError('Error al obtener cola de solicitudes en farmacia')
  }
}

