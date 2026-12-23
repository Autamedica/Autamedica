import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth'
import { internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from '@/lib/doctors/api/current-doctor-resolver'
import {
  evaluateDoctorPayoutReadiness,
  reconcileDoctorEarningsLedger,
  type DoctorEarningLedgerRow,
} from '@/lib/doctors/services/doctor-coherence'

const PAGE_SIZE = 1000
const MAX_PAGES = 50
const SUPPORTED_CURRENCIES = ['BRL', 'ARS'] as const

type Currency = typeof SUPPORTED_CURRENCIES[number]

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth
  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
      surface: 'api/doctors/accounting/earnings',
    })
    if (resolved.ok === false) return buildDoctorLinkErrorResponse(resolved)
    const doctorId = resolved.doctorId
    const db = auth.supabase as unknown as SupabaseClient

    const { data: doctorRow } = await db
      .from('doctors')
      .select('care_country, payout_cbu, payout_alias, bank_cbu_cvu, bank_alias')
      .eq('id', doctorId)
      .maybeSingle()

    // Read every page for accurate per-doctor balances; only the 100 newest
    // rows are sent to the UI table to keep the client payload bounded.
    const allRows: DoctorEarningLedgerRow[] = []
    let truncated = false

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const from = page * PAGE_SIZE
      const { data, error } = await db.from('doctor_earnings')
        .select(
          'id, gross_amount, platform_fee_amount, processor_fee_amount, net_amount, currency, status, created_at, paid_at, metadata, dispatch_request_id, appointment_id, appointment_payment_id, payout_cbu_snapshot, payout_alias_snapshot',
        )
        .eq('doctor_id', doctorId)
        .order('created_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1)
      if (error) throw error

      const rows = (data ?? []) as DoctorEarningLedgerRow[]
      allRows.push(...rows.filter((row) => SUPPORTED_CURRENCIES.includes(row.currency as Currency)))
      if (rows.length < PAGE_SIZE) break
      if (page === MAX_PAGES - 1) truncated = true
    }

    const reconciled = reconcileDoctorEarningsLedger(allRows)
    const locale = locals.locale === 'pt' || (doctorRow as { care_country?: string | null } | null)?.care_country === 'BR'
      ? 'pt'
      : 'es'
    const payoutReadiness = evaluateDoctorPayoutReadiness(
      (doctorRow ?? null) as {
        care_country?: string | null
        payout_cbu?: string | null
        payout_alias?: string | null
        bank_cbu_cvu?: string | null
        bank_alias?: string | null
      } | null,
      locale,
    )

    return jsonOk({
      earnings: allRows.slice(0, 100),
      summary: {
        BRL: reconciled.byCurrency.BRL,
        ARS: reconciled.byCurrency.ARS,
      },
      completedDispatchCount: reconciled.completedDispatchCount,
      completedAppointmentCount: reconciled.completedAppointmentCount,
      totalCount: reconciled.totalCount,
      historyTruncated: truncated,
      payoutReadiness,
    })
  } catch (error) {
    logger.error('[accounting/earnings] GET failed', error)
    return internalError('doctor_earnings_unavailable')
  }
}
