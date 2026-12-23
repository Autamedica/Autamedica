import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { extractAdminAuditContext } from '@/lib/admin/audit-context'
import { withAuthRole, ADMIN_ROLES, isAuthed } from '@/lib/api-auth'
import { badRequest, forbidden, internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import {
  isManualPilotApprovalEligible,
  resolveManualApprovalResult,
} from '@/lib/payments/manual-payment-governance'
import {
  classifyFinanceTestRecord,
  evaluateManualOverridePolicy,
  normalizeFinanceCountry,
  type FinanceDataScope,
  type OverrideReasonCategory,
} from '@/lib/admin/finance-coherence'
import {
  isMissingRelationError,
  loadOverridePolicies,
} from '@/lib/admin/finance-queries'

export const prerender = false

const VALID_REASON_CATEGORIES = new Set<OverrideReasonCategory>([
  'webhook_delay',
  'manual_pix_receipt',
  'psp_timeout',
  'provider_mismatch',
  'operational_exception',
  'other',
])

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals)
  if (!isAuthed(auth)) return auth
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAstroAdminClient(locals.runtime?.env) as any
  const url = new URL(request.url)

  if (url.searchParams.get('view') === 'commissions') {
    const { data, error } = await db
      .from('commercial_referral_commissions')
      .select(
        'id,dispatch_request_id,dispatch_payment_id,referral_partner_id,amount_minor,currency,status,eligible_at,reversed_at,payment_reference,paid_at',
      )
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) return internalError('pharmacy_commissions_unavailable')
    const partnerIds = [
      ...new Set((data ?? []).map((row: Record<string, unknown>) => row.referral_partner_id).filter(Boolean)),
    ]
    const { data: partners } = partnerIds.length
      ? await db
          .from('commercial_referral_partners')
          .select('id,display_name,code')
          .in('id', partnerIds)
      : { data: [] }
    const partnerById = new Map<string, Record<string, unknown>>(
      ((partners ?? []) as Array<Record<string, unknown>>).map((partner) => [
        String(partner.id),
        partner,
      ]),
    )
    return jsonOk(
      ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        partner_name:
          partnerById.get(String(row.referral_partner_id))?.display_name ??
          partnerById.get(String(row.referral_partner_id))?.code ??
          'Partner',
      })),
    )
  }

  const rawCountry = (url.searchParams.get('country') ?? 'ALL').trim().toUpperCase()
  const rawCurrency = (url.searchParams.get('currency') ?? 'ALL').trim().toUpperCase()
  const rawStatus = (url.searchParams.get('status') ?? '').trim().toLowerCase()
  const rawScope = (url.searchParams.get('dataScope') ?? 'all').trim().toLowerCase()
  const dataScope: FinanceDataScope =
    rawScope === 'production' || rawScope === 'qa_only' ? rawScope : 'all'

  const { data: payments, error } = await db
    .from('pharmacy_dispatch_payments')
    .select(
      'id,dispatch_request_id,amount_minor,currency,provider,status,provider_payment_id,paid_at,created_at,metadata',
    )
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) return internalError('pharmacy_payments_unavailable')

  const ids = ((payments ?? []) as Array<Record<string, unknown>>)
    .map((p) => p.dispatch_request_id)
    .filter(Boolean)
  const { data: requests } = ids.length
    ? await db
        .from('pharmacy_dispatch_requests')
        .select(
          'id,status,care_country,assigned_doctor_id,doctor_fee_brl,doctor_fee_minor,price_brl,price_minor,currency,referral_partner_id',
        )
        .in('id', ids)
    : { data: [] }
  const byId = new Map<string, Record<string, unknown>>(
    ((requests ?? []) as Array<Record<string, unknown>>).map((r) => [String(r.id), r]),
  )
  const doctorIds = [
    ...new Set(
      ((requests ?? []) as Array<Record<string, unknown>>)
        .map((r) => r.assigned_doctor_id)
        .filter(Boolean),
    ),
  ]
  const { data: doctors } = doctorIds.length
    ? await db.from('doctors').select('id,user_id').in('id', doctorIds)
    : { data: [] }
  const doctorById = new Map<string, Record<string, unknown>>(
    ((doctors ?? []) as Array<Record<string, unknown>>).map((d) => [String(d.id), d]),
  )
  const { data: commissionRows, error: commissionError } = ids.length
    ? await db
        .from('commercial_referral_commissions')
        .select('dispatch_request_id,amount_minor,status')
        .in('dispatch_request_id', ids)
    : { data: [], error: null }
  if (commissionError) return internalError('pharmacy_commissions_unavailable')
  const commissionByDispatch = new Map<string, Record<string, unknown>>(
    ((commissionRows ?? []) as Array<Record<string, unknown>>).map((row) => [
      String(row.dispatch_request_id),
      row,
    ]),
  )

  const enriched = ((payments ?? []) as Array<Record<string, unknown>>).map((p) => {
    const req = byId.get(String(p.dispatch_request_id ?? ''))
    const doctor = req?.assigned_doctor_id
      ? doctorById.get(String(req.assigned_doctor_id))
      : null
    const meta = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as Record<
      string,
      unknown
    >
    const doctorFeeMinor =
      typeof req?.doctor_fee_minor === 'number' && Number.isFinite(req.doctor_fee_minor)
        ? req.doctor_fee_minor
        : req?.doctor_fee_brl
          ? Math.round(Number(req.doctor_fee_brl) * 100)
          : null
    const commissionRow = commissionByDispatch.get(String(p.dispatch_request_id ?? ''))
    const commissionMinor =
      commissionRow?.status === 'eligible' || commissionRow?.status === 'paid'
        ? Number(commissionRow.amount_minor ?? 0)
        : 0
    const careCountry = normalizeFinanceCountry(
      typeof req?.care_country === 'string' ? req.care_country : null,
      typeof p.currency === 'string' ? p.currency : null,
    )
    const qa = classifyFinanceTestRecord({
      isTestDataFlag: p.is_test_data === true,
      metadata: meta,
      references: [String(p.provider_payment_id ?? '')],
    })

    const hasReferralPartner = Boolean(req?.referral_partner_id)
    const commissionExplanationEs =
      commissionMinor > 0
        ? `Comisión de canal (${String(commissionRow?.status ?? 'eligible')}) por primera adquisición referida.`
        : !hasReferralPartner
          ? 'Comisión en 0: solicitud directa sin partner referido y comisión porcentual de plataforma desactivada en Farmacia Express.'
          : p.status !== 'approved'
            ? 'Comisión en 0: pago aún no confirmado o revertido.'
            : 'Comisión en 0: no elegible por regla de primera adquisición o decisión comercial vigente.'
    const commissionExplanationPt =
      commissionMinor > 0
        ? `Comissão de canal (${String(commissionRow?.status ?? 'eligible')}) pela primeira aquisição indicada.`
        : !hasReferralPartner
          ? 'Comissão em 0: solicitação direta sem parceiro indicador e comissão percentual da plataforma desativada na Farmácia Express.'
          : p.status !== 'approved'
            ? 'Comissão em 0: pagamento ainda não confirmado ou estornado.'
            : 'Comissão em 0: não elegível pela regra de primeira aquisição ou decisão comercial vigente.'

    return {
      ...p,
      request_id: p.dispatch_request_id,
      care_country: careCountry,
      assigned_doctor_id: req?.assigned_doctor_id ?? null,
      request_status: req?.status ?? null,
      payment_mode: typeof meta.payment_mode === 'string' ? meta.payment_mode : null,
      manual_approval_pending: meta.manual_approval_pending === true,
      doctor_user_id: doctor?.user_id ?? null,
      doctor_fee_minor: doctorFeeMinor,
      jordan_commission_minor: commissionMinor,
      commercial_commission_status: commissionRow?.status ?? null,
      commission_explanation_es: commissionExplanationEs,
      commission_explanation_pt: commissionExplanationPt,
      is_test_data: qa.isTestData,
      manual_override_details: meta.manual_override_by
        ? {
            by: String(meta.manual_override_by),
            at: typeof meta.manual_override_at === 'string' ? meta.manual_override_at : null,
            reason:
              typeof meta.manual_override_reason === 'string'
                ? meta.manual_override_reason
                : null,
            evidence_reference:
              typeof meta.manual_override_evidence_reference === 'string'
                ? meta.manual_override_evidence_reference
                : null,
          }
        : null,
    }
  })

  const filtered = enriched.filter((row) => {
    if (rawCountry !== 'ALL' && row.care_country !== rawCountry) return false
    if (rawCurrency !== 'ALL' && String((row as Record<string, unknown>).currency ?? '').toUpperCase() !== rawCurrency) {
      return false
    }
    if (rawStatus && String((row as Record<string, unknown>).status ?? '').toLowerCase() !== rawStatus) {
      return false
    }
    if (dataScope === 'production' && row.is_test_data) return false
    if (dataScope === 'qa_only' && !row.is_test_data) return false
    return true
  })

  return jsonOk(filtered)
}

export const POST: APIRoute = async ({ request, locals }) => {
  const body = (await request.json().catch(() => null)) as {
    action?: string
    payment_id?: string
    request_id?: string
    commissionId?: string
    paymentReference?: string
    reason?: string
    evidence_reference?: string
    reason_category?: string
  } | null

  // Manual overrides are strictly restricted to admin / platform_admin roles.
  const requiredRoles =
    body?.action === 'manual_approve' ? (['admin', 'platform_admin'] as const) : ADMIN_ROLES
  const auth = await withAuthRole(request, [...requiredRoles], locals)
  if (!isAuthed(auth)) return auth

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAstroAdminClient(locals.runtime?.env) as any

  if (body?.action === 'manual_approve') {
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    const evidenceReference =
      typeof body.evidence_reference === 'string' ? body.evidence_reference.trim() : ''
    const reasonCategory: OverrideReasonCategory =
      typeof body.reason_category === 'string' &&
      VALID_REASON_CATEGORIES.has(body.reason_category as OverrideReasonCategory)
        ? (body.reason_category as OverrideReasonCategory)
        : 'operational_exception'

    if (
      reason.length < 10 ||
      reason.length > 2000 ||
      evidenceReference.length < 4 ||
      evidenceReference.length > 300
    ) {
      return badRequest('manual_override_reason_and_external_evidence_reference_required')
    }

    const paymentId =
      typeof body.payment_id === 'string'
        ? body.payment_id.trim()
        : typeof body.request_id === 'string'
          ? body.request_id.trim()
          : ''
    if (!/^[0-9a-f-]{36}$/i.test(paymentId)) {
      return badRequest('valid_payment_id_or_request_id_required')
    }

    let resolvedPaymentId = paymentId
    if (typeof body.payment_id !== 'string' && typeof body.request_id === 'string') {
      const { data: payment, error: lookupError } = await db
        .from('pharmacy_dispatch_payments')
        .select('id')
        .eq('dispatch_request_id', paymentId)
        .in('status', ['pending', 'pending_payment'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (lookupError) return internalError('pharmacy_payment_lookup_failed')
      if (!payment) return badRequest('pharmacy_payment_not_pending')
      resolvedPaymentId = payment.id
    }

    const { data: candidate, error: candidateError } = await db
      .from('pharmacy_dispatch_payments')
      .select('id,dispatch_request_id,provider,status,amount_minor,currency,provider_payment_id,metadata')
      .eq('id', resolvedPaymentId)
      .maybeSingle()
    if (candidateError) return internalError('pharmacy_payment_lookup_failed')
    if (!candidate) return badRequest('pharmacy_payment_not_found')

    const { data: dispatchRequest, error: requestError } = await db
      .from('pharmacy_dispatch_requests')
      .select('status,care_country')
      .eq('id', candidate.dispatch_request_id)
      .maybeSingle()
    if (requestError) return internalError('pharmacy_dispatch_lookup_failed')

    if (
      !isManualPilotApprovalEligible({
        provider: candidate.provider,
        payment_mode:
          typeof candidate.metadata?.payment_mode === 'string'
            ? candidate.metadata.payment_mode
            : null,
        manual_approval_pending: candidate.metadata?.manual_approval_pending === true,
        status: candidate.status,
        request_status: dispatchRequest?.status ?? null,
      })
    ) {
      return badRequest('pharmacy_payment_not_eligible_for_manual_approval')
    }

    const amountMinor = Number(candidate.amount_minor ?? 0)
    const currency = typeof candidate.currency === 'string' ? candidate.currency.toUpperCase() : 'BRL'
    const careCountry = normalizeFinanceCountry(
      typeof dispatchRequest?.care_country === 'string' ? dispatchRequest.care_country : null,
      currency,
    )

    // withAuthRole already enforced ['admin', 'platform_admin'] against public.profiles.
    // Re-read role from profiles when available to check policy.allowedRoles cleanly.
    let actorRole: string = 'admin'
    if (auth.user?.id && typeof auth.supabase?.from === 'function') {
      const { data: actorProfile } = await auth.supabase
        .from('profiles')
        .select('role')
        .eq('user_id', auth.user.id)
        .maybeSingle()
      if (actorProfile?.role) {
        actorRole = actorProfile.role
      }
    }

    let policies = undefined
    try {
      policies = await loadOverridePolicies(db as unknown as SupabaseClient)
    } catch {
      policies = undefined
    }

    const policyDecision = evaluateManualOverridePolicy({
      actorRole,
      amountMinor,
      currency,
      policies,
    })

    if (!policyDecision.allowed) {
      return forbidden(policyDecision.code)
    }

    const beforeState = {
      status: candidate.status,
      provider: candidate.provider,
      provider_payment_id: candidate.provider_payment_id ?? null,
      amount_minor: amountMinor,
      currency,
      request_status: dispatchRequest?.status ?? null,
    }

    // If amount meets or exceeds dual-approval threshold, queue for a second distinct admin.
    if (policyDecision.requiresDualApproval && amountMinor > 0) {
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      const slaDueAt = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString()
      let overrideId: string | null = null

      const { data: approvalRow, error: approvalError } = await db
        .from('admin_approval_decisions')
        .insert({
          domain: 'money',
          status: 'PENDING_HUMAN_APPROVAL',
          proposed_by: `admin:${auth.user.id}`,
          summary: `Doble aprobación requerida para manual override (${currency} ${(amountMinor / 100).toFixed(2)})`,
          risk_reason: reason,
          impact_scope: `pharmacy_dispatch_payments:${resolvedPaymentId} · ref:${evidenceReference}`,
          object_type: 'manual_override',
          object_id: resolvedPaymentId,
          priority: 'high',
          expires_at: expiresAt,
          sla_due_at: slaDueAt,
          expiry_consequence:
            'Si expira en 24h sin segunda aprobación, el pago permanece pendiente sin alterarse el ledger.',
          country_code: careCountry === 'UNKNOWN' ? null : careCountry,
          currency,
          amount_minor: amountMinor,
          payload: {
            action: 'manual_override_approval',
            payment_id: resolvedPaymentId,
            dispatch_request_id: candidate.dispatch_request_id,
            requested_by: auth.user.id,
            reason,
            reason_category: reasonCategory,
            evidence_reference: evidenceReference,
            amount_minor: amountMinor,
            currency,
            care_country: careCountry === 'UNKNOWN' ? null : careCountry,
            before_state: beforeState,
            after_state: { ...beforeState, status: 'approved', manual_override: true },
            expires_at: expiresAt,
          },
        })
        .select('id')
        .single()

      if (approvalError || !approvalRow) {
        const details =
          approvalError instanceof Error
            ? `${approvalError.name}: ${approvalError.message}`
            : String(approvalError?.message ?? 'dual_approval_creation_failed')
        return internalError('manual_override_dual_approval_creation_failed', { details })
      }

      try {
        const { data: overrideRow } = await db
          .from('financial_manual_overrides')
          .insert({
            target_domain: 'pharmacy_dispatch_payment',
            target_id: resolvedPaymentId,
            approval_decision_id: approvalRow.id,
            country_code: careCountry === 'UNKNOWN' ? null : careCountry,
            currency,
            amount_minor: amountMinor,
            before_state: beforeState,
            after_state: { ...beforeState, status: 'approved', manual_override: true },
            reason_category: reasonCategory,
            reason,
            evidence_reference: evidenceReference,
            requested_by: auth.user.id,
            dual_approval_required: true,
            dual_approval_threshold_minor: policyDecision.thresholdMinor,
            status: 'pending_second_approval',
          })
          .select('id')
          .maybeSingle()
        overrideId = overrideRow?.id ?? null

        if (overrideId) {
          await db
            .from('admin_approval_decisions')
            .update({
              payload: {
                action: 'manual_override_approval',
                override_id: overrideId,
                payment_id: resolvedPaymentId,
                dispatch_request_id: candidate.dispatch_request_id,
                requested_by: auth.user.id,
                reason,
                reason_category: reasonCategory,
                evidence_reference: evidenceReference,
                amount_minor: amountMinor,
                currency,
                care_country: careCountry === 'UNKNOWN' ? null : careCountry,
                before_state: beforeState,
                after_state: { ...beforeState, status: 'approved', manual_override: true },
                expires_at: expiresAt,
              },
            })
            .eq('id', approvalRow.id)
        }
      } catch (err) {
        if (!isMissingRelationError(err)) {
          logger.warn('[api/admin/finance/pharmacy-payments] override registry insert failed', { err })
        }
      }

      return jsonOk(
        {
          success: true,
          dualApprovalRequired: true,
          approvalDecisionId: approvalRow.id,
          overrideId,
          thresholdMinor: policyDecision.thresholdMinor,
          currency,
          beforeState,
          afterState: { ...beforeState, status: 'approved', manual_override: true },
        },
        202,
      )
    }

    const { data, error } = await db.rpc('admin_manual_approve_pharmacy_payment', {
      p_payment_id: resolvedPaymentId,
      p_actor_id: auth.user.id,
      p_reason: reason,
      p_evidence_reference: evidenceReference,
    })
    if (error) {
      const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error?.message ?? error)
      return internalError('pharmacy_manual_approval_failed', { details })
    }
    const approvalResult = resolveManualApprovalResult(data ?? {})

    // Best-effort immutable override + non-destructive ledger adjustment recording.
    if (approvalResult.payment_approved === true || approvalResult.success === true) {
      const afterState = {
        ...beforeState,
        status: approvalResult.status ?? 'approved',
        provider_payment_id: (approvalResult as Record<string, unknown>).provider_payment_id ?? candidate.provider_payment_id ?? `MANUAL_OVERRIDE_${resolvedPaymentId}`,
        manual_override_by: auth.user.id,
      }

      let ledgerEntryId: string | null = null
      try {
        const ledgerQuery = db.from('payment_ledger_entries')
        if (amountMinor > 0 && typeof ledgerQuery?.insert === 'function') {
          const { data: ledgerRow } = await ledgerQuery
            .insert({
              idempotency_key: `ledger:manual_override:pharmacy_dispatch:${resolvedPaymentId}`,
              payment_domain: 'pharmacy_dispatch',
              payment_id: resolvedPaymentId,
              entry_type: 'adjustment_compensating',
              direction: 'credit',
              amount_cents: amountMinor,
              currency,
              evidence_reference: evidenceReference,
              metadata: {
                reason: 'audited_manual_override',
                reason_category: reasonCategory,
                requested_by: auth.user.id,
                approved_by: auth.user.id,
                before_state: beforeState,
                after_state: afterState,
              },
            })
            .select('id')
            .maybeSingle()
          ledgerEntryId = ledgerRow?.id ?? null
        }
      } catch (err) {
        if (!isMissingRelationError(err)) {
          logger.warn('[api/admin/finance/pharmacy-payments] ledger adjustment skipped', { err })
        }
      }

      try {
        const overrideQuery = db.from('financial_manual_overrides')
        if (typeof overrideQuery?.insert === 'function') {
          await overrideQuery.insert({
            target_domain: 'pharmacy_dispatch_payment',
            target_id: resolvedPaymentId,
            ledger_entry_id: ledgerEntryId,
            country_code: careCountry === 'UNKNOWN' ? null : careCountry,
            currency,
            amount_minor: amountMinor,
            before_state: beforeState,
            after_state: afterState,
            reason_category: reasonCategory,
            reason,
            evidence_reference: evidenceReference,
            requested_by: auth.user.id,
            approved_by: auth.user.id,
            dual_approval_required: false,
            dual_approval_threshold_minor: policyDecision.thresholdMinor,
            status: 'applied',
            applied_at: new Date().toISOString(),
          })
        }
      } catch (err) {
        if (!isMissingRelationError(err)) {
          logger.warn('[api/admin/finance/pharmacy-payments] override audit row skipped', { err })
        }
      }
    }

    if (approvalResult.status === 'approved_pending_dispatch_resolution') {
      return jsonOk(approvalResult)
    }
    if (!approvalResult.success) {
      return badRequest(approvalResult.code ?? 'pharmacy_payment_not_eligible_for_manual_approval')
    }
    return jsonOk(approvalResult)
  }

  const commissionId = typeof body?.commissionId === 'string' ? body.commissionId.trim() : ''
  const paymentReference =
    typeof body?.paymentReference === 'string' ? body.paymentReference.trim() : ''
  if (
    !commissionId ||
    !/^[0-9a-f-]{36}$/i.test(commissionId) ||
    !paymentReference ||
    paymentReference.length > 200
  ) {
    return badRequest('commission_id_and_transfer_reference_required')
  }
  const now = new Date().toISOString()
  const { data, error } = await db
    .from('commercial_referral_commissions')
    .update({ status: 'paid', payment_reference: paymentReference, paid_at: now, paid_by: auth.user.id })
    .eq('id', commissionId)
    .eq('status', 'eligible')
    .select('id,status,payment_reference,paid_at,paid_by')
    .maybeSingle()
  if (error) return internalError('pharmacy_commission_settlement_failed')
  if (!data) return badRequest('commission_not_eligible_or_already_settled')
  const auditContext = extractAdminAuditContext(request, locals)
  const { error: auditError } = await db.from('audit_logs').insert({
    user_id: auth.user.id,
    action: 'pharmacy_referral_commission_paid',
    resource_type: 'commercial_referral_commissions',
    resource_id: commissionId,
    metadata: { ...auditContext, payment_reference: paymentReference },
  })
  if (auditError) return internalError('pharmacy_commission_audit_failed')
  return jsonOk(data)
}
