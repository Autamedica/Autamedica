import { captureEdgeException, withEdgeSentry } from '../_shared/sentry.ts';
import { createClient } from '@supabase/supabase-js'
import { corsHeaders } from '../_shared/cors.ts'
import { resolveBillingCurrency } from '../_shared/billing-currency.ts'
import { computeMixedPaymentQuote } from '../_shared/mixed-wallet-quote.ts'
import {
  createArgentinaBrokerPreference,
  DEFAULT_PATIENT_RETURN_ORIGIN,
  getMercadoPagoMarketToken,
  resolveMercadoPagoMarketExecution,
} from '../_shared/mercadopago-market-token.ts'

interface CreatePaymentBody {
  currency?: unknown
  appointmentId?: string
}

interface DoctorRow {
  id: string
  consultation_fee: number | string | null
  payout_cbu: string | null
  payout_alias: string | null
  care_country: string | null
}

interface AppointmentRow {
  id: string
  patient_id: string
  doctor_id: string | null
  status: string
  type?: string | null
  doctor?: DoctorRow | DoctorRow[] | null
}

interface WalletBalanceRow {
  patient_id: string
  available_credit_cents: number | string
  locked_credit_cents: number | string
  total_credit_cents: number | string
  currency: string
}

interface WalletPayResultRow {
  success: boolean
  message?: string
  appointment_payment_id?: string
  ledger_id?: string
  amount_cents?: number
  new_available_credit_cents?: number
}

export async function handler(req: Request): Promise<Response> {
  // Implementation

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }

  try {
    // 1. Verify Authorization Header
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
      console.error('[create-appointment-payment] Missing Supabase environment variables')
      return new Response(
        JSON.stringify({ error: 'Server configuration error' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: authHeader } },
    })

    const token = authHeader.replace(/^Bearer\s+/i, '')
    const { data: authData, error: authError } = await supabaseUser.auth.getUser(token)

    if (authError || !authData.user) {
      console.error('[create-appointment-payment] JWT verification error:', authError)
      return new Response(
        JSON.stringify({ error: 'Invalid or expired token' }),
        {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const user = authData.user

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // 2. Fetch patient record for this user
    const { data: patient, error: patientError } = await supabaseAdmin
      .from('patients')
      .select('id, user_id, care_country')
      .eq('user_id', user.id)
      .maybeSingle()

    if (patientError || !patient || patient.user_id !== user.id) {
      console.error('[create-appointment-payment] Patient lookup failed:', {
        userId: user.id,
        patientError,
      })
      return new Response(
        JSON.stringify({ error: 'Forbidden: patient profile not found for authenticated user' }),
        {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // 3. Parse request body
    let body: CreatePaymentBody
    try {
      body = await req.json() as CreatePaymentBody
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON body' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const appointmentId = body?.appointmentId
    if (!appointmentId || typeof appointmentId !== 'string') {
      return new Response(
        JSON.stringify({ error: 'Missing required field: appointmentId' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // 4. Fetch appointment and doctor details
    const { data: appointmentData, error: appointmentError } = await supabaseAdmin
      .from('appointments')
      .select(`
        id,
        patient_id,
        doctor_id,
        status,
        type,
        doctor:doctors!appointments_doctor_id_fkey (
          id,
          consultation_fee,
          payout_cbu,
          payout_alias,
          care_country
        )
      `)
      .eq('id', appointmentId)
      .maybeSingle()

    if (appointmentError) {
      console.error('[create-appointment-payment] Appointment lookup failed:', appointmentError)
      return new Response(
        JSON.stringify({ error: 'Failed to fetch appointment', details: appointmentError.message }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    if (!appointmentData) {
      return new Response(
        JSON.stringify({ error: 'Appointment not found' }),
        {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const appointment = appointmentData as unknown as AppointmentRow

    if (appointment.patient_id !== patient.id) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: appointment does not belong to the patient' }),
        {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    if (!appointment.doctor_id) {
      return new Response(
        JSON.stringify({ error: 'Appointment does not have an assigned doctor' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // Resolve doctor record
    let doctor: DoctorRow | null = null
    if (Array.isArray(appointment.doctor) && appointment.doctor.length > 0) {
      doctor = appointment.doctor[0]
    } else if (appointment.doctor && !Array.isArray(appointment.doctor)) {
      doctor = appointment.doctor
    }

    if (!doctor) {
      const { data: directDoctor, error: directDoctorError } = await supabaseAdmin
        .from('doctors')
        .select('id, consultation_fee, payout_cbu, payout_alias, care_country')
        .eq('id', appointment.doctor_id)
        .maybeSingle()

      if (directDoctorError || !directDoctor) {
        console.error('[create-appointment-payment] Direct doctor lookup failed:', directDoctorError)
        return new Response(
          JSON.stringify({ error: 'Doctor not found for appointment' }),
          {
            status: 404,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        )
      }
      doctor = directDoctor as DoctorRow
    }

    // 5. Check if appointment already has payment
    const { data: existingPayment, error: paymentLookupError } = await supabaseAdmin
      .from('appointment_payments')
      .select('id, status, checkout_url, provider_preference_id, gross_amount, wallet_credit_cents, external_amount_cents, wallet_reservation_id, currency')
      .eq('appointment_id', appointmentId)
      .maybeSingle()

    if (paymentLookupError) {
      console.error('[create-appointment-payment] Existing payment check failed:', paymentLookupError)
      return new Response(
        JSON.stringify({ error: 'Failed to verify existing payment', details: paymentLookupError.message }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    const billing = resolveBillingCurrency({
      patientCareCountry: patient.care_country,
      doctorCareCountry: doctor.care_country,
    })
    if (!billing.ok || (existingPayment && existingPayment.currency !== billing.currency)) {
      return new Response(JSON.stringify({
        error: billing.ok ? 'billing_currency_conflict' : billing.error,
      }), {
        status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const billingCurrency = billing.currency
    if (body?.currency != null && body.currency !== billingCurrency) {
      return new Response(JSON.stringify({ error: 'billing_currency_conflict' }), {
        status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    if (existingPayment?.status === 'approved') {
      return new Response(
        JSON.stringify({
          ok: true,
          status: 'approved',
          appointment_payment_id: existingPayment.id,
          currency: existingPayment.currency,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // 6. Calculate authoritative server fee amount in cents
    const amountCents = Math.round(Number(doctor.consultation_fee ?? 0))
    if (amountCents <= 0) {
      return new Response(
        JSON.stringify({ error: 'Doctor consultation fee must be greater than zero' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    if (
      existingPayment?.status === 'pending' &&
      existingPayment.checkout_url &&
      existingPayment.provider_preference_id &&
      (existingPayment.gross_amount == null || Number(existingPayment.gross_amount) === amountCents)
    ) {
      const existingWalletApplied = Number((existingPayment as { wallet_credit_cents?: number | null }).wallet_credit_cents ?? 0)
      const existingExternalCents = typeof (existingPayment as { external_amount_cents?: number | null }).external_amount_cents === 'number'
        ? Number((existingPayment as { external_amount_cents?: number | null }).external_amount_cents)
        : Math.max(0, amountCents - existingWalletApplied)
      return new Response(
        JSON.stringify({
          ok: true,
          status: 'pending',
          payment_source: existingWalletApplied > 0 ? 'mixed_wallet_mercadopago' : 'mercadopago',
          checkout_url: existingPayment.checkout_url,
          preference_id: existingPayment.provider_preference_id,
          appointment_payment_id: existingPayment.id,
          amount_cents: existingExternalCents,
          total_amount_cents: amountCents,
          wallet_applied_cents: existingWalletApplied,
          external_amount_cents: existingExternalCents,
          currency: existingPayment.currency,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // 7. Resolve currency before reading a balance. A missing wallet means zero funds;
    // never create one as a side effect of a balance read.
    const { data: walletRecord, error: walletCurrencyError } = await supabaseAdmin
      .from('patient_wallets')
      .select('currency')
      .eq('patient_id', patient.id)
      .maybeSingle()
    if (walletCurrencyError) {
      return new Response(JSON.stringify({ error: 'wallet_currency_lookup_failed' }), {
        status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    let walletBalance: WalletBalanceRow | null = null
    if (walletRecord?.currency === billingCurrency) {
      const { data: walletRows, error: walletError } = await supabaseAdmin
        .rpc('patient_wallet_get_balance', { p_patient_id: patient.id })
      if (walletError) {
        console.error('[create-appointment-payment] Wallet balance RPC error:', walletError)
        return new Response(JSON.stringify({ error: 'wallet_balance_lookup_failed' }), {
          status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      walletBalance = Array.isArray(walletRows)
        ? (walletRows[0] as WalletBalanceRow | undefined) ?? null
        : (walletRows as WalletBalanceRow | null)
    }
    const availableCreditCents = walletRecord && walletBalance?.currency === billingCurrency
      ? Number(walletBalance.available_credit_cents ?? 0)
      : 0

    // 8. Spend only a wallet whose stored denomination matches the appointment.
    if (walletRecord?.currency === billingCurrency && availableCreditCents >= amountCents) {
      const { data: walletPayRows, error: walletPayError } = await supabaseAdmin
        .rpc('pay_appointment_with_patient_wallet', {
          p_appointment_id: appointmentId,
          p_patient_id: patient.id,
          p_idempotency_key: `patient_wallet_payment:${appointmentId}`,
        })

      if (walletPayError) {
        console.error('[create-appointment-payment] pay_appointment_with_patient_wallet failed:', walletPayError)
        return new Response(
          JSON.stringify({ error: 'Failed to process wallet payment', details: walletPayError.message }),
          {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        )
      }

      const walletPayResult = Array.isArray(walletPayRows)
        ? (walletPayRows[0] as WalletPayResultRow | undefined)
        : (walletPayRows as WalletPayResultRow | null)

      if (walletPayResult?.success && walletPayResult.appointment_payment_id) {
        // Update appointment status to confirmed
        const { error: updateApptError } = await supabaseAdmin
          .from('appointments')
          .update({
            status: 'confirmed',
            updated_at: new Date().toISOString(),
          })
          .eq('id', appointmentId)

        if (updateApptError) {
          console.warn('[create-appointment-payment] Failed to update appointment status to confirmed:', updateApptError)
        }

        return new Response(
          JSON.stringify({
            ok: true,
            status: 'approved',
            payment_source: 'patient_wallet',
            appointment_payment_id: walletPayResult.appointment_payment_id,
          }),
          {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        )
      }

      console.warn('[create-appointment-payment] Wallet payment returned unsuccess:', walletPayResult)
    }

    // 9. Partial wallet balance: atomically reserve available balance in locked_credit_cents
    //    and charge Mercado Pago ONLY for the remaining difference.
    let walletAppliedCents = 0
    let externalAmountCents = amountCents
    let walletReservationId: string | null = null

    const mixedPreview = walletRecord?.currency === billingCurrency && availableCreditCents > 0
      ? computeMixedPaymentQuote({
        totalAmountCents: amountCents,
        availableCreditCents,
        currency: billingCurrency,
        walletCurrency: walletRecord.currency,
      })
      : null

    if (
      mixedPreview?.ok &&
      mixedPreview.mode === 'mixed' &&
      mixedPreview.walletAppliedCents > 0
    ) {
      const { data: reserveData, error: reserveError } = await supabaseAdmin
        .rpc('reserve_patient_wallet_for_payment', {
          p_patient_id: patient.id,
          p_payment_domain: 'appointment',
          p_target_id: appointmentId,
          p_total_amount_cents: amountCents,
          p_currency: billingCurrency,
          p_idempotency_key: `edge_appt_wallet:${appointmentId}`,
          p_ttl_minutes: 30,
        })

      if (reserveError) {
        const msg = String((reserveError as { message?: unknown })?.message ?? '')
        if (msg.includes('billing_currency_conflict')) {
          return new Response(JSON.stringify({ error: 'billing_currency_conflict' }), {
            status: 409,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          })
        }
        // If mixed-wallet RPC is not yet deployed in a test/staging DB, degrade cleanly to full external charge.
        console.warn('[create-appointment-payment] Mixed wallet reserve unavailable, proceeding with full external charge:', msg)
      } else if (reserveData && typeof reserveData === 'object') {
        const resObj = reserveData as Record<string, unknown>
        if (
          resObj.ok === true &&
          resObj.mode === 'mixed' &&
          Number(resObj.wallet_applied_cents ?? 0) > 0 &&
          Number(resObj.external_amount_cents ?? 0) > 0
        ) {
          walletAppliedCents = Number(resObj.wallet_applied_cents)
          externalAmountCents = Number(resObj.external_amount_cents)
          walletReservationId = typeof resObj.reservation_id === 'string' ? resObj.reservation_id : null
        }
      }
    }

    const releaseReservedWallet = async (reason: string) => {
      if (!walletReservationId) return
      try {
        await supabaseAdmin.rpc('release_patient_wallet_reservation', {
          p_reservation_id: walletReservationId,
          p_reason: reason,
        })
      } catch {
        // Best-effort hold release; reservation TTL also auto-releases.
      }
    }

    // 10. Resolve unified market execution path (ADR-0004).
    // - AR (ARS / MLA): HMAC-signed broker on autamedica-companies (empresa.autamedica.com)
    //   using GUEST_TOKEN_SECRET (same path as immediate attention & web appointments).
    // - BR (BRL / MLB): direct Mercado Pago API using MERCADOPAGO_ACCESS_TOKEN_BR.
    const marketExecution = resolveMercadoPagoMarketExecution(billingCurrency)
    if (!marketExecution.ok) {
      await releaseReservedWallet(marketExecution.error)
      return new Response(
        JSON.stringify({
          error: marketExecution.error,
          code: marketExecution.error,
          retryable: false,
        }),
        {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    let mpData: { id: string; init_point: string }

    if (marketExecution.boundary === 'argentina_company_broker_mla') {
      const brokerResult = await createArgentinaBrokerPreference({
        action: 'create_appointment_preference',
        appointmentId,
        patientId: patient.id,
        doctorId: appointment.doctor_id,
        amountMinor: externalAmountCents,
        appointmentType: appointment.type ?? 'consultation',
        returnBaseUrl: DEFAULT_PATIENT_RETURN_ORIGIN,
      })

      if (!brokerResult.ok) {
        await releaseReservedWallet(brokerResult.code ?? 'argentina_appointment_broker_unavailable')
        const isConfigError = brokerResult.code === 'mercadopago_broker_signing_secret_missing'
        const errorCode = isConfigError
          ? 'mercadopago_broker_signing_secret_missing'
          : brokerResult.code === 'argentina_broker_response_invalid'
            ? 'argentina_appointment_broker_response_invalid'
            : 'argentina_appointment_broker_unavailable'
        const errorDetails = brokerResult.brokerErrorCode
          ?? (brokerResult.httpStatus ? `broker_http_${brokerResult.httpStatus}` : errorCode)
        console.error('[create-appointment-payment] Argentina broker checkout failed:', {
          code: errorCode,
          httpStatus: brokerResult.httpStatus ?? null,
          brokerErrorCode: brokerResult.brokerErrorCode ?? null,
        })
        await captureEdgeException(new Error(errorCode), {
          layer: 'edge-runtime',
          surface: 'create-appointment-payment',
          owner: 'billing',
          tags: {
            market: 'AR',
            currency: 'ARS',
            failure_stage: isConfigError ? 'argentina_broker_signature' : 'argentina_broker_http',
            secret_name: marketExecution.secretName,
            broker_http_status: brokerResult.httpStatus ?? null,
            broker_error_code: brokerResult.brokerErrorCode ?? null,
          },
        })
        return new Response(
          JSON.stringify({
            error: errorCode,
            code: errorCode,
            details: errorDetails,
            market: 'AR',
            currency: 'ARS',
            retryable: !isConfigError,
            message: isConfigError
              ? 'El servicio de pagos de Argentina no está disponible por configuración. Tu turno sigue reservado; contactá a soporte con este código.'
              : 'No pudimos conectar con Mercado Pago Argentina en este momento. Tu turno sigue reservado; reintentá en unos instantes.',
          }),
          {
            status: 503,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        )
      }

      mpData = {
        id: brokerResult.id,
        init_point: brokerResult.init_point,
      }
    } else {
      const mpAccessToken = getMercadoPagoMarketToken('BRL')
      if (!mpAccessToken) {
        await releaseReservedWallet('mercadopago_br_token_missing')
        console.error('[create-appointment-payment] Brazil MercadoPago credential is missing:', {
          secretName: marketExecution.secretName,
        })
        await captureEdgeException(new Error('mercadopago_br_token_missing'), {
          layer: 'edge-runtime',
          surface: 'create-appointment-payment',
          owner: 'billing',
          tags: {
            market: 'BR',
            currency: 'BRL',
            failure_stage: 'resolve_market_token',
            secret_name: marketExecution.secretName,
          },
        })
        return new Response(
          JSON.stringify({
            error: 'mercadopago_br_token_missing',
            code: 'mercadopago_br_token_missing',
            market: 'BR',
            currency: 'BRL',
            retryable: false,
            message: 'O serviço de pagamentos do Brasil não está disponível por configuração. Seu agendamento continua reservado.',
          }),
          {
            status: 503,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        )
      }

      const mpPayload = {
        items: [
          {
            title: walletAppliedCents > 0
              ? 'AutaMedica - Consulta medica (diferenca apos saldo)'
              : 'AutaMedica - Consulta medica',
            quantity: 1,
            unit_price: externalAmountCents / 100,
            currency_id: billingCurrency,
          },
        ],
        back_urls: {
          success: `https://www.autamedica.com/patients/appointments?payment=success&appointmentId=${appointmentId}`,
          failure: `https://www.autamedica.com/patients/appointments?payment=failure&appointmentId=${appointmentId}`,
          pending: `https://www.autamedica.com/patients/appointments?payment=pending&appointmentId=${appointmentId}`,
        },
        auto_return: 'approved',
        statement_descriptor: 'AUTAMEDICA',
        external_reference: appointmentId,
        notification_url: `${supabaseUrl}/functions/v1/mobile-payments-webhook?market=BR`,
        metadata: {
          appointment_id: appointmentId,
          patient_id: patient.id,
          doctor_id: appointment.doctor_id,
          ...(walletAppliedCents > 0 ? {
            total_amount_cents: amountCents,
            wallet_credit_cents: walletAppliedCents,
            external_amount_cents: externalAmountCents,
          } : {}),
        },
      }

      const mpResponse = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(mpPayload),
      })

      if (!mpResponse.ok) {
        await releaseReservedWallet('mercadopago_preference_failed')
        const errorText = await mpResponse.text()
        console.error('[create-appointment-payment] MercadoPago API error:', mpResponse.status, errorText)
        return new Response(
          JSON.stringify({
            error: 'Failed to create MercadoPago preference',
            code: 'mercadopago_preference_failed',
            details: errorText,
            market: 'BR',
            currency: 'BRL',
            retryable: true,
          }),
          {
            status: 502,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        )
      }

      mpData = await mpResponse.json() as {
        id: string
        init_point: string
      }
    }

    // 11. Upsert appointment_payments record
    const { error: upsertError } = await supabaseAdmin
      .from('appointment_payments')
      .upsert(
        {
          appointment_id: appointmentId,
          patient_id: patient.id,
          doctor_id: appointment.doctor_id,
          gross_amount: amountCents,
          ...(walletAppliedCents > 0 ? {
            wallet_credit_cents: walletAppliedCents,
            external_amount_cents: externalAmountCents,
            wallet_reservation_id: walletReservationId,
          } : {}),
          currency: billingCurrency,
          status: 'pending',
          provider: 'mercadopago',
          provider_preference_id: mpData.id,
          checkout_url: mpData.init_point,
          idempotency_key: `appointment_payment:${appointmentId}`,
          metadata: {
            appointment_id: appointmentId,
            patient_id: patient.id,
            doctor_id: appointment.doctor_id,
            currency: billingCurrency,
            country_code: marketExecution.market,
            market_boundary: marketExecution.boundary,
            ...(walletAppliedCents > 0 ? {
              wallet_credit_cents: walletAppliedCents,
              external_amount_cents: externalAmountCents,
              wallet_reservation_id: walletReservationId,
              funding_source: 'mixed_wallet_mercadopago',
            } : {}),
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'appointment_id' }
      )

    if (upsertError) {
      await releaseReservedWallet('appointment_payment_upsert_failed')
      console.error('[create-appointment-payment] Failed to upsert payment record:', upsertError)
      return new Response(
        JSON.stringify({ error: 'Failed to save appointment payment', details: upsertError.message }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      )
    }

    // 12. Update appointment status to payment_pending
    const { error: updateApptError } = await supabaseAdmin
      .from('appointments')
      .update({
        status: 'payment_pending',
        updated_at: new Date().toISOString(),
      })
      .eq('id', appointmentId)

    if (updateApptError) {
      console.warn('[create-appointment-payment] Failed to update appointment status to payment_pending:', updateApptError)
    }

    return new Response(
      JSON.stringify({
        ok: true,
        status: 'pending',
        payment_source: walletAppliedCents > 0 ? 'mixed_wallet_mercadopago' : 'mercadopago',
        checkout_url: mpData.init_point,
        preference_id: mpData.id,
        amount_cents: externalAmountCents,
        total_amount_cents: amountCents,
        wallet_applied_cents: walletAppliedCents,
        external_amount_cents: externalAmountCents,
        ...(walletReservationId ? { wallet_reservation_id: walletReservationId } : {}),
        currency: billingCurrency,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  } catch (err) {
    console.error('[create-appointment-payment] Unexpected error:', err)
    const message = err instanceof Error ? err.message : 'Internal server error'
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }
};

if (import.meta.main) {
  Deno.serve(withEdgeSentry('create-appointment-payment', handler));
}
