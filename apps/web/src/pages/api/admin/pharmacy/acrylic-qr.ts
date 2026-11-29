import type { APIRoute } from 'astro'
import { withAuthRole, ADMIN_ROLES, isAuthed } from '@/lib/api-auth'
import { badRequest, forbidden, internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'

export const prerender = false

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('')
}
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals)
  if (!isAuthed(auth)) return auth
  const db = createAstroAdminClient(locals.runtime?.env) as any
  const { data, error } = await db.from('pharmacy_acrylic_qr_codes')
    .select('id,pharmacy_id,label,source_code,active,created_at,revoked_at')
    .order('created_at', { ascending: false }).limit(500)
  if (error) return internalError('pharmacy_qr_registry_unavailable')
  return jsonOk(data ?? [])
}

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals)
  if (!isAuthed(auth)) return auth
  const body = await request.json().catch(() => null) as {
    action?: string; pharmacy_id?: string; label?: string; qr_id?: string
  } | null
  if (!body || typeof body.action !== 'string') return badRequest('pharmacy_qr_action_required')
  const db = createAstroAdminClient(locals.runtime?.env) as any

  if (body.action === 'create') {
    const pharmacyId = typeof body.pharmacy_id === 'string' ? body.pharmacy_id.trim() : ''
    const label = typeof body.label === 'string' ? body.label.trim() : ''
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pharmacyId)) return badRequest('valid_pharmacy_id_required')
    if (label.length < 2 || label.length > 100) return badRequest('qr_label_length_invalid')
    const { data: pharmacy, error: pharmacyError } = await db.from('pharmacies')
      .select('id,active,deleted_at').eq('id', pharmacyId).maybeSingle()
    if (pharmacyError) return internalError('pharmacy_lookup_failed')
    if (!pharmacy?.active || pharmacy.deleted_at) return forbidden('pharmacy_not_active')

    const token = randomHex(32)
    const tokenHash = await sha256Hex(token)
    const sourceCode = randomHex(16).toUpperCase()
    const { data: qr, error } = await db.from('pharmacy_acrylic_qr_codes').insert({
      pharmacy_id: pharmacyId, label, source_code: sourceCode,
      token_sha256: tokenHash, created_by: auth.user.id,
    }).select('id,pharmacy_id,label,source_code,active,created_at').single()
    if (error || !qr) return internalError('pharmacy_qr_create_failed')
    return jsonOk({ qr, token, qrParam: `qr=${token}` })
  }

  if (body.action === 'revoke') {
    const qrId = typeof body.qr_id === 'string' ? body.qr_id.trim() : ''
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(qrId)) return badRequest('valid_qr_id_required')
    const { data, error } = await db.from('pharmacy_acrylic_qr_codes')
      .update({ active: false, revoked_at: new Date().toISOString() })
      .eq('id', qrId).eq('active', true)
      .select('id,pharmacy_id,label,source_code,active,revoked_at').maybeSingle()
    if (error) return internalError('pharmacy_qr_revoke_failed')
    if (!data) return badRequest('pharmacy_qr_not_active_or_not_found')
    return jsonOk(data)
  }
  return badRequest('pharmacy_qr_action_invalid')
}
