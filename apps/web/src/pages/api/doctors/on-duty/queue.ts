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
import {
  resolveDoctorQueueBillingState,
} from '@/lib/payments/consultation-credits.service'
import { buildDoctorQueueAggregateDigest } from '@/lib/payments/doctor-queue-digest'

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
      .select('id, pharmacy_id, patient_id, patient_dni, patient_cpf, patient_name, patient_phone, tier_requested, symptom_summary, status, created_at, search_started_at, care_country, currency, price_minor, payment_funding_source, credit_id')
      .in('id', offeredRequestIds)
      .eq('status', 'searching')
      .eq('care_country', doctor.care_country)
      .order('created_at', { ascending: true })

    if (error) {
      logger.error('[api/doctors/on-duty/queue] DB error', { code: error.code ?? 'INTERNAL' })
      return internalError('No se pudo obtener las consultas ofrecidas')
    }

    const rows = (data || []) as Array<Record<string, unknown>>
    const patientIds = [
      ...new Set(
        rows
          .map((row) => (typeof row.patient_id === 'string' ? row.patient_id : ''))
          .filter(Boolean),
      ),
    ]
    const requestIds = rows.map((row) => String(row.id))

    const creditsByPatientId = new Map<string, { available: number; reserved: number }>()
    const creditAmountById = new Map<string, number>()
    const paymentStatusByDispatchId = new Map<string, string>()
    const paymentAmountByDispatchId = new Map<string, { amountMinor: number; currency: string }>()

    if (patientIds.length > 0) {
      try {
        const { data: creditRows } = await dispatchAdmin
          .from('patient_consultation_credits')
          .select('id, patient_id, status, amount_minor')
          .in('patient_id', patientIds)
          .in('status', ['available', 'reserved'])

        for (const credit of (creditRows ?? []) as Array<Record<string, unknown>>) {
          const pid = typeof credit.patient_id === 'string' ? credit.patient_id : ''
          if (!pid) continue
          const bucket = creditsByPatientId.get(pid) ?? { available: 0, reserved: 0 }
          if (credit.status === 'available') bucket.available += 1
          if (credit.status === 'reserved') bucket.reserved += 1
          creditsByPatientId.set(pid, bucket)
          if (typeof credit.id === 'string' && typeof credit.amount_minor === 'number' && Number.isFinite(credit.amount_minor)) {
            creditAmountById.set(credit.id, credit.amount_minor)
          }
        }
      } catch {
        // Optional credit enrichment degrades cleanly before migration or in minimal test mocks.
      }
    }

    if (requestIds.length > 0 && patientIds.length > 0) {
      try {
        const { data: paymentRows } = await dispatchAdmin
          .from('pharmacy_dispatch_payments')
          .select('dispatch_request_id, status, amount_minor, currency')
          .in('dispatch_request_id', requestIds)

        for (const pay of (paymentRows ?? []) as Array<Record<string, unknown>>) {
          const did = typeof pay.dispatch_request_id === 'string' ? pay.dispatch_request_id : ''
          if (did && typeof pay.status === 'string') {
            paymentStatusByDispatchId.set(did, pay.status)
            if (typeof pay.amount_minor === 'number' && Number.isFinite(pay.amount_minor)) {
              paymentAmountByDispatchId.set(did, {
                amountMinor: pay.amount_minor,
                currency: typeof pay.currency === 'string' ? pay.currency : (doctor.care_country === 'BR' ? 'BRL' : 'ARS'),
              })
            }
          }
        }
      } catch {
        // Optional payment status enrichment degrades cleanly in minimal test mocks.
      }
    }

    const now = Date.now()
    const doctorCountry: 'AR' | 'BR' = doctor.care_country
    const defaultCurrency: 'ARS' | 'BRL' = doctorCountry === 'BR' ? 'BRL' : 'ARS'

    const queue = rows.map((row) => {
      const id = String(row.id)
      const createdTime = new Date(String(row.created_at)).getTime()
      const diffMs = Math.max(0, now - createdTime)
      const patientId = typeof row.patient_id === 'string' ? row.patient_id : ''
      const patientCredits = patientId ? creditsByPatientId.get(patientId) : undefined
      const billing = resolveDoctorQueueBillingState({
        paymentFundingSource:
          typeof row.payment_funding_source === 'string' ? row.payment_funding_source : null,
        creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
        availableCreditsCount: patientCredits?.available ?? 0,
        reservedCreditsCount: patientCredits?.reserved ?? 0,
        paymentStatus: paymentStatusByDispatchId.get(id) ?? null,
        requestStatus: typeof row.status === 'string' ? row.status : null,
      })

      return {
        id,
        offerId: offerByRequestId.get(id)?.id ?? null,
        expiresAt: offerByRequestId.get(id)?.expires_at ?? null,
        pharmacyId: row.pharmacy_id ? String(row.pharmacy_id) : null,
        pharmacyName: 'Farmacia / Kiosco On-Demand',
        patientDni: String(row.care_country === 'BR' ? (row.patient_cpf ?? '') : (row.patient_dni ?? '')),
        patientName: String(row.patient_name || 'Paciente Kiosco'),
        patientPhone: String(row.patient_phone ?? ''),
        reason: String(row.symptom_summary || 'Motivo no especificado'),
        status: row.status,
        createdAt: String(row.created_at),
        minutesWaiting: Math.floor(diffMs / 60000),
        billingStatus: billing.billingStatus,
        fundedByCredit: billing.fundedByCredit,
        availableCreditsCount: billing.availableCreditsCount,
        reservedCreditsCount: billing.reservedCreditsCount,
      }
    })

    const queueAggregate = buildDoctorQueueAggregateDigest({
      careCountry: doctorCountry,
      nowMs: now,
      rows: rows.map((row) => {
        const id = String(row.id)
        const creditId = typeof row.credit_id === 'string' ? row.credit_id : null
        const payMeta = paymentAmountByDispatchId.get(id)
        const rowPrice = typeof row.price_minor === 'number' && Number.isFinite(row.price_minor)
          ? row.price_minor
          : 0
        const amountMinor = creditId
          ? (creditAmountById.get(creditId) ?? payMeta?.amountMinor ?? rowPrice)
          : (payMeta?.amountMinor ?? rowPrice)
        const currencyRaw = (typeof row.currency === 'string' ? row.currency : payMeta?.currency ?? defaultCurrency).toUpperCase()
        return {
          id,
          careCountry: doctorCountry,
          currency: currencyRaw === 'BRL' ? 'BRL' : 'ARS',
          status: typeof row.status === 'string' ? row.status : 'searching',
          amountMinor,
          fundedByCredit:
            row.payment_funding_source === 'consultation_credit' || Boolean(creditId),
          paymentApproved: paymentStatusByDispatchId.get(id) === 'approved',
          createdAt: String(row.created_at),
          searchStartedAt:
            typeof row.search_started_at === 'string' ? row.search_started_at : null,
        }
      }),
    })

    return jsonOk({
      queue,
      count: queue.length,
      careCountry: doctor.care_country,
      queueAggregate: {
        careCountry: queueAggregate.careCountry,
        currency: queueAggregate.currency,
        waitingCount: queueAggregate.waitingCount,
        creditedWaitingCount: queueAggregate.creditedWaitingCount,
        paidWaitingCount: queueAggregate.paidWaitingCount,
        totalAccumulatedMinor: queueAggregate.totalAccumulatedMinor,
        summaryEs: queueAggregate.summaryEs,
        summaryPt: queueAggregate.summaryPt,
      },
    })
  } catch (err) {
    logger.error('[api/doctors/on-duty/queue] GET error', err)
    return internalError('Error al obtener cola de solicitudes en farmacia')
  }
}
