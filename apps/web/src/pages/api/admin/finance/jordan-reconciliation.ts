import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { badRequest, forbidden, internalError, jsonOk } from '@/lib/api-helpers'
import { isAuthed, withAuthRole } from '@/lib/api-auth'
import { maskSensitiveIdentifier } from '@/lib/admin/jordan-qr-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { logger } from '@autamedica/shared'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SHA256 = /^[0-9a-f]{64}$/i
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

/**
 * Finance-admin ingestion and allocation endpoint for the Day 7 evidence ledger.
 * It accepts normalized statement rows only; it never fetches provider data using
 * user-supplied credentials and never marks legacy rows paid.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin', 'organization_admin'], locals)
  if (!isAuthed(auth)) return auth

  const origin = request.headers.get('origin')
  if (!origin || origin !== new URL(request.url).origin) return forbidden('cross_origin_not_allowed')

  try {
    const body = await request.json().catch(() => null)
    if (!isRecord(body) || typeof body.action !== 'string') return badRequest('invalid_reconciliation_payload')
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const actorId = auth.user.id

    if (body.action === 'create_batch') {
      const batch = body.batch
      if (!isRecord(batch)
        || !['AR', 'BR'].includes(String(batch.care_country))
        || !['provider_statement', 'bank_statement'].includes(String(batch.source_kind))
        || !['mercadopago', 'bank'].includes(String(batch.provider_code))
        || !['MLA', 'MLB', 'BANK'].includes(String(batch.provider_site))
        || typeof batch.account_reference !== 'string'
        || typeof batch.currency !== 'string'
        || !SHA256.test(String(batch.source_sha256 ?? ''))
      ) return badRequest('invalid_reconciliation_batch')

      const { data, error } = await admin.rpc('create_jordan_reconciliation_batch', {
        p_care_country: batch.care_country,
        p_source_kind: batch.source_kind,
        p_provider_code: batch.provider_code,
        p_provider_site: batch.provider_site,
        p_account_reference: batch.account_reference,
        p_currency: batch.currency,
        p_source_sha256: batch.source_sha256,
        p_imported_by: actorId,
        p_statement_reference: typeof batch.statement_reference === 'string' ? batch.statement_reference : null,
        p_statement_period_start: typeof batch.statement_period_start === 'string' ? batch.statement_period_start : null,
        p_statement_period_end: typeof batch.statement_period_end === 'string' ? batch.statement_period_end : null,
        p_source_object_reference: typeof batch.source_object_reference === 'string' ? batch.source_object_reference : null,
        p_metadata: isRecord(batch.metadata) ? batch.metadata : {},
      })
      if (error) throw error
      return jsonOk(data)
    }

    if (body.action === 'ingest_movements') {
      if (!UUID.test(String(body.batch_id ?? '')) || !Array.isArray(body.movements)
        || body.movements.length < 1 || body.movements.length > 100) {
        return badRequest('invalid_reconciliation_movements')
      }
      const results = []
      for (const movement of body.movements) {
        if (!isRecord(movement)
          || typeof movement.external_movement_id !== 'string'
          || !['patient_collection', 'provider_fee', 'provider_payout', 'refund', 'chargeback', 'bank_transfer', 'bank_fee', 'withholding', 'other'].includes(String(movement.movement_type))
          || !['in', 'out'].includes(String(movement.direction))
          || !Number.isSafeInteger(movement.amount_minor) || Number(movement.amount_minor) <= 0
          || !['ARS', 'BRL'].includes(String(movement.currency))) {
          return badRequest('invalid_reconciliation_movement_row')
        }
        const { data, error } = await admin.rpc('ingest_jordan_reconciliation_movement', {
          p_batch_id: body.batch_id,
          p_external_movement_id: movement.external_movement_id,
          p_movement_type: movement.movement_type,
          p_direction: movement.direction,
          p_amount_minor: movement.amount_minor,
          p_currency: movement.currency,
          p_external_payment_id: typeof movement.external_payment_id === 'string' ? movement.external_payment_id : null,
          p_external_reference: typeof movement.external_reference === 'string' ? movement.external_reference : null,
          p_occurred_at: typeof movement.occurred_at === 'string' ? movement.occurred_at : null,
          p_evidence: isRecord(movement.evidence) ? movement.evidence : {},
        })
        if (error) throw error
        results.push(data)
      }
      return jsonOk({ success: true, count: results.length, results })
    }

    if (body.action === 'allocate') {
      if (!UUID.test(String(body.movement_id ?? ''))
        || !UUID.test(String(body.local_entity_id ?? ''))
        || !['dispatch_payment', 'dispatch_refund', 'commission', 'doctor_earning'].includes(String(body.local_entity_type))
        || !Number.isSafeInteger(body.allocated_amount_minor)
        || Number(body.allocated_amount_minor) <= 0) {
        return badRequest('invalid_reconciliation_allocation')
      }
      const { data, error } = await admin.rpc('allocate_jordan_reconciliation_movement', {
        p_movement_id: body.movement_id,
        p_local_entity_type: body.local_entity_type,
        p_local_entity_id: body.local_entity_id,
        p_allocated_amount_minor: body.allocated_amount_minor,
        p_actor_id: actorId,
      })
      if (error) throw error
      return jsonOk(data)
    }

    if (body.action === 'register_partner_payout_destination') {
      const platformAuth = await withAuthRole(request, ['admin', 'platform_admin'], locals)
      if (!isAuthed(platformAuth)) return platformAuth
      const destination = body.destination
      if (!isRecord(destination)
        || typeof destination.partner_code !== 'string'
        || !['AR', 'BR'].includes(String(destination.care_country))
        || !['ARS', 'BRL'].includes(String(destination.currency))
        || !['pix', 'cbu', 'alias', 'bank_transfer'].includes(String(destination.payout_rail))
        || typeof destination.destination_reference !== 'string'
        || typeof destination.account_holder_name !== 'string'
        || typeof destination.tax_id !== 'string'
        || !['bank_microdeposit', 'signed_payout_mandate', 'provider_account_readback'].includes(String(destination.verification_method))
        || typeof destination.verification_reference !== 'string'
      ) return badRequest('invalid_partner_payout_destination')

      const { data, error } = await admin.rpc('upsert_commercial_partner_payout_destination', {
        p_partner_code: destination.partner_code,
        p_care_country: destination.care_country,
        p_currency: destination.currency,
        p_payout_rail: destination.payout_rail,
        p_destination_reference: destination.destination_reference,
        p_account_holder_name: destination.account_holder_name,
        p_tax_id: destination.tax_id,
        p_verification_method: destination.verification_method,
        p_verification_reference: destination.verification_reference,
        p_actor_id: platformAuth.user.id,
      })
      if (error) throw error
      return jsonOk(data)
    }

    return badRequest('unsupported_reconciliation_action')
  } catch (error) {
    logger.error('[admin/finance/jordan-reconciliation] failed', {
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return internalError('jordan_reconciliation_failed')
  }
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin', 'organization_admin'], locals)
  if (!isAuthed(auth)) return auth
  try {
    const url = new URL(request.url)
    const country = url.searchParams.get('country')
    const includeDestinations = url.searchParams.get('include_destinations') === '1'
    if (country && !['AR', 'BR'].includes(country)) return badRequest('invalid_country')
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    let query = admin.from('jordan_reconciliation_status').select('*')
      .order('created_at', { ascending: false }).limit(500)
    if (country) query = query.eq('care_country', country)
    const { data, error } = await query
    if (error) throw error

    if (!includeDestinations) {
      return jsonOk({ rows: data ?? [] })
    }

    interface PayoutDestinationRow {
      id: string
      referral_partner_id: string
      care_country: string
      currency: string
      payout_rail: string
      destination_reference: string
      account_holder_name: string
      tax_id: string
      active: boolean
      verified_at: string | null
      verification_method: string | null
      created_at: string
      updated_at: string
    }
    interface PartnerRow {
      id: string
      code: string
      display_name: string
    }

    let destQuery = admin
      .from('commercial_referral_partner_payout_destinations')
      .select('id,referral_partner_id,care_country,currency,payout_rail,destination_reference,account_holder_name,tax_id,active,verified_at,verification_method,created_at,updated_at')
      .order('created_at', { ascending: false })
      .limit(100)
    if (country) destQuery = destQuery.eq('care_country', country)
    const { data: destRows, error: destError } = await destQuery as { data: PayoutDestinationRow[] | null; error: unknown }
    if (destError) throw destError

    const partnerIds = [...new Set((destRows ?? []).map((r) => r.referral_partner_id).filter(Boolean))]
    const { data: partners, error: partnerErr } = partnerIds.length > 0
      ? await admin.from('commercial_referral_partners').select('id,code,display_name').in('id', partnerIds) as { data: PartnerRow[] | null; error: unknown }
      : { data: [] as PartnerRow[], error: null }
    if (partnerErr) throw partnerErr
    const partnerMap = new Map<string, PartnerRow>(
      (partners ?? []).map((p) => [p.id, p]),
    )

    const destinations = (destRows ?? []).map((row) => {
      const partner = partnerMap.get(row.referral_partner_id)
      return {
        id: row.id,
        partner_code: partner?.code ?? 'JORDAN',
        partner_name: partner?.display_name ?? partner?.code ?? 'Partner',
        care_country: row.care_country,
        currency: row.currency,
        payout_rail: row.payout_rail,
        destination_reference_masked: maskSensitiveIdentifier(row.destination_reference, 4),
        account_holder_name: row.account_holder_name,
        tax_id_masked: maskSensitiveIdentifier(row.tax_id, 3),
        active: row.active,
        verified_at: row.verified_at,
        verification_method: row.verification_method,
        created_at: row.created_at,
        updated_at: row.updated_at,
      }
    })

    const response = jsonOk({ rows: data ?? [], destinations })
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch (error) {
    logger.error('[admin/finance/jordan-reconciliation] read failed', {
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return internalError('jordan_reconciliation_read_failed')
  }
}
