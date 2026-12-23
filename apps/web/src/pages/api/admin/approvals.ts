import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { extractAdminAuditContext } from '@/lib/admin/audit-context'
import { withAuthRole, isAuthed } from '@/lib/api-auth'
import { badRequest, conflict, forbidden, internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import { refundPharmacyDispatchPayment } from '@/lib/pharmacy/payments/refunds'
import {
  filterAndSortAuthorizations,
  type AuthorizationPriority,
  type AuthorizationQueueStatus,
  type FinanceCountryFilter,
  type FinanceDataScope,
  type RawApprovalRow,
} from '@/lib/admin/finance-coherence'
import { isMissingRelationError } from '@/lib/admin/finance-queries'

export const prerender = false

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

interface ApprovedActionEffect {
  effectStatus: 'executed' | 'not_applicable'
  effectSummary: string
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin'], locals)
  if (!isAuthed(auth)) return auth

  const url = new URL(request.url)
  const rawStatus = (url.searchParams.get('status') ?? 'all').trim().toLowerCase()
  const format = url.searchParams.get('format')
  const domain = url.searchParams.get('domain') ?? 'ALL'
  const rawCountry = (url.searchParams.get('country') ?? 'ALL').trim().toUpperCase()
  const country: FinanceCountryFilter =
    rawCountry === 'AR' || rawCountry === 'BR' || rawCountry === 'UNKNOWN' ? rawCountry : 'ALL'
  const rawPriority = (url.searchParams.get('priority') ?? 'all').trim().toLowerCase()
  const priority: AuthorizationPriority | 'all' =
    rawPriority === 'urgent' || rawPriority === 'high' || rawPriority === 'normal' || rawPriority === 'low'
      ? rawPriority
      : 'all'
  const search = url.searchParams.get('q') ?? ''
  const rawSort = (url.searchParams.get('sort') ?? 'urgency').trim().toLowerCase()
  const sort: 'urgency' | 'oldest' | 'newest' =
    rawSort === 'oldest' || rawSort === 'newest' ? rawSort : 'urgency'
  const rawScope = (url.searchParams.get('dataScope') ?? 'production').trim().toLowerCase()
  const dataScope: FinanceDataScope =
    rawScope === 'qa_only' || rawScope === 'all' ? rawScope : 'production'

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAstroAdminClient(locals.runtime?.env) as any

  // Best-effort sweep to transition overdue pending approvals to EXPIRED in DB.
  try {
    if (typeof db.rpc === 'function') {
      await db.rpc('expire_overdue_admin_approvals')
    }
  } catch {
    // Migration may not be applied yet; in-memory normalizer still classifies expired items accurately.
  }

  let query = db
    .from('admin_approval_decisions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500)

  if (format !== 'queue' && rawStatus === 'pending') {
    query = query.eq('status', 'PENDING_HUMAN_APPROVAL')
  }

  const { data, error } = await query
  if (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error?.message ?? error)
    logger.error('[api/admin/approvals] GET failed', { error, details })
    return internalError('approval_inbox_unavailable', { details })
  }

  const approvals = (data ?? []) as RawApprovalRow[]
  const requestIds = [
    ...new Set(
      approvals
        .map((approval) => approval.payload?.dispatch_request_id)
        .filter((value): value is string => typeof value === 'string'),
    ),
  ]

  if (requestIds.length > 0) {
    const { data: dispatches, error: dispatchError } = await db
      .from('pharmacy_dispatch_requests')
      .select('id, care_country')
      .in('id', requestIds)
    if (dispatchError) return internalError('approval_dispatch_country_unavailable')
    const countryByRequest = new Map<string, string | null>(
      (dispatches ?? []).map((dispatch: { id: string; care_country: string | null }) => [
        dispatch.id,
        dispatch.care_country,
      ]),
    )
    for (const approval of approvals) {
      const requestId = approval.payload?.dispatch_request_id
      if (typeof requestId === 'string') {
        const resolvedCountry = countryByRequest.get(requestId) ?? null
        approval.payload = { ...(approval.payload ?? {}), care_country: resolvedCountry }
        if (!approval.country_code && resolvedCountry) {
          approval.country_code = resolvedCountry
        }
      }
    }
  }

  const actorIds = [
    ...new Set(
      approvals
        .flatMap((row) => [row.assigned_to, row.reviewed_by])
        .filter((value): value is string => typeof value === 'string' && UUID_RE.test(value)),
    ),
  ]
  if (actorIds.length > 0) {
    const { data: actorProfiles } = await db
      .from('profiles')
      .select('user_id, first_name, last_name, email')
      .in('user_id', actorIds)
    const actorNameMap = new Map<string, string>(
      ((actorProfiles ?? []) as Array<Record<string, unknown>>).map((p) => [
        String(p.user_id),
        `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || String(p.email ?? p.user_id),
      ]),
    )
    for (const approval of approvals) {
      if (approval.assigned_to) {
        approval.assigned_to_name = actorNameMap.get(approval.assigned_to) ?? approval.assigned_to
      }
      if (approval.reviewed_by) {
        approval.reviewed_by_name = actorNameMap.get(approval.reviewed_by) ?? approval.reviewed_by
      }
    }
  }

  if (format === 'queue') {
    const validStatuses = new Set<string>(['pending', 'approved', 'rejected', 'expired', 'revoked', 'all'])
    const statusFilter: AuthorizationQueueStatus | 'all' = validStatuses.has(rawStatus)
      ? (rawStatus as AuthorizationQueueStatus | 'all')
      : 'all'

    const { items, counts } = filterAndSortAuthorizations(approvals, {
      status: statusFilter,
      domain,
      country,
      priority,
      search,
      sort,
      dataScope,
    })

    const response = jsonOk({
      items,
      counts,
      filters: {
        status: statusFilter,
        domain,
        country,
        priority,
        search,
        sort,
        dataScope,
      },
    })
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }

  const response = jsonOk(approvals)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

async function executeApprovedAction(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  payload: Record<string, unknown>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  locals: any,
  resolutionAction?: string,
  actorId?: string,
  reviewNotes?: string,
): Promise<ApprovedActionEffect> {
  if (['expired_paid_dispatch', 'cancelled_paid_dispatch'].includes(String(payload.action_type))) {
    const requestId = typeof payload.dispatch_request_id === 'string' ? payload.dispatch_request_id : ''
    const paymentId = typeof payload.payment_id === 'string' ? payload.payment_id : ''
    if (!requestId || !paymentId || !['reopen', 'refund'].includes(resolutionAction ?? '')) {
      throw new Error('dispatch_resolution_required')
    }
    if (payload.action_type === 'cancelled_paid_dispatch' && resolutionAction !== 'refund') {
      throw new Error('cancelled_dispatch_refund_only')
    }
    const { data: payment, error: paymentError } = await db
      .from('pharmacy_dispatch_payments')
      .select('id, status, provider_payment_id, amount_minor')
      .eq('id', paymentId)
      .eq('dispatch_request_id', requestId)
      .maybeSingle()
    if (paymentError) throw paymentError
    if (!payment) throw new Error('expired_dispatch_payment_not_found')

    if (resolutionAction === 'reopen') {
      const { data: dispatchReq, error: requestError } = await db
        .from('pharmacy_dispatch_requests')
        .update({
          status: 'searching',
          search_timeout_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', requestId)
        .eq('status', 'expired')
        .select('id')
        .maybeSingle()
      if (requestError) throw requestError
      if (!dispatchReq) throw new Error('expired_dispatch_request_not_reopenable')
      const { data: matched, error: matchError } = await db.rpc('match_dispatch_doctors', {
        p_dispatch_id: requestId,
      })
      if (matchError || matched?.code === 'DISPATCH_ENGINE_DISABLED') {
        await db
          .from('pharmacy_dispatch_requests')
          .update({
            status: 'expired',
            search_timeout_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', requestId)
          .eq('status', 'searching')
        if (matchError) throw matchError
        throw new Error('dispatch_engine_disabled')
      }
      return {
        effectStatus: 'executed',
        effectSummary: `Despacho ${requestId.slice(0, 8)} reabierto por 15 minutos y enviado al motor de matching.`,
      }
    }

    if (!actorId) throw new Error('expired_dispatch_refund_actor_required')
    await refundPharmacyDispatchPayment(db, locals.runtime?.env, {
      requestId,
      paymentId,
      actorId,
      reason: (reviewNotes ?? '').trim() || 'Reembolso aprobado por administración',
    })
    return {
      effectStatus: 'executed',
      effectSummary: `Reembolso ejecutado para el pago ${paymentId.slice(0, 8)} y despacho ${requestId.slice(0, 8)}.`,
    }
  }

  if (payload.action === 'manual_override_approval') {
    const paymentId = typeof payload.payment_id === 'string' ? payload.payment_id : ''
    const overrideId = typeof payload.override_id === 'string' ? payload.override_id : ''
    const requestedBy = typeof payload.requested_by === 'string' ? payload.requested_by : ''
    const reason = typeof payload.reason === 'string' ? payload.reason : reviewNotes ?? ''
    const evidenceReference =
      typeof payload.evidence_reference === 'string' ? payload.evidence_reference : ''

    if (!paymentId || !reason || !evidenceReference) {
      throw new Error('manual_override_approval_payload_incomplete')
    }
    if (!actorId || (requestedBy && requestedBy === actorId)) {
      throw new Error('dual_approval_requires_distinct_admin')
    }

    const { data: rpcResult, error: rpcError } = await db.rpc(
      'admin_manual_approve_pharmacy_payment',
      {
        p_payment_id: paymentId,
        p_actor_id: actorId,
        p_reason: `${reason} [Dual approval: ${reviewNotes ?? 'approved'}]`.slice(0, 2000),
        p_evidence_reference: evidenceReference,
      },
    )
    if (rpcError) throw rpcError

    const nowIso = new Date().toISOString()
    let ledgerEntryId: string | null = null
    try {
      const amountMinor = Number(payload.amount_minor ?? 0)
      const currency = typeof payload.currency === 'string' ? payload.currency.toUpperCase() : 'BRL'
      if (amountMinor > 0) {
        const { data: ledgerRow } = await db
          .from('payment_ledger_entries')
          .insert({
            idempotency_key: `ledger:manual_override:pharmacy_dispatch:${paymentId}`,
            payment_domain: 'pharmacy_dispatch',
            payment_id: paymentId,
            entry_type: 'adjustment_compensating',
            direction: 'credit',
            amount_cents: amountMinor,
            currency,
            evidence_reference: evidenceReference,
            metadata: {
              reason: 'audited_manual_override',
              requested_by: requestedBy || null,
              approved_by: actorId,
              dual_approval: true,
              override_id: overrideId || null,
            },
          })
          .select('id')
          .maybeSingle()
        ledgerEntryId = ledgerRow?.id ?? null
      }
    } catch (ledgerErr) {
      if (!isMissingRelationError(ledgerErr)) {
        logger.warn('[api/admin/approvals] manual override ledger insert skipped', { ledgerErr })
      }
    }

    if (overrideId) {
      try {
        await db
          .from('financial_manual_overrides')
          .update({
            status: 'applied',
            approved_by: actorId,
            applied_at: nowIso,
            ledger_entry_id: ledgerEntryId,
            after_state: {
              status: rpcResult?.status ?? 'approved',
              provider_payment_id: rpcResult?.provider_payment_id ?? null,
              approved_by: actorId,
              dual_approval_completed: true,
            },
          })
          .eq('id', overrideId)
          .eq('status', 'pending_second_approval')
      } catch (overrideErr) {
        if (!isMissingRelationError(overrideErr)) {
          logger.warn('[api/admin/approvals] financial_manual_overrides update failed', {
            overrideErr,
          })
        }
      }
    }

    return {
      effectStatus: 'executed',
      effectSummary: `Doble aprobación completada: pago ${paymentId.slice(0, 8)} aprobado manualmente y registrado en el libro mayor sin modificar el original.`,
    }
  }

  if (!payload.action) {
    return {
      effectStatus: 'not_applicable',
      effectSummary:
        payload.source === 'openai-governance-engine'
          ? 'Evaluación de gobernanza IA revisada y registrada (no ejecuta mutaciones automáticas).'
          : 'Decisión administrativa registrada en auditoría.',
    }
  }

  if (payload.action === 'growth_agent_job') {
    const jobId = typeof payload.jobId === 'string' ? payload.jobId : ''
    if (!jobId) throw new Error('approval_growth_job_id_missing')
    const { data, error } = await db
      .schema('growth_os')
      .from('agent_jobs')
      .update({ status: 'ready', next_run_at: new Date().toISOString() })
      .eq('id', jobId)
      .eq('status', 'blocked')
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('approval_growth_job_not_releasable')
    return {
      effectStatus: 'executed',
      effectSummary: `Job de crecimiento ${jobId.slice(0, 8)} liberado a estado ready.`,
    }
  }

  if (payload.action === 'mercadopago_refund') {
    const paymentId = typeof payload.paymentId === 'string' ? payload.paymentId : ''
    if (!paymentId) throw new Error('approval_refund_payment_id_missing')
    const { data: payment, error } = await db
      .from('appointment_payments')
      .select('*')
      .eq('id', paymentId)
      .maybeSingle()
    if (error) throw error
    if (!payment) throw new Error('approval_refund_payment_not_found')
    if (payment.status === 'refunded') {
      return {
        effectStatus: 'executed',
        effectSummary: `Pago ${paymentId.slice(0, 8)} ya estaba reembolsado (idempotente).`,
      }
    }
    if (payment.status !== 'approved') throw new Error('approval_refund_payment_not_approved')
    const providerPaymentId =
      payment.provider_payment_id ??
      (payment.metadata as Record<string, unknown> | null)?.provider_payment_id ??
      payload.providerPaymentId
    if (!providerPaymentId) throw new Error('approval_refund_provider_payment_id_missing')
    const token =
      (locals.runtime?.env?.MERCADOPAGO_ACCESS_TOKEN as string | undefined) ??
      getRuntimeEnvValue('MERCADOPAGO_ACCESS_TOKEN')
    if (!token) throw new Error('mercadopago_access_not_configured')
    const response = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(providerPaymentId))}/refunds`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `autamedica-refund-${paymentId}`,
        },
        body: JSON.stringify({}),
      },
    )
    if (!response.ok) throw new Error(`mercadopago_refund_failed_${response.status}`)
    const result = await response.json().catch(() => ({}))
    const metadata = {
      ...((payment.metadata as Record<string, unknown> | null) ?? {}),
      refund_reason: String(payload.reason ?? 'Approved by platform admin'),
      refunded_at: new Date().toISOString(),
      refund_provider: 'mercadopago',
      refund_provider_result: result,
    }
    const { error: updateError } = await db
      .from('appointment_payments')
      .update({
        status: 'refunded',
        refunded_amount_cents: payment.gross_amount,
        metadata,
      })
      .eq('id', paymentId)
      .eq('status', 'approved')
    if (updateError) throw updateError
    const { data: earning } = await db
      .from('doctor_earnings')
      .select('id, status, metadata')
      .eq('appointment_payment_id', paymentId)
      .maybeSingle()
    if (earning) {
      const nextStatus = earning.status === 'paid' ? 'refunded' : 'cancelled'
      const { error: earningError } = await db
        .from('doctor_earnings')
        .update({
          status: nextStatus,
          metadata: {
            ...((earning.metadata as Record<string, unknown> | null) ?? {}),
            previous_status: earning.status,
            cancelled_reason: 'refunded by MercadoPago approval',
          },
        })
        .eq('id', earning.id)
      if (earningError) throw earningError
    }
    return {
      effectStatus: 'executed',
      effectSummary: `Reembolso MercadoPago confirmado para pago ${paymentId.slice(0, 8)} con asientos compensatorios de comisión y honorario.`,
    }
  }

  throw new Error('approval_action_not_supported')
}

async function notifyApprovalRequester(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  decision: Record<string, unknown>,
  outcome: 'REJECTED' | 'REVOKED',
  notes: string,
  actorId: string,
): Promise<string> {
  const notifiedAt = new Date().toISOString()
  const proposedBy = String(decision.proposed_by ?? '')
  const uuidMatch = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.exec(proposedBy)
  const requesterUserId = uuidMatch?.[0] ?? null

  if (requesterUserId) {
    try {
      await db.from('notifications').insert({
        user_id: requesterUserId,
        type: outcome === 'REJECTED' ? 'admin_approval_rejected' : 'admin_approval_revoked',
        title:
          outcome === 'REJECTED'
            ? 'Solicitud de autorización rechazada'
            : 'Autorización administrativa revocada',
        message: `${String(decision.summary ?? '')} · Motivo: ${notes.slice(0, 400)}`,
        metadata: {
          approval_decision_id: decision.id,
          domain: decision.domain,
          outcome,
          reviewed_by: actorId,
        },
      })
    } catch {
      // Best-effort in-app notification; audit trail always records requester notification below.
    }
  }

  return notifiedAt
}

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin'], locals)
  if (!isAuthed(auth)) return auth

  const body = (await request.json().catch(() => null)) as {
    id?: string
    action?: 'decide' | 'assign' | 'revoke'
    decision?: string
    notes?: string
    resolution_action?: string
    assigned_to?: string | null
  } | null

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAstroAdminClient(locals.runtime?.env) as any
  const auditContext = extractAdminAuditContext(request, locals)

  // Action: assign owner in work queue
  if (body?.action === 'assign') {
    if (!body.id) return badRequest('approval_id_required')
    const assignedTo = body.assigned_to === null ? null : (body.assigned_to ?? auth.user.id)
    if (assignedTo !== null && !UUID_RE.test(assignedTo)) {
      return badRequest('valid_assignee_uuid_required')
    }
    const now = new Date().toISOString()
    const { data, error } = await db
      .from('admin_approval_decisions')
      .update({ assigned_to: assignedTo, updated_at: now })
      .eq('id', body.id)
      .select('*')
      .maybeSingle()
    if (error) {
      const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error?.message ?? error)
      return internalError('approval_assignment_failed', { details })
    }
    if (!data) return badRequest('approval_not_found')
    await db.from('audit_logs').insert({
      user_id: auth.user.id,
      action: 'admin_approval_assigned',
      resource_type: 'admin_approval_decisions',
      resource_id: data.id,
      metadata: { ...auditContext, assigned_to: assignedTo },
    })
    return jsonOk(data)
  }

  // Action: revoke a previously approved decision
  if (body?.action === 'revoke') {
    const notes = typeof body.notes === 'string' ? body.notes.trim() : ''
    if (!body.id || notes.length < 4) {
      return badRequest('approval_id_and_revocation_reason_required')
    }
    const { data: existing, error: lookupError } = await db
      .from('admin_approval_decisions')
      .select('*')
      .eq('id', body.id)
      .eq('status', 'APPROVED')
      .maybeSingle()
    if (lookupError) return internalError('approval_decision_lookup_failed')
    if (!existing) return badRequest('approval_not_approved_or_not_found')

    const now = new Date().toISOString()
    const notifiedAt = await notifyApprovalRequester(db, existing, 'REVOKED', notes, auth.user.id)
    const { data, error } = await db
      .from('admin_approval_decisions')
      .update({
        status: 'REVOKED',
        revoked_by: auth.user.id,
        revoked_at: now,
        revoked_reason: notes.slice(0, 2000),
        effect_status: 'revoked',
        effect_summary: `Autorización revocada por administrador: ${notes.slice(0, 500)}`,
        requester_notified_at: notifiedAt,
        requester_notification_note: notes.slice(0, 500),
        updated_at: now,
      })
      .eq('id', body.id)
      .eq('status', 'APPROVED')
      .select('*')
      .maybeSingle()
    if (error) {
      const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error?.message ?? error)
      return internalError('approval_revoke_failed', { details })
    }
    if (!data) return badRequest('approval_not_approved_or_not_found')

    await db.from('audit_logs').insert({
      user_id: auth.user.id,
      action: 'admin_approval_decision_revoked',
      resource_type: 'admin_approval_decisions',
      resource_id: data.id,
      metadata: { ...auditContext, reason: notes.slice(0, 2000), domain: data.domain },
    })
    return jsonOk(data)
  }

  // Default action: decide (APPROVED | REJECTED)
  const notes = typeof body?.notes === 'string' ? body.notes.trim() : ''
  if (!body?.id || !['APPROVED', 'REJECTED'].includes(body.decision ?? '') || notes.length < 4) {
    return badRequest('approval_id_decision_and_review_notes_required')
  }

  const { data: decision, error: lookupError } = await db
    .from('admin_approval_decisions')
    .select('*')
    .eq('id', body.id)
    .eq('status', 'PENDING_HUMAN_APPROVAL')
    .maybeSingle()

  if (lookupError) return internalError('approval_decision_lookup_failed')
  if (!decision) return badRequest('approval_already_reviewed_or_not_found')

  const payload =
    decision.payload && typeof decision.payload === 'object'
      ? (decision.payload as Record<string, unknown>)
      : {}

  // Strict expiry guard: an expired authorization MUST NEVER produce any effect.
  const expiresAt =
    typeof decision.expires_at === 'string'
      ? decision.expires_at
      : typeof payload.expires_at === 'string'
        ? payload.expires_at
        : null
  if (expiresAt && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt) <= Date.now()) {
    const nowIso = new Date().toISOString()
    await db
      .from('admin_approval_decisions')
      .update({
        status: 'EXPIRED',
        effect_status: 'expired_no_effect',
        effect_summary: 'La autorización expiró antes de su revisión y no produjo efecto.',
        updated_at: nowIso,
      })
      .eq('id', body.id)
      .eq('status', 'PENDING_HUMAN_APPROVAL')

    if (payload.action === 'manual_override_approval' && typeof payload.override_id === 'string') {
      try {
        await db
          .from('financial_manual_overrides')
          .update({ status: 'expired' })
          .eq('id', payload.override_id)
          .eq('status', 'pending_second_approval')
      } catch {
        // Ignore if table not yet deployed.
      }
    }

    return conflict('approval_expired_no_effect')
  }

  let effect: ApprovedActionEffect = {
    effectStatus: 'not_applicable',
    effectSummary: 'Solicitud rechazada por administración; solicitante notificado.',
  }
  let requesterNotifiedAt: string | null = null

  try {
    if (body.decision === 'APPROVED') {
      effect = await executeApprovedAction(
        db,
        payload,
        locals,
        body.resolution_action,
        auth.user.id,
        notes,
      )
    } else {
      if (payload.action === 'growth_agent_job' && typeof payload.jobId === 'string') {
        const { error } = await db
          .schema('growth_os')
          .from('agent_jobs')
          .update({ status: 'cancelled' })
          .eq('id', payload.jobId)
          .eq('status', 'blocked')
        if (error) throw error
      } else if (payload.action === 'mercadopago_refund' && typeof payload.paymentId === 'string') {
        const { data: payment, error } = await db
          .from('appointment_payments')
          .select('id, metadata')
          .eq('id', payload.paymentId)
          .maybeSingle()
        if (error) throw error
        if (payment) {
          const { error: updateError } = await db
            .from('appointment_payments')
            .update({
              metadata: {
                ...((payment.metadata as Record<string, unknown> | null) ?? {}),
                refund_review_status: 'rejected',
                refund_review_notes: notes,
              },
            })
            .eq('id', payment.id)
          if (updateError) throw updateError
        }
      } else if (payload.action === 'manual_override_approval' && typeof payload.override_id === 'string') {
        try {
          await db
            .from('financial_manual_overrides')
            .update({ status: 'rejected', approved_by: auth.user.id })
            .eq('id', payload.override_id)
            .eq('status', 'pending_second_approval')
        } catch {
          // Ignore if migration table not yet deployed.
        }
      }

      requesterNotifiedAt = await notifyApprovalRequester(
        db,
        decision,
        'REJECTED',
        notes,
        auth.user.id,
      )
      effect = {
        effectStatus: 'not_applicable',
        effectSummary: `Solicitud rechazada con motivo registrado y notificación enviada al solicitante (${String(decision.proposed_by ?? 'origen')}).`,
      }
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'approval_action_execution_failed'
    if (msg === 'dual_approval_requires_distinct_admin') {
      return forbidden(msg)
    }
    if (msg === 'pharmacy_refund_country_unsupported' || msg === 'dispatch_resolution_required') {
      return badRequest(msg)
    }
    logger.error('[api/admin/approvals] Action execution failed', { error, details: msg })
    return internalError(msg, { details: msg })
  }

  const now = new Date().toISOString()
  const fullUpdate = {
    status: body.decision,
    reviewed_by: auth.user.id,
    reviewed_at: now,
    review_notes: notes.slice(0, 2000),
    effect_status: effect.effectStatus,
    effect_summary: effect.effectSummary.slice(0, 1000),
    effect_executed_at: body.decision === 'APPROVED' ? now : null,
    ...(requesterNotifiedAt
      ? {
          requester_notified_at: requesterNotifiedAt,
          requester_notification_note: notes.slice(0, 500),
        }
      : {}),
    updated_at: now,
  }

  let { data, error } = await db
    .from('admin_approval_decisions')
    .update(fullUpdate)
    .eq('id', body.id)
    .eq('status', 'PENDING_HUMAN_APPROVAL')
    .select('*')
    .maybeSingle()

  // Graceful fallback if additive columns are not yet applied in DB.
  if (error && isMissingRelationError(error)) {
    const retry = await db
      .from('admin_approval_decisions')
      .update({
        status: body.decision,
        reviewed_by: auth.user.id,
        reviewed_at: now,
        review_notes: notes.slice(0, 2000),
        updated_at: now,
      })
      .eq('id', body.id)
      .eq('status', 'PENDING_HUMAN_APPROVAL')
      .select('*')
      .maybeSingle()
    data = retry.data
    error = retry.error
  }

  if (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error?.message ?? error)
    return internalError('approval_decision_update_failed', { details })
  }
  if (!data) return badRequest('approval_already_reviewed_or_not_found')

  const { error: auditError } = await db.from('audit_logs').insert({
    user_id: auth.user.id,
    action: 'admin_approval_decision_reviewed',
    resource_type: 'admin_approval_decisions',
    resource_id: data.id,
    metadata: {
      ...auditContext,
      decision: body.decision,
      notes: notes.slice(0, 2000),
      domain: data.domain,
      effect_status: effect.effectStatus,
      effect_summary: effect.effectSummary,
      requester_notified_at: requesterNotifiedAt,
    },
  })
  if (auditError) return internalError('approval_audit_log_failed')

  return jsonOk({
    ...data,
    effect_status: effect.effectStatus,
    effect_summary: effect.effectSummary,
    requester_notified_at: requesterNotifiedAt,
  })
}
