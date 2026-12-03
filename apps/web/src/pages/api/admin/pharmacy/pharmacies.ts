import type { APIRoute } from 'astro'
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'

export const prerender = false

/** List non-deleted registered pharmacies so admin QR workflows can select valid origins. */
export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals)
  if (!isAuthed(auth)) return auth

  const db = createAstroAdminClient(locals.runtime?.env)
  const { data, error } = await db
    .from('pharmacies')
    .select('id,name,license_number,care_country,active,created_at')
    .is('deleted_at', null)
    .order('name', { ascending: true })
    .limit(500)

  if (error) return internalError('pharmacies_directory_unavailable')

  const response = jsonOk(data ?? [])
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
