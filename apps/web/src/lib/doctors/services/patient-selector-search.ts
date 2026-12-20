import type { SupabaseClient } from '@supabase/supabase-js'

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
  query?: string | null
  cursor?: string | null
  limit?: number
  patientId?: string | null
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

export class PatientSelectorForbidden extends Error {}

// Only the caller's session may read selector data, even if PostgREST has
// a stale schema cache or denies EXECUTE.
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

  if (rpcError?.code === '42501') throw new PatientSelectorForbidden()
  throw new Error('patient_selector_rpc_failed')
}
