import type { SupabaseClient } from '@supabase/supabase-js'
import { createAstroAdminClient } from '@/lib/supabase'

export interface SelectorPatientItemDto {
  patientId: string
  fullName: string
  dni: string | null
  birthDate: string | null
  avatarUrl: string | null
  contact: string | null
  coverageName: string | null
}

export interface SelectorPatientPageDto {
  items: SelectorPatientItemDto[]
  nextCursor: string | null
  hasMore: boolean
}

export interface DecodedPatientCursor {
  sortKey: string
  patientId: string
}

export interface SearchDoctorSelectorParams {
  userSupabase: SupabaseClient
  doctorUserId: string
  query?: string | null
  cursor?: string | null
  limit?: number
  patientId?: string | null
  runtimeEnv?: Record<string, unknown> | null
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 50

export function normalizePatientSearchText(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeDocumentDigits(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw.replace(/[^0-9]/g, '')
}

export function encodePatientCursor(sortKey: string, patientId: string): string {
  const payload = JSON.stringify({ s: sortKey, id: patientId })
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(payload, 'utf-8').toString('base64url')
  }
  return btoa(encodeURIComponent(payload))
}

export function decodePatientCursor(cursor: string | null | undefined): DecodedPatientCursor | null {
  const trimmedCursor = cursor?.trim()
  if (!trimmedCursor) return null
  try {
    const raw = typeof Buffer !== 'undefined'
      ? Buffer.from(trimmedCursor, 'base64url').toString('utf-8')
      : decodeURIComponent(atob(trimmedCursor))
    const parsed = JSON.parse(raw) as { s?: unknown; id?: unknown }
    if (
      typeof parsed.s === 'string' &&
      typeof parsed.id === 'string' &&
      UUID_REGEX.test(parsed.id)
    ) {
      return { sortKey: parsed.s, patientId: parsed.id.toLowerCase() }
    }
    return null
  } catch {
    return null
  }
}

export function clampSelectorPageSize(rawLimit: number | undefined): number {
  if (typeof rawLimit !== 'number' || !Number.isFinite(rawLimit)) return DEFAULT_PAGE_SIZE
  return Math.min(Math.max(Math.trunc(rawLimit), 1), MAX_PAGE_SIZE)
}

interface RpcPatientRow {
  patient_id?: string | null
  full_name?: string | null
  dni?: string | null
  birth_date?: string | null
  avatar_url?: string | null
  contact?: string | null
  coverage_name?: string | null
  sort_key?: string | null
}

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  const code = String(error.code ?? '')
  const msg = String(error.message ?? '').toLowerCase()
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('search_doctor_eligible_patients')
  )
}

export function matchesNormalizedPatientQuery(
  candidate: {
    fullName: string
    dni: string | null
    contact: string | null
    cuil?: string | null
  },
  rawQuery: string | null | undefined,
): boolean {
  const normQuery = normalizePatientSearchText(rawQuery)
  if (!normQuery) return true

  const normName = normalizePatientSearchText(candidate.fullName)
  if (normName.includes(normQuery)) return true

  const normContact = normalizePatientSearchText(candidate.contact)
  if (normContact.includes(normQuery)) return true

  const queryDigits = normalizeDocumentDigits(rawQuery)
  if (queryDigits.length > 0) {
    if (normalizeDocumentDigits(candidate.dni).includes(queryDigits)) return true
    if (normalizeDocumentDigits(candidate.cuil).includes(queryDigits)) return true
    if (normalizeDocumentDigits(candidate.contact).includes(queryDigits)) return true
  }

  return false
}

export function paginateNormalizedCandidates<T extends SelectorPatientItemDto>(
  candidates: T[],
  options: {
    query?: string | null
    cursor?: string | null
    limit?: number
  },
): SelectorPatientPageDto {
  const pageSize = clampSelectorPageSize(options.limit)
  const decodedCursor = decodePatientCursor(options.cursor)

  const filtered = candidates
    .filter((item) => matchesNormalizedPatientQuery(item, options.query))
    .map((item) => ({
      item,
      sortKey: normalizePatientSearchText(item.fullName),
      idLower: item.patientId.toLowerCase(),
    }))
    .sort((a, b) => {
      if (a.sortKey !== b.sortKey) return a.sortKey < b.sortKey ? -1 : 1
      return a.idLower < b.idLower ? -1 : a.idLower > b.idLower ? 1 : 0
    })
    .filter((entry) => {
      if (!decodedCursor) return true
      if (entry.sortKey !== decodedCursor.sortKey) {
        return entry.sortKey > decodedCursor.sortKey
      }
      return entry.idLower > decodedCursor.patientId
    })

  const slice = filtered.slice(0, pageSize + 1)
  const hasMore = slice.length > pageSize
  const pageEntries = hasMore ? slice.slice(0, pageSize) : slice
  const last = pageEntries[pageEntries.length - 1]

  return {
    items: pageEntries.map((e) => e.item),
    nextCursor: hasMore && last ? encodePatientCursor(last.sortKey, last.item.patientId) : null,
    hasMore,
  }
}

function resolveDoctorCountry(row: {
  care_country?: string | null
  license_type?: string | null
  uf_brazil?: string | null
}): 'AR' | 'BR' | null {
  const cc = row.care_country?.trim().toUpperCase()
  if (cc === 'AR' || cc === 'BR') return cc
  if (row.license_type?.trim().toUpperCase() === 'CRM' || Boolean(row.uf_brazil?.trim())) {
    return 'BR'
  }
  if (row.license_type?.trim()) return 'AR'
  return null
}

/**
 * Executes paginated, authorized patient selector search for the authenticated doctor.
 * Primary path: single PostgreSQL RPC `search_doctor_eligible_patients` (no COUNT(*), keyset cursor).
 * Fallback path (only before DB migration deployment): bounded link-scoped lookup preserving
 * doctor ownership, care_country isolation, and clinical read authorization.
 */
export async function searchDoctorSelectorPatients(
  params: SearchDoctorSelectorParams,
): Promise<SelectorPatientPageDto> {
  const pageSize = clampSelectorPageSize(params.limit)
  const decodedCursor = decodePatientCursor(params.cursor)
  const targetPatientId =
    params.patientId && UUID_REGEX.test(params.patientId.trim())
      ? params.patientId.trim()
      : null

  const rpcClient = params.userSupabase as unknown as {
    rpc(
      fn: string,
      args: Record<string, unknown>,
    ): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>
  }

  const { data: rpcData, error: rpcError } = await rpcClient.rpc(
    'search_doctor_eligible_patients',
    {
      p_query: params.query?.trim() || null,
      p_limit: pageSize,
      p_cursor_sort: decodedCursor?.sortKey ?? null,
      p_cursor_patient_id: decodedCursor?.patientId ?? null,
      p_patient_id: targetPatientId,
    },
  )

  if (!rpcError && Array.isArray(rpcData)) {
    const rows = rpcData as RpcPatientRow[]
    const validRows = rows.filter(
      (r): r is RpcPatientRow & { patient_id: string } =>
        typeof r.patient_id === 'string' && r.patient_id.length > 0,
    )
    const hasMore = validRows.length > pageSize
    const pageRows = hasMore ? validRows.slice(0, pageSize) : validRows
    const lastRow = pageRows[pageRows.length - 1]
    const lastSortKey =
      lastRow?.sort_key ?? normalizePatientSearchText(lastRow?.full_name ?? '')

    return {
      items: pageRows.map((row) => ({
        patientId: row.patient_id,
        fullName: row.full_name?.trim() || `Paciente #${row.patient_id.slice(0, 6)}`,
        dni: row.dni?.trim() || null,
        birthDate: row.birth_date?.trim() || null,
        avatarUrl: row.avatar_url?.trim() || null,
        contact: row.contact?.trim() || null,
        coverageName: row.coverage_name?.trim() || null,
      })),
      nextCursor:
        hasMore && lastRow ? encodePatientCursor(lastSortKey, lastRow.patient_id) : null,
      hasMore,
    }
  }

  if (rpcError && !isMissingRpcError(rpcError)) {
    throw new Error('patient_selector_rpc_failed')
  }

  // Compatibility fallback prior to migration push: strictly scoped by doctor_id + RLS read check.
  const admin = createAstroAdminClient(params.runtimeEnv) as unknown as SupabaseClient
  const { data: doctor } = await admin
    .from('doctors')
    .select('id, active, care_country, license_type, uf_brazil')
    .eq('user_id', params.doctorUserId)
    .maybeSingle()

  const doctorRow = doctor as {
    id?: string
    active?: boolean
    care_country?: string | null
    license_type?: string | null
    uf_brazil?: string | null
  } | null

  if (!doctorRow?.id || doctorRow.active !== true) {
    return { items: [], nextCursor: null, hasMore: false }
  }

  const doctorCountry = resolveDoctorCountry(doctorRow)
  const boundedLinkLimit = 250

  const [careTeamRes, doctorPatientRes, apptRes, dispatchRes, privateRes] = await Promise.all([
    targetPatientId
      ? admin
          .from('patient_care_team')
          .select('patient_id')
          .eq('doctor_id', doctorRow.id)
          .eq('active', true)
          .eq('patient_id', targetPatientId)
          .limit(1)
      : admin
          .from('patient_care_team')
          .select('patient_id')
          .eq('doctor_id', doctorRow.id)
          .eq('active', true)
          .limit(boundedLinkLimit),
    targetPatientId
      ? admin
          .from('doctor_patient')
          .select('patient_id')
          .eq('doctor_id', doctorRow.id)
          .eq('patient_id', targetPatientId)
          .limit(1)
      : admin
          .from('doctor_patient')
          .select('patient_id')
          .eq('doctor_id', doctorRow.id)
          .limit(boundedLinkLimit),
    targetPatientId
      ? admin
          .from('appointments')
          .select('patient_id')
          .eq('doctor_id', doctorRow.id)
          .eq('patient_id', targetPatientId)
          .is('deleted_at', null)
          .neq('status', 'cancelled')
          .limit(1)
      : admin
          .from('appointments')
          .select('patient_id')
          .eq('doctor_id', doctorRow.id)
          .is('deleted_at', null)
          .neq('status', 'cancelled')
          .order('start_time', { ascending: false })
          .limit(boundedLinkLimit),
    targetPatientId
      ? admin
          .from('pharmacy_dispatch_requests')
          .select('patient_id')
          .or(`assigned_doctor_id.eq.${doctorRow.id},previous_doctor_id.eq.${doctorRow.id}`)
          .eq('patient_id', targetPatientId)
          .in('status', ['matched', 'in_call', 'transferring', 'transferred', 'completed'])
          .limit(1)
      : admin
          .from('pharmacy_dispatch_requests')
          .select('patient_id')
          .or(`assigned_doctor_id.eq.${doctorRow.id},previous_doctor_id.eq.${doctorRow.id}`)
          .in('status', ['matched', 'in_call', 'transferring', 'transferred', 'completed'])
          .order('created_at', { ascending: false })
          .limit(boundedLinkLimit),
    targetPatientId
      ? admin
          .from('patient_private_identities')
          .select('patient_id, full_name, document_number, birth_date, phone, email')
          .eq('doctor_id', doctorRow.id)
          .eq('patient_id', targetPatientId)
          .limit(1)
      : admin
          .from('patient_private_identities')
          .select('patient_id, full_name, document_number, birth_date, phone, email')
          .eq('doctor_id', doctorRow.id)
          .order('updated_at', { ascending: false })
          .limit(boundedLinkLimit),
  ])

  const privateRows = (privateRes.data ?? []) as Array<{
    patient_id?: string | null
    full_name?: string | null
    document_number?: string | null
    birth_date?: string | null
    phone?: string | null
    email?: string | null
  }>
  const privateByPatientId = new Map<string, (typeof privateRows)[number]>()
  for (const row of privateRows) {
    if (row.patient_id && !privateByPatientId.has(row.patient_id)) {
      privateByPatientId.set(row.patient_id, row)
    }
  }

  const candidateIds = Array.from(
    new Set(
      [
        ...(careTeamRes.data ?? []).map((r: { patient_id?: string | null }) => r.patient_id),
        ...(doctorPatientRes.data ?? []).map((r: { patient_id?: string | null }) => r.patient_id),
        ...(apptRes.data ?? []).map((r: { patient_id?: string | null }) => r.patient_id),
        ...(dispatchRes.data ?? []).map((r: { patient_id?: string | null }) => r.patient_id),
        ...privateRows.map((r) => r.patient_id),
      ].filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  )

  if (candidateIds.length === 0) {
    return { items: [], nextCursor: null, hasMore: false }
  }

  const { data: patientRows } = await admin
    .from('patients')
    .select('id, user_id, dni, cpf, birth_date, care_country, official_full_name, official_cuil, puco_coverage_name')
    .in('id', candidateIds)
    .eq('active', true)

  const countryMatchedPatients = ((patientRows ?? []) as Array<{
    id: string
    user_id?: string | null
    dni?: string | null
    cpf?: string | null
    birth_date?: string | null
    care_country?: string | null
    official_full_name?: string | null
    official_cuil?: string | null
    puco_coverage_name?: string | null
  }>).filter(
    (pat) =>
      !doctorCountry ||
      !pat.care_country ||
      pat.care_country.trim().toUpperCase() === doctorCountry,
  )

  if (countryMatchedPatients.length === 0) {
    return { items: [], nextCursor: null, hasMore: false }
  }

  const userIds = Array.from(
    new Set(
      countryMatchedPatients
        .map((p) => p.user_id)
        .filter((uid): uid is string => typeof uid === 'string' && uid.length > 0),
    ),
  )

  const profileByUserId = new Map<
    string,
    {
      first_name?: string | null
      last_name?: string | null
      avatar_url?: string | null
      phone?: string | null
      email?: string | null
    }
  >()

  if (userIds.length > 0) {
    // Query profiles via the doctor's user-scoped RLS client so clinical read gates remain enforced.
    const { data: profileRows } = await params.userSupabase
      .from('profiles')
      .select('user_id, first_name, last_name, avatar_url, phone, email')
      .in('user_id', userIds)
    for (const prof of (profileRows ?? []) as Array<{
      user_id: string
      first_name?: string | null
      last_name?: string | null
      avatar_url?: string | null
      phone?: string | null
      email?: string | null
    }>) {
      profileByUserId.set(prof.user_id, prof)
    }
  }

  const hydratedCandidates: Array<SelectorPatientItemDto & { cuil?: string | null }> = []
  for (const pat of countryMatchedPatients) {
    const prof = pat.user_id ? profileByUserId.get(pat.user_id) : undefined
    const ev = privateByPatientId.get(pat.id)
    // If patient has a user_id, require that RLS allowed reading their profile or doctor owns eventual record.
    if (pat.user_id && !prof && !ev) {
      continue
    }
    const profName = [prof?.first_name?.trim(), prof?.last_name?.trim()]
      .filter(Boolean)
      .join(' ')
      .trim()
    const fullName =
      profName ||
      pat.official_full_name?.trim() ||
      ev?.full_name?.trim() ||
      `Paciente #${pat.id.slice(0, 6)}`
    const docNumber =
      doctorCountry === 'BR'
        ? pat.cpf?.trim() || ev?.document_number?.trim() || pat.dni?.trim() || null
        : pat.dni?.trim() || ev?.document_number?.trim() || pat.cpf?.trim() || null
    const contact =
      prof?.phone?.trim() ||
      prof?.email?.trim() ||
      ev?.phone?.trim() ||
      ev?.email?.trim() ||
      null

    hydratedCandidates.push({
      patientId: pat.id,
      fullName,
      dni: docNumber,
      birthDate: pat.birth_date?.trim() || ev?.birth_date?.trim() || null,
      avatarUrl: prof?.avatar_url?.trim() || null,
      contact,
      coverageName: pat.puco_coverage_name?.trim() || null,
      cuil: pat.official_cuil?.trim() || null,
    })
  }

  return paginateNormalizedCandidates(hydratedCandidates, {
    query: params.query,
    cursor: params.cursor,
    limit: pageSize,
  })
}
