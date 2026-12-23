/**
 * Shared server-side loader for Admin Finance endpoints (Issue #1068).
 * Queries appointment_payments, pharmacy_dispatch_payments, doctor_earnings,
 * commercial_referral_commissions, payment_ledger_entries, financial_commission_rules,
 * financial_manual_overrides, and financial_override_policies cleanly with graceful
 * fallback when additive migration tables are not yet deployed.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import {
  DEFAULT_COMMISSION_RULES,
  DEFAULT_OVERRIDE_POLICIES,
  calculateCommissionBreakdown,
  classifyFinanceTestRecord,
  filterAndSummarizeFinanceRecords,
  normalizeFinanceCountry,
  resolveActiveCommissionRule,
  type CommissionRule,
  type FinanceCountryFilter,
  type FinanceDataScope,
  type FinanceFilterParams,
  type FinanceRecordType,
  type ManualOverrideRecord,
  type OverridePolicy,
  type OverrideReasonCategory,
  type UnifiedFinanceRecord,
} from './finance-coherence'
import { normalizeAdminPeriodPreset, type AdminPeriodPreset } from './operator-context'
import {
  classifyAccountQa,
  isUndefinedColumnError,
} from './country-qa-governance'

export interface ParsedFinanceQuery {
  period: AdminPeriodPreset
  fromDate: string | null
  toDate: string | null
  timeZone: string
  country: FinanceCountryFilter
  currency: string
  status: string
  recordType: FinanceRecordType | 'ALL'
  doctorId: string
  search: string
  dataScope: FinanceDataScope
}

export function parseFinanceQueryParams(
  url: URL,
  fallbackTimeZone = 'America/Argentina/Buenos_Aires',
): ParsedFinanceQuery {
  const period = normalizeAdminPeriodPreset(url.searchParams.get('period'), 'all')
  const fromDate = url.searchParams.get('from')?.trim() || null
  const toDate = url.searchParams.get('to')?.trim() || null
  const timeZone = url.searchParams.get('tz')?.trim() || fallbackTimeZone

  const rawCountry = (url.searchParams.get('country') ?? 'ALL').trim().toUpperCase()
  const country: FinanceCountryFilter =
    rawCountry === 'AR' || rawCountry === 'BR' || rawCountry === 'UNKNOWN' ? rawCountry : 'ALL'

  const rawCurrency = (url.searchParams.get('currency') ?? 'ALL').trim().toUpperCase()
  const currency = rawCurrency && rawCurrency !== 'ALL' ? rawCurrency : 'ALL'

  const status = (url.searchParams.get('status') ?? '').trim().toLowerCase()

  const rawType = (url.searchParams.get('type') ?? 'ALL').trim().toLowerCase()
  const validTypes = new Set<string>([
    'consultation_payment',
    'pharmacy_dispatch_payment',
    'doctor_payout',
    'refund',
    'adjustment',
    'commission',
  ])
  const recordType: FinanceRecordType | 'ALL' = validTypes.has(rawType)
    ? (rawType as FinanceRecordType)
    : 'ALL'

  const doctorId = (url.searchParams.get('doctorId') ?? '').trim()
  const search = (url.searchParams.get('q') ?? '').trim()

  const rawScope = (url.searchParams.get('dataScope') ?? '').trim().toLowerCase()
  const rawQaScope = (url.searchParams.get('qaScope') ?? '').trim().toLowerCase()
  let dataScope: FinanceDataScope = 'production'
  if (rawScope === 'qa_only' || rawScope === 'all' || rawScope === 'production') {
    dataScope = rawScope
  } else if (rawQaScope === 'qa_only' || rawQaScope === 'all') {
    dataScope = rawQaScope
  } else if (rawQaScope === 'real_only') {
    dataScope = 'production'
  }

  return {
    period,
    fromDate,
    toDate,
    timeZone,
    country,
    currency,
    status,
    recordType,
    doctorId,
    search,
    dataScope,
  }
}

export function isMissingRelationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const rec = error as { code?: unknown; message?: unknown }
  const code = typeof rec.code === 'string' ? rec.code : ''
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : ''
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  )
}

export async function loadCommissionRules(db: SupabaseClient): Promise<{
  rules: CommissionRule[]
  source: 'database' | 'default_fallback'
}> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const untyped = db as any
  const { data, error } = await untyped
    .from('financial_commission_rules')
    .select(
      'id, version, country_code, payment_domain, specialty, doctor_id, currency, commission_mode, rate_bps, fixed_minor, recognition_event, reversal_policy, effective_from, effective_to, commercial_decision_reason, commercial_decision_ref',
    )
    .order('effective_from', { ascending: false })
    .limit(200)

  if (error) {
    if (isMissingRelationError(error)) {
      return { rules: [...DEFAULT_COMMISSION_RULES], source: 'default_fallback' }
    }
    logger.warn('[finance-queries] financial_commission_rules query failed; using baseline fallback', {
      error,
    })
    return { rules: [...DEFAULT_COMMISSION_RULES], source: 'default_fallback' }
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>
  if (rows.length === 0) {
    return { rules: [...DEFAULT_COMMISSION_RULES], source: 'default_fallback' }
  }

  const rules: CommissionRule[] = rows.map((r) => ({
    id: String(r.id),
    version: Number(r.version ?? 1),
    countryCode:
      r.country_code === 'AR' || r.country_code === 'BR' ? r.country_code : 'ALL',
    paymentDomain:
      r.payment_domain === 'pharmacy_dispatch' ? 'pharmacy_dispatch' : 'appointment',
    specialty: typeof r.specialty === 'string' ? r.specialty : null,
    doctorId: typeof r.doctor_id === 'string' ? r.doctor_id : null,
    currency: String(r.currency ?? 'BRL').toUpperCase(),
    commissionMode:
      r.commission_mode === 'fixed_minor' || r.commission_mode === 'disabled'
        ? r.commission_mode
        : 'percentage_bps',
    rateBps: Number(r.rate_bps ?? 0),
    fixedMinor: Number(r.fixed_minor ?? 0),
    recognitionEvent:
      r.recognition_event === 'booking' || r.recognition_event === 'appointment_completed'
        ? r.recognition_event
        : 'payment_confirmed',
    reversalPolicy:
      r.reversal_policy === 'proportional_adjustment'
        ? 'proportional_adjustment'
        : 'full_reversal_entry',
    effectiveFrom: String(r.effective_from ?? '2026-01-01T00:00:00Z'),
    effectiveTo: typeof r.effective_to === 'string' ? r.effective_to : null,
    commercialDecisionReason: String(r.commercial_decision_reason ?? ''),
    commercialDecisionRef:
      typeof r.commercial_decision_ref === 'string' ? r.commercial_decision_ref : null,
  }))

  return { rules, source: 'database' }
}

export async function loadOverridePolicies(
  db: SupabaseClient,
): Promise<Record<string, OverridePolicy>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const untyped = db as any
  const { data, error } = await untyped
    .from('financial_override_policies')
    .select('currency, dual_approval_threshold_minor, allowed_roles')

  const policies: Record<string, OverridePolicy> = {}
  for (const [key, value] of Object.entries(DEFAULT_OVERRIDE_POLICIES)) {
    policies[key] = { ...value, allowedRoles: [...value.allowedRoles] }
  }

  if (error || !Array.isArray(data)) {
    return policies
  }

  for (const row of data as Array<Record<string, unknown>>) {
    const currency = String(row.currency ?? '').trim().toUpperCase()
    if (!currency) continue
    policies[currency] = {
      currency,
      dualApprovalThresholdMinor: Number(row.dual_approval_threshold_minor ?? 20_000),
      allowedRoles: Array.isArray(row.allowed_roles)
        ? row.allowed_roles.map((r) => String(r))
        : ['admin', 'platform_admin'],
    }
  }
  return policies
}

export async function loadManualOverrideRecords(
  db: SupabaseClient,
): Promise<{ records: ManualOverrideRecord[]; source: 'database' | 'legacy_fallback' }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const untyped = db as any

  const { data, error } = await untyped
    .from('financial_manual_overrides')
    .select(
      'id, target_domain, target_id, approval_decision_id, ledger_entry_id, country_code, currency, amount_minor, before_state, after_state, reason_category, reason, evidence_reference, requested_by, approved_by, dual_approval_required, dual_approval_threshold_minor, status, is_test_data, created_at, applied_at',
    )
    .order('created_at', { ascending: false })
    .limit(500)

  if (!error && Array.isArray(data)) {
    const actorIds = [
      ...new Set(
        data
          .flatMap((row: Record<string, unknown>) => [row.requested_by, row.approved_by])
          .filter((v): v is string => typeof v === 'string' && v.length > 0),
      ),
    ]
    const { data: profiles } = actorIds.length
      ? await untyped
          .from('profiles')
          .select('user_id, first_name, last_name, email')
          .in('user_id', actorIds)
      : { data: [] }

    const profileMap = new Map<string, string>(
      ((profiles ?? []) as Array<Record<string, unknown>>).map((p) => [
        String(p.user_id),
        `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || String(p.email ?? p.user_id),
      ]),
    )

    const records: ManualOverrideRecord[] = data.map((row: Record<string, unknown>) => ({
      id: String(row.id),
      targetDomain: String(row.target_domain ?? 'pharmacy_dispatch_payment'),
      targetId: String(row.target_id),
      approvalDecisionId:
        typeof row.approval_decision_id === 'string' ? row.approval_decision_id : null,
      ledgerEntryId: typeof row.ledger_entry_id === 'string' ? row.ledger_entry_id : null,
      countryCode: normalizeFinanceCountry(
        typeof row.country_code === 'string' ? row.country_code : null,
        typeof row.currency === 'string' ? row.currency : null,
      ),
      currency: String(row.currency ?? 'BRL').toUpperCase(),
      amountMinor: Number(row.amount_minor ?? 0),
      beforeState:
        row.before_state && typeof row.before_state === 'object'
          ? (row.before_state as Record<string, unknown>)
          : {},
      afterState:
        row.after_state && typeof row.after_state === 'object'
          ? (row.after_state as Record<string, unknown>)
          : {},
      reasonCategory: (typeof row.reason_category === 'string'
        ? row.reason_category
        : 'operational_exception') as OverrideReasonCategory,
      reason: String(row.reason ?? ''),
      evidenceReference: String(row.evidence_reference ?? ''),
      requestedBy: String(row.requested_by),
      requestedByName: profileMap.get(String(row.requested_by)) ?? null,
      approvedBy: typeof row.approved_by === 'string' ? row.approved_by : null,
      approvedByName:
        typeof row.approved_by === 'string' ? (profileMap.get(row.approved_by) ?? null) : null,
      dualApprovalRequired: row.dual_approval_required === true,
      dualApprovalThresholdMinor:
        typeof row.dual_approval_threshold_minor === 'number'
          ? row.dual_approval_threshold_minor
          : null,
      status:
        row.status === 'pending_second_approval' ||
        row.status === 'rejected' ||
        row.status === 'expired'
          ? row.status
          : 'applied',
      isTestData: row.is_test_data === true,
      createdAt: String(row.created_at),
      appliedAt: typeof row.applied_at === 'string' ? row.applied_at : null,
    }))

    return { records, source: 'database' }
  }

  // Fallback before SQL migration: reconstruct from pharmacy_dispatch_payments metadata.
  const { data: pharmacyRows } = await untyped
    .from('pharmacy_dispatch_payments')
    .select('id, dispatch_request_id, amount_minor, currency, status, provider, provider_payment_id, paid_at, created_at, metadata')
    .order('created_at', { ascending: false })
    .limit(500)

  const overridden = ((pharmacyRows ?? []) as Array<Record<string, unknown>>).filter((p) => {
    const meta = (p.metadata ?? {}) as Record<string, unknown>
    return (
      Boolean(meta.manual_override_by) ||
      String(p.provider_payment_id ?? '').startsWith('MANUAL_OVERRIDE_')
    )
  })

  const actorIds = [
    ...new Set(
      overridden
        .map((p) => ((p.metadata ?? {}) as Record<string, unknown>).manual_override_by)
        .filter((v): v is string => typeof v === 'string' && v.length > 0),
    ),
  ]
  const { data: profiles } = actorIds.length
    ? await untyped
        .from('profiles')
        .select('user_id, first_name, last_name, email')
        .in('user_id', actorIds)
    : { data: [] }

  const profileMap = new Map<string, string>(
    ((profiles ?? []) as Array<Record<string, unknown>>).map((p) => [
      String(p.user_id),
      `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || String(p.email ?? p.user_id),
    ]),
  )

  const fallbackRecords: ManualOverrideRecord[] = overridden.map((p) => {
    const meta = (p.metadata ?? {}) as Record<string, unknown>
    const actorId = typeof meta.manual_override_by === 'string' ? meta.manual_override_by : 'unknown'
    const qa = classifyFinanceTestRecord({
      metadata: meta,
      references: [String(p.provider_payment_id ?? ''), String(meta.manual_override_evidence_reference ?? '')],
    })
    return {
      id: `legacy-override-${String(p.id)}`,
      targetDomain: 'pharmacy_dispatch_payment',
      targetId: String(p.id),
      approvalDecisionId: null,
      ledgerEntryId: null,
      countryCode: normalizeFinanceCountry(null, String(p.currency ?? '')),
      currency: String(p.currency ?? 'BRL').toUpperCase(),
      amountMinor: Number(p.amount_minor ?? 0),
      beforeState: { status: 'pending', provider_payment_id: null },
      afterState: { status: String(p.status ?? 'approved'), provider_payment_id: p.provider_payment_id ?? null },
      reasonCategory: 'operational_exception',
      reason: String(meta.manual_override_reason ?? 'Manual override registrado en metadata'),
      evidenceReference: String(meta.manual_override_evidence_reference ?? p.provider_payment_id ?? 'N/A'),
      requestedBy: actorId,
      requestedByName: profileMap.get(actorId) ?? null,
      approvedBy: actorId,
      approvedByName: profileMap.get(actorId) ?? null,
      dualApprovalRequired: false,
      dualApprovalThresholdMinor: null,
      status: 'applied',
      isTestData: qa.isTestData,
      createdAt: String(meta.manual_override_at ?? p.paid_at ?? p.created_at),
      appliedAt: String(meta.manual_override_at ?? p.paid_at ?? p.created_at),
    }
  })

  return { records: fallbackRecords, source: 'legacy_fallback' }
}

export async function loadUnifiedFinanceDataset(
  db: SupabaseClient,
  filterParams: FinanceFilterParams = {},
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const untyped = db as any

  const [
    rulesBundle,
    appointmentPaymentsRes,
    pharmacyPaymentsRes,
    doctorEarningsRes,
    referralCommissionsRes,
    ledgerEntriesRes,
  ] = await Promise.all([
    loadCommissionRules(db),
    untyped
      .from('appointment_payments')
      .select(
        'id, appointment_id, patient_id, doctor_id, gross_amount, currency, status, provider, provider_payment_id, provider_fee_cents, refunded_amount_cents, metadata, paid_at, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(1000),
    untyped
      .from('pharmacy_dispatch_payments')
      .select(
        'id, dispatch_request_id, amount_minor, currency, provider, status, provider_payment_id, provider_fee_minor, paid_at, created_at, metadata',
      )
      .order('created_at', { ascending: false })
      .limit(1000),
    untyped
      .from('doctor_earnings')
      .select(
        'id, appointment_payment_id, dispatch_request_id, doctor_id, gross_amount, net_amount, platform_fee_amount, processor_fee_amount, currency, status, paid_at, metadata',
      )
      .order('created_at', { ascending: false })
      .limit(1500),
    untyped
      .from('commercial_referral_commissions')
      .select('id, dispatch_request_id, dispatch_payment_id, amount_minor, currency, status, eligible_at, paid_at')
      .order('created_at', { ascending: false })
      .limit(1000),
    untyped
      .from('payment_ledger_entries')
      .select('id, payment_domain, payment_id, entry_type, amount_cents, currency')
      .limit(5000),
  ])

  if (appointmentPaymentsRes.error) throw appointmentPaymentsRes.error
  if (pharmacyPaymentsRes.error) throw pharmacyPaymentsRes.error
  if (doctorEarningsRes.error) throw doctorEarningsRes.error
  if (referralCommissionsRes.error) throw referralCommissionsRes.error

  const appointmentPayments = (appointmentPaymentsRes.data ?? []) as Array<Record<string, unknown>>
  const pharmacyPayments = (pharmacyPaymentsRes.data ?? []) as Array<Record<string, unknown>>
  const doctorEarnings = (doctorEarningsRes.data ?? []) as Array<Record<string, unknown>>
  const referralCommissions = (referralCommissionsRes.data ?? []) as Array<Record<string, unknown>>
  const ledgerEntries = (
    ledgerEntriesRes.error && isMissingRelationError(ledgerEntriesRes.error)
      ? []
      : (ledgerEntriesRes.data ?? [])
  ) as Array<Record<string, unknown>>

  const dispatchRequestIds = [
    ...new Set(pharmacyPayments.map((p) => String(p.dispatch_request_id ?? '')).filter(Boolean)),
  ]
  const { data: dispatchRequestsData, error: dispatchErr } = dispatchRequestIds.length
    ? await untyped
        .from('pharmacy_dispatch_requests')
        .select('id, patient_id, assigned_doctor_id, care_country, status, doctor_fee_minor, doctor_fee_brl, referral_partner_id, patient_name')
        .in('id', dispatchRequestIds)
    : { data: [], error: null }
  if (dispatchErr) throw dispatchErr

  const dispatchRequests = (dispatchRequestsData ?? []) as Array<Record<string, unknown>>
  const dispatchById = new Map<string, Record<string, unknown>>(
    dispatchRequests.map((r) => [String(r.id), r]),
  )

  const patientIds = [
    ...new Set([
      ...appointmentPayments.map((p) => String(p.patient_id ?? '')).filter(Boolean),
      ...dispatchRequests.map((r) => String(r.patient_id ?? '')).filter(Boolean),
    ]),
  ]
  const doctorIds = [
    ...new Set([
      ...appointmentPayments.map((p) => String(p.doctor_id ?? '')).filter(Boolean),
      ...dispatchRequests.map((r) => String(r.assigned_doctor_id ?? '')).filter(Boolean),
    ]),
  ]

  const [{ data: patientsRows }, { data: doctorsRows }] = await Promise.all([
    patientIds.length
      ? untyped.from('patients').select('id, user_id, care_country').in('id', patientIds)
      : Promise.resolve({ data: [] }),
    doctorIds.length
      ? untyped
          .from('doctors')
          .select('id, user_id, care_country, refeps_id, license_number, payout_cbu, payout_alias')
          .in('id', doctorIds)
      : Promise.resolve({ data: [] }),
  ])

  const patientById = new Map<string, Record<string, unknown>>(
    ((patientsRows ?? []) as Array<Record<string, unknown>>).map((row) => [String(row.id), row]),
  )
  const doctorById = new Map<string, Record<string, unknown>>(
    ((doctorsRows ?? []) as Array<Record<string, unknown>>).map((row) => [String(row.id), row]),
  )

  const userIds = [
    ...new Set([
      ...((patientsRows ?? []) as Array<Record<string, unknown>>)
        .map((r) => String(r.user_id ?? ''))
        .filter(Boolean),
      ...((doctorsRows ?? []) as Array<Record<string, unknown>>)
        .map((r) => String(r.user_id ?? ''))
        .filter(Boolean),
    ]),
  ]

  let profilesRows: Array<Record<string, unknown>> = []
  if (userIds.length) {
    const withQa = await untyped
      .from('profiles')
      .select('user_id, first_name, last_name, email, is_qa, qa_marked_at')
      .in('user_id', userIds)
    if (withQa.error && isUndefinedColumnError(withQa.error)) {
      const legacyProfiles = await untyped
        .from('profiles')
        .select('user_id, first_name, last_name, email')
        .in('user_id', userIds)
      profilesRows = (legacyProfiles.data ?? []) as Array<Record<string, unknown>>
    } else {
      profilesRows = (withQa.data ?? []) as Array<Record<string, unknown>>
    }
  }

  const profileByUserId = new Map<string, Record<string, unknown>>(
    profilesRows.map((row) => [String(row.user_id), row]),
  )

  const earningByAppointmentPaymentId = new Map<string, Record<string, unknown>>()
  const earningByDispatchRequestId = new Map<string, Record<string, unknown>>()
  for (const earn of doctorEarnings) {
    if (typeof earn.appointment_payment_id === 'string') {
      earningByAppointmentPaymentId.set(earn.appointment_payment_id, earn)
    }
    if (typeof earn.dispatch_request_id === 'string') {
      earningByDispatchRequestId.set(earn.dispatch_request_id, earn)
    }
  }

  const commissionByDispatchId = new Map<string, Record<string, unknown>>()
  for (const c of referralCommissions) {
    if (typeof c.dispatch_request_id === 'string') {
      commissionByDispatchId.set(c.dispatch_request_id, c)
    }
  }

  const ledgerCountByPaymentKey = new Map<string, number>()
  for (const entry of ledgerEntries) {
    const key = `${String(entry.payment_domain ?? '')}:${String(entry.payment_id ?? '')}`
    ledgerCountByPaymentKey.set(key, (ledgerCountByPaymentKey.get(key) ?? 0) + 1)
  }

  const unified: UnifiedFinanceRecord[] = []

  // 1. Appointment payments
  for (const p of appointmentPayments) {
    const id = String(p.id)
    const meta = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as Record<string, unknown>
    const pat = p.patient_id ? patientById.get(String(p.patient_id)) : undefined
    const doc = p.doctor_id ? doctorById.get(String(p.doctor_id)) : undefined
    const patProfile = pat?.user_id ? profileByUserId.get(String(pat.user_id)) : undefined
    const docProfile = doc?.user_id ? profileByUserId.get(String(doc.user_id)) : undefined
    const earn = earningByAppointmentPaymentId.get(id)

    const currency = String(p.currency ?? 'BRL').toUpperCase()
    const country = normalizeFinanceCountry(
      (typeof meta.country_code === 'string' ? meta.country_code : null) ??
        (typeof pat?.care_country === 'string' ? pat.care_country : null) ??
        (typeof doc?.care_country === 'string' ? doc.care_country : null),
      currency,
    )

    const patientName = patProfile
      ? `${patProfile.first_name ?? ''} ${patProfile.last_name ?? ''}`.trim() || 'Paciente'
      : 'Paciente'
    const doctorName = docProfile
      ? `${docProfile.first_name ?? ''} ${docProfile.last_name ?? ''}`.trim() || 'Médico'
      : 'Médico'

    const patAccountQa = classifyAccountQa({
      isQaFlag: typeof patProfile?.is_qa === 'boolean' ? patProfile.is_qa : null,
      qaMarkedAt: typeof patProfile?.qa_marked_at === 'string' ? patProfile.qa_marked_at : null,
      email: typeof patProfile?.email === 'string' ? patProfile.email : null,
    })
    const docAccountQa = classifyAccountQa({
      isQaFlag: typeof docProfile?.is_qa === 'boolean' ? docProfile.is_qa : null,
      qaMarkedAt: typeof docProfile?.qa_marked_at === 'string' ? docProfile.qa_marked_at : null,
      email: typeof docProfile?.email === 'string' ? docProfile.email : null,
      refepsId: typeof doc?.refeps_id === 'string' ? doc.refeps_id : null,
      licenseNumber: typeof doc?.license_number === 'string' ? doc.license_number : null,
    })

    const qa = classifyFinanceTestRecord({
      isTestDataFlag: p.is_test_data === true || patAccountQa.isQa || docAccountQa.isQa,
      metadata: meta,
      emails: [String(patProfile?.email ?? ''), String(docProfile?.email ?? '')],
      references: [String(p.provider_payment_id ?? '')],
      names: [patientName, doctorName],
    })
    const combinedQaReasons = [
      ...new Set([
        ...qa.reasons,
        ...(patAccountQa.signal ? [patAccountQa.signal] : []),
        ...(docAccountQa.signal ? [docAccountQa.signal] : []),
      ]),
    ]

    const activeRule = resolveActiveCommissionRule(rulesBundle.rules, {
      paymentDomain: 'appointment',
      countryCode: country,
      doctorId: doc ? String(doc.id) : null,
      atIso: String(p.paid_at ?? p.created_at),
    })

    const breakdown = calculateCommissionBreakdown({
      grossMinor: Number(p.gross_amount ?? 0),
      currency,
      paymentStatus: String(p.status ?? 'pending'),
      processorFeeMinor: Number(earn?.processor_fee_amount ?? p.provider_fee_cents ?? 0),
      isTestData: qa.isTestData,
      rule: activeRule,
    })

    const platformCommissionMinor =
      earn && typeof earn.platform_fee_amount === 'number'
        ? earn.platform_fee_amount
        : breakdown.platformCommissionMinor
    const doctorNetMinor =
      earn && typeof earn.net_amount === 'number' ? earn.net_amount : breakdown.doctorNetMinor
    const processorFeeMinor =
      earn && typeof earn.processor_fee_amount === 'number'
        ? earn.processor_fee_amount
        : breakdown.processorFeeMinor

    const ledgerCount = ledgerCountByPaymentKey.get(`appointment:${id}`) ?? 0
    const status = String(p.status ?? 'pending')
    const recordType: FinanceRecordType =
      status === 'refunded' || status === 'partially_refunded' || status === 'charged_back'
        ? 'refund'
        : 'consultation_payment'

    unified.push({
      id,
      recordType,
      domain: 'appointment',
      status,
      currency,
      country,
      createdAt: String(p.created_at),
      paidAt: typeof p.paid_at === 'string' ? p.paid_at : null,
      grossAmountMinor: Number(p.gross_amount ?? 0),
      platformCommissionMinor,
      partnerCommissionMinor: 0,
      processorFeeMinor,
      doctorNetMinor,
      settlementStatus: earn ? String(earn.status ?? 'pending') : null,
      provider: String(p.provider ?? 'mercadopago'),
      providerPaymentId: typeof p.provider_payment_id === 'string' ? p.provider_payment_id : null,
      originId: String(p.appointment_id ?? id),
      appointmentId: typeof p.appointment_id === 'string' ? p.appointment_id : null,
      dispatchRequestId: null,
      patient: {
        id: String(pat?.id ?? p.patient_id ?? ''),
        name: patientName,
        email: String(patProfile?.email ?? ''),
      },
      doctor: {
        id: String(doc?.id ?? p.doctor_id ?? ''),
        name: doctorName,
        email: String(docProfile?.email ?? ''),
        cbu: typeof doc?.payout_cbu === 'string' ? doc.payout_cbu : null,
        alias: typeof doc?.payout_alias === 'string' ? doc.payout_alias : null,
      },
      earningId: earn ? String(earn.id) : null,
      hasManualOverride: Boolean(meta.manual_override_by),
      manualOverrideBy: typeof meta.manual_override_by === 'string' ? meta.manual_override_by : null,
      manualOverrideReason:
        typeof meta.manual_override_reason === 'string' ? meta.manual_override_reason : null,
      manualOverrideEvidenceRef:
        typeof meta.manual_override_evidence_reference === 'string'
          ? meta.manual_override_evidence_reference
          : null,
      commissionRuleId: breakdown.ruleId,
      commissionRuleVersion: breakdown.ruleVersion,
      commissionExplanationEs: breakdown.explanationEs,
      commissionExplanationPt: breakdown.explanationPt,
      isTestData: qa.isTestData,
      testDataReasons: combinedQaReasons,
      reconciledWithLedger: status !== 'approved' || ledgerCount > 0 || ledgerEntries.length === 0,
      ledgerEntryCount: ledgerCount,
      metadata: meta,
    })
  }

  // 2. Pharmacy dispatch payments
  for (const p of pharmacyPayments) {
    const id = String(p.id)
    const dispatchId = String(p.dispatch_request_id ?? '')
    const req = dispatchId ? dispatchById.get(dispatchId) : undefined
    const meta = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as Record<string, unknown>
    const pat = req?.patient_id ? patientById.get(String(req.patient_id)) : undefined
    const doc = req?.assigned_doctor_id ? doctorById.get(String(req.assigned_doctor_id)) : undefined
    const patProfile = pat?.user_id ? profileByUserId.get(String(pat.user_id)) : undefined
    const docProfile = doc?.user_id ? profileByUserId.get(String(doc.user_id)) : undefined
    const earn = dispatchId ? earningByDispatchRequestId.get(dispatchId) : undefined
    const refComm = dispatchId ? commissionByDispatchId.get(dispatchId) : undefined

    const currency = String(p.currency ?? 'BRL').toUpperCase()
    const country = normalizeFinanceCountry(
      (typeof req?.care_country === 'string' ? req.care_country : null) ??
        (typeof meta.care_country === 'string' ? meta.care_country : null),
      currency,
    )

    const patientName =
      (patProfile ? `${patProfile.first_name ?? ''} ${patProfile.last_name ?? ''}`.trim() : '') ||
      (typeof req?.patient_name === 'string' && req.patient_name.trim() ? req.patient_name.trim() : 'Paciente Express')
    const doctorName = docProfile
      ? `${docProfile.first_name ?? ''} ${docProfile.last_name ?? ''}`.trim() || 'Médico'
      : req?.assigned_doctor_id
        ? 'Médico asignado'
        : 'Sin asignar'

    const patAccountQa = classifyAccountQa({
      isQaFlag: typeof patProfile?.is_qa === 'boolean' ? patProfile.is_qa : null,
      qaMarkedAt: typeof patProfile?.qa_marked_at === 'string' ? patProfile.qa_marked_at : null,
      email: typeof patProfile?.email === 'string' ? patProfile.email : null,
    })
    const docAccountQa = classifyAccountQa({
      isQaFlag: typeof docProfile?.is_qa === 'boolean' ? docProfile.is_qa : null,
      qaMarkedAt: typeof docProfile?.qa_marked_at === 'string' ? docProfile.qa_marked_at : null,
      email: typeof docProfile?.email === 'string' ? docProfile.email : null,
      refepsId: typeof doc?.refeps_id === 'string' ? doc.refeps_id : null,
      licenseNumber: typeof doc?.license_number === 'string' ? doc.license_number : null,
    })

    const qa = classifyFinanceTestRecord({
      isTestDataFlag: p.is_test_data === true || patAccountQa.isQa || docAccountQa.isQa,
      metadata: meta,
      emails: [String(patProfile?.email ?? ''), String(docProfile?.email ?? '')],
      references: [String(p.provider_payment_id ?? ''), String(meta.manual_override_evidence_reference ?? '')],
      names: [patientName, doctorName],
    })
    const combinedQaReasons = [
      ...new Set([
        ...qa.reasons,
        ...(patAccountQa.signal ? [patAccountQa.signal] : []),
        ...(docAccountQa.signal ? [docAccountQa.signal] : []),
      ]),
    ]

    const partnerCommMinor =
      refComm && (refComm.status === 'eligible' || refComm.status === 'paid')
        ? Number(refComm.amount_minor ?? 0)
        : 0

    const doctorFeeMinor =
      earn && typeof earn.net_amount === 'number'
        ? earn.net_amount
        : typeof req?.doctor_fee_minor === 'number'
          ? req.doctor_fee_minor
          : typeof req?.doctor_fee_brl === 'number'
            ? Math.round(req.doctor_fee_brl * 100)
            : 0

    const activeRule = resolveActiveCommissionRule(rulesBundle.rules, {
      paymentDomain: 'pharmacy_dispatch',
      countryCode: country,
      doctorId: doc ? String(doc.id) : null,
      atIso: String(p.paid_at ?? p.created_at),
    })

    const breakdown = calculateCommissionBreakdown({
      grossMinor: Number(p.amount_minor ?? 0),
      currency,
      paymentStatus: String(p.status ?? 'pending'),
      processorFeeMinor: Number(p.provider_fee_minor ?? 0),
      partnerCommissionMinor: partnerCommMinor,
      doctorFeeOverrideMinor: doctorFeeMinor,
      isTestData: qa.isTestData,
      rule: activeRule,
    })

    const hasManualOverride =
      Boolean(meta.manual_override_by) ||
      String(p.provider_payment_id ?? '').startsWith('MANUAL_OVERRIDE_')
    const status = String(p.status ?? 'pending')
    const recordType: FinanceRecordType =
      status === 'refunded' || status === 'partially_refunded' || status === 'charged_back'
        ? 'refund'
        : hasManualOverride
          ? 'adjustment'
          : 'pharmacy_dispatch_payment'

    const ledgerCount = ledgerCountByPaymentKey.get(`pharmacy_dispatch:${id}`) ?? 0

    unified.push({
      id,
      recordType,
      domain: 'pharmacy_dispatch',
      status,
      currency,
      country,
      createdAt: String(p.created_at),
      paidAt: typeof p.paid_at === 'string' ? p.paid_at : null,
      grossAmountMinor: Number(p.amount_minor ?? 0),
      platformCommissionMinor: breakdown.platformCommissionMinor,
      partnerCommissionMinor: partnerCommMinor,
      processorFeeMinor: Number(p.provider_fee_minor ?? 0),
      doctorNetMinor: doctorFeeMinor,
      settlementStatus: earn ? String(earn.status ?? 'pending') : null,
      provider: String(p.provider ?? 'mercadopago'),
      providerPaymentId: typeof p.provider_payment_id === 'string' ? p.provider_payment_id : null,
      originId: dispatchId || id,
      appointmentId: null,
      dispatchRequestId: dispatchId || null,
      patient: {
        id: String(pat?.id ?? req?.patient_id ?? ''),
        name: patientName,
        email: String(patProfile?.email ?? ''),
      },
      doctor: {
        id: String(doc?.id ?? req?.assigned_doctor_id ?? ''),
        name: doctorName,
        email: String(docProfile?.email ?? ''),
        cbu: typeof doc?.payout_cbu === 'string' ? doc.payout_cbu : null,
        alias: typeof doc?.payout_alias === 'string' ? doc.payout_alias : null,
      },
      earningId: earn ? String(earn.id) : null,
      hasManualOverride,
      manualOverrideBy: typeof meta.manual_override_by === 'string' ? meta.manual_override_by : null,
      manualOverrideReason:
        typeof meta.manual_override_reason === 'string' ? meta.manual_override_reason : null,
      manualOverrideEvidenceRef:
        typeof meta.manual_override_evidence_reference === 'string'
          ? meta.manual_override_evidence_reference
          : null,
      commissionRuleId: breakdown.ruleId,
      commissionRuleVersion: breakdown.ruleVersion,
      commissionExplanationEs: breakdown.explanationEs,
      commissionExplanationPt: breakdown.explanationPt,
      isTestData: qa.isTestData,
      testDataReasons: combinedQaReasons,
      reconciledWithLedger: true,
      ledgerEntryCount: ledgerCount,
      metadata: meta,
    })
  }

  unified.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))

  const { records, summary } = filterAndSummarizeFinanceRecords(unified, filterParams)

  return {
    allRecords: unified,
    records,
    summary,
    commissionRules: rulesBundle.rules,
    commissionRulesSource: rulesBundle.source,
  }
}
