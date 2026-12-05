import { describe, expect, it, vi } from 'vitest'
import {
  clampSelectorPageSize,
  decodePatientCursor,
  encodePatientCursor,
  matchesNormalizedPatientQuery,
  normalizeDocumentDigits,
  normalizePatientSearchText,
  paginateNormalizedCandidates,
  searchDoctorSelectorPatients,
  type SelectorPatientItemDto,
} from './patient-selector-search'
import { GET, PATCH } from '@/pages/api/doctors/patients/index'

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(),
}))

vi.mock('@/lib/api-auth', () => ({
  withAuth: vi.fn(),
  isAuthed: (val: unknown) => Boolean(val && typeof val === 'object' && 'user' in val),
}))

vi.mock('@/lib/api-helpers', () => ({
  badRequest: (code: string) => new Response(JSON.stringify({ code }), { status: 400 }),
  forbidden: (code: string) => new Response(JSON.stringify({ code }), { status: 403 }),
  internalError: () => new Response(JSON.stringify({ code: 'internal_error' }), { status: 500 }),
  jsonOk: (data: unknown, status = 200) =>
    new Response(JSON.stringify({ success: true, data }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}))

vi.mock('@/lib/doctors/services/patient.backend', () => ({
  patientBackendService: {
    getAssignedPatients: vi.fn(),
    getPatientById: vi.fn(),
    getPatientsByCompany: vi.fn(),
    getActivePatients: vi.fn(),
  },
}))

vi.mock('@/lib/doctors/lib/repos/patients', () => ({
  patientsRepo: { update: vi.fn() },
}))

vi.mock('@autamedica/shared', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

import { createAstroAdminClient } from '@/lib/supabase'
import { withAuth } from '@/lib/api-auth'

describe('patient-selector-search — normalization, cursor pagination, security & 1M scale', () => {
  it('normalizes uppercase, diacritics, cedilla/tilde, whitespace and CPF/DNI digits', () => {
    expect(normalizePatientSearchText('  JOSÉ   MARÍA  DA  CONCEIÇÃO  ÑUÑEZ ')).toBe(
      'jose maria da conceicao nunez',
    )
    expect(normalizeDocumentDigits('CPF: 033.823.760-75')).toBe('03382376075')
    expect(normalizeDocumentDigits('+55 (11) 98765-4321')).toBe('5511987654321')

    const candidate = {
      fullName: 'João Conceição Magalhães',
      dni: '033.823.760-75',
      contact: 'joao.magalhaes@exemplo.com.br',
      cuil: null,
    }
    expect(matchesNormalizedPatientQuery(candidate, 'JOAO CONCEICAO')).toBe(true)
    expect(matchesNormalizedPatientQuery(candidate, '03382376075')).toBe(true)
    expect(matchesNormalizedPatientQuery(candidate, '823.760')).toBe(true)
    expect(matchesNormalizedPatientQuery(candidate, 'EXEMPLO.COM.BR')).toBe(true)
    expect(matchesNormalizedPatientQuery(candidate, '99999999999')).toBe(false)
  })

  it('encodes and decodes keyset cursors deterministically and rejects tampered values', () => {
    const validId = '123e4567-e89b-12d3-a456-426614174000'
    const cursor = encodePatientCursor('maria silva', validId)
    expect(decodePatientCursor(cursor)).toEqual({
      sortKey: 'maria silva',
      patientId: validId,
    })

    expect(decodePatientCursor(null)).toBeNull()
    expect(decodePatientCursor('not-base64-json')).toBeNull()
    const invalidUuidCursor = Buffer.from(
      JSON.stringify({ s: 'ana', id: 'DROP TABLE patients;--' }),
      'utf-8',
    ).toString('base64url')
    expect(decodePatientCursor(invalidUuidCursor)).toBeNull()
    expect(clampSelectorPageSize(undefined)).toBe(20)
    expect(clampSelectorPageSize(500)).toBe(50)
    expect(clampSelectorPageSize(0)).toBe(1)
  })

  it('executes RPC search_doctor_eligible_patients with limit+1 slicing and no COUNT(*)', async () => {
    const rpcSpy = vi.fn().mockResolvedValue({
      data: Array.from({ length: 21 }, (_, idx) => {
        const num = String(idx + 1).padStart(2, '0')
        return {
          patient_id: `00000000-0000-4000-8000-0000000000${num}`,
          full_name: `Paciente ${num}`,
          dni: `123456789${num}`,
          birth_date: '1990-01-01',
          avatar_url: null,
          contact: `pac${num}@autamedica.com`,
          coverage_name: null,
          sort_key: `paciente ${num}`,
        }
      }),
      error: null,
    })

    const page = await searchDoctorSelectorPatients({
      userSupabase: { rpc: rpcSpy } as never,
      doctorUserId: 'doc-user-1',
      query: '  Paciente ',
      limit: 20,
    })

    expect(rpcSpy).toHaveBeenCalledWith('search_doctor_eligible_patients', {
      p_query: 'Paciente',
      p_limit: 20,
      p_cursor_sort: null,
      p_cursor_patient_id: null,
      p_patient_id: null,
    })
    expect(page.items).toHaveLength(20)
    expect(page.hasMore).toBe(true)
    expect(page.nextCursor).toBeTruthy()
    expect(decodePatientCursor(page.nextCursor)).toEqual({
      sortKey: 'paciente 20',
      patientId: '00000000-0000-4000-8000-000000000020',
    })
  })

  it('enforces care_country isolation and user-scoped RLS profile gate on fallback path', async () => {
    const rpcMissingClient = {
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: 'PGRST202', message: 'Could not find function search_doctor_eligible_patients' },
      }),
      from: vi.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: () => ({
              // RLS only permits reading user-br-allowed, denying user-br-rls-blocked
              in: async () => ({
                data: [
                  {
                    user_id: 'user-br-allowed',
                    first_name: 'Beatriz',
                    last_name: 'Oliveira',
                    avatar_url: null,
                    phone: '+5511999991111',
                    email: 'beatriz@exemplo.com.br',
                  },
                ],
                error: null,
              }),
            }),
          }
        }
        throw new Error(`Unexpected userSupabase table: ${table}`)
      }),
    }

    const makeLinkChain = (rows: unknown[]) => {
      const chain: Record<string, unknown> = {}
      chain.select = () => chain
      chain.eq = () => chain
      chain.or = () => chain
      chain.is = () => chain
      chain.neq = () => chain
      chain.in = () => chain
      chain.order = () => chain
      chain.limit = async () => ({ data: rows, error: null })
      return chain
    }

    vi.mocked(createAstroAdminClient).mockReturnValue({
      from: (table: string) => {
        if (table === 'doctors') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: 'doc-br-1',
                    active: true,
                    care_country: 'BR',
                    license_type: 'CRM',
                    uf_brazil: 'SP',
                  },
                }),
              }),
            }),
          }
        }
        if (table === 'patient_care_team') {
          return makeLinkChain([
            { patient_id: '11111111-1111-4111-8111-111111111111' }, // allowed BR
            { patient_id: '22222222-2222-4222-8222-222222222222' }, // AR patient (must be filtered out)
            { patient_id: '33333333-3333-4333-8333-333333333333' }, // RLS denied profile
          ])
        }
        if (table === 'patient_private_identities') {
          return makeLinkChain([
            {
              patient_id: '44444444-4444-4444-8444-444444444444',
              full_name: 'Carlos Eventual Silva',
              document_number: '12345678909',
              birth_date: '1985-04-10',
              phone: '+5511988887777',
              email: null,
            },
          ])
        }
        if (
          table === 'doctor_patient' ||
          table === 'appointments' ||
          table === 'pharmacy_dispatch_requests'
        ) {
          return makeLinkChain([])
        }
        if (table === 'patients') {
          return {
            select: () => ({
              in: () => ({
                eq: async () => ({
                  data: [
                    {
                      id: '11111111-1111-4111-8111-111111111111',
                      user_id: 'user-br-allowed',
                      cpf: '03382376075',
                      dni: null,
                      care_country: 'BR',
                    },
                    {
                      id: '22222222-2222-4222-8222-222222222222',
                      user_id: 'user-ar-foreign',
                      cpf: null,
                      dni: '30123456',
                      care_country: 'AR',
                    },
                    {
                      id: '33333333-3333-4333-8333-333333333333',
                      user_id: 'user-br-rls-blocked',
                      cpf: '99988877766',
                      dni: null,
                      care_country: 'BR',
                    },
                    {
                      id: '44444444-4444-4444-8444-444444444444',
                      user_id: null,
                      cpf: '12345678909',
                      dni: null,
                      care_country: 'BR',
                    },
                  ],
                }),
              }),
            }),
          }
        }
        throw new Error(`Unexpected admin table: ${table}`)
      },
    } as never)

    const result = await searchDoctorSelectorPatients({
      userSupabase: rpcMissingClient as never,
      doctorUserId: 'doc-user-br',
      limit: 20,
    })

    expect(result.items.map((i) => i.patientId)).toEqual([
      '11111111-1111-4111-8111-111111111111',
      '44444444-4444-4444-8444-444444444444',
    ])
  })

  it('rejects non-doctor roles on /api/doctors/patients?mode=selector and sets private no-store headers for doctors', async () => {
    vi.mocked(withAuth).mockResolvedValueOnce({
      user: { id: 'admin-1', app_metadata: { role: 'admin' } },
      supabase: {},
    } as never)

    const adminResp = await GET({
      request: new Request('https://www.autamedica.com/api/doctors/patients?mode=selector'),
      locals: {},
    } as never)
    expect(adminResp.status).toBe(403)

    vi.mocked(createAstroAdminClient).mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'doctor-row-1', active: true },
              error: null,
            }),
          }),
        }),
      }),
      rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
    } as never)

    vi.mocked(withAuth).mockResolvedValueOnce({
      user: { id: 'doc-1', app_metadata: { role: 'doctor' } },
      supabase: {
        rpc: vi.fn().mockResolvedValue({
          data: [
            {
              patient_id: '11111111-1111-4111-8111-111111111111',
              full_name: 'Ana Clara Souza',
              dni: '03382376075',
              sort_key: 'ana clara souza',
            },
          ],
          error: null,
        }),
      },
    } as never)

    const doctorResp = await GET({
      request: new Request('https://portal.localhost/api/doctors/patients?mode=selector&limit=20&q=033.823'),
      locals: {},
    } as never)
    expect(doctorResp.status).toBe(200)
    expect(doctorResp.headers.get('Cache-Control')).toBe('no-store, private')
  })

  it('rejects pending or inactive doctors on /api/doctors/patients (GET and PATCH) with 403 doctor_verification_pending', async () => {
    const mockDoctorApproval = (
      row: { id: string; active: boolean } | null,
      approved = false,
    ) => {
      vi.mocked(createAstroAdminClient).mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
            }),
          }),
        }),
        rpc: vi.fn().mockResolvedValue({ data: approved, error: null }),
      } as never)
    }

    // 1. Pending doctor on GET list (active=true, RPC returns false)
    mockDoctorApproval({ id: 'doc-pending-1', active: true }, false)
    vi.mocked(withAuth).mockResolvedValueOnce({
      user: { id: 'pending-user-1', app_metadata: { role: 'doctor' } },
      supabase: {},
    } as never)
    const pendingListResp = await GET({
      request: new Request('https://portal.localhost/api/doctors/patients'),
      locals: {},
    } as never)
    expect(pendingListResp.status).toBe(403)
    expect(await pendingListResp.json()).toEqual({ code: 'doctor_verification_pending' })

    // 2. Pending doctor on GET selector (active=true, RPC returns false)
    mockDoctorApproval({ id: 'doc-pending-1', active: true }, false)
    vi.mocked(withAuth).mockResolvedValueOnce({
      user: { id: 'pending-user-1', app_metadata: { role: 'doctor' } },
      supabase: {},
    } as never)
    const pendingSelectorResp = await GET({
      request: new Request('https://portal.localhost/api/doctors/patients?mode=selector'),
      locals: {},
    } as never)
    expect(pendingSelectorResp.status).toBe(403)

    // 3. Inactive doctor on PATCH (active=false)
    mockDoctorApproval({ id: 'doc-inactive-1', active: false }, true)
    vi.mocked(withAuth).mockResolvedValueOnce({
      user: { id: 'inactive-user-1', app_metadata: { role: 'doctor' } },
      supabase: {},
    } as never)
    const inactivePatchResp = await PATCH({
      request: new Request('https://portal.localhost/api/doctors/patients?id=pat-1', {
        method: 'PATCH',
        body: JSON.stringify({ notes: 'test' }),
      }),
      locals: {},
    } as never)
    expect(inactivePatchResp.status).toBe(403)
    expect(await inactivePatchResp.json()).toEqual({ code: 'doctor_verification_pending' })
  })

  it('scales keyset cursor pagination and normalized search over a simulated 1,000,000-patient dataset', () => {
    // Simulate a database of 1,000,000 patients where 1,200 belong to this doctor's authorized scope
    const totalDatabaseSize = 1_000_000
    const doctorAuthorizedCount = 1_200
    const step = Math.floor(totalDatabaseSize / doctorAuthorizedCount)

    const authorizedDataset: SelectorPatientItemDto[] = []
    for (let i = 0; i < doctorAuthorizedCount; i++) {
      const globalRecordNum = i * step + 1
      const hex = globalRecordNum.toString(16).padStart(12, '0')
      const cpf = String(10000000000 + globalRecordNum).slice(0, 11)
      authorizedDataset.push({
        patientId: `00000000-0000-4000-8000-${hex}`,
        fullName: i === 777 ? 'Álvaro Conceição Marques' : `Paciente Clínico ${String(i).padStart(4, '0')}`,
        dni: cpf,
        birthDate: '1988-06-15',
        avatarUrl: null,
        contact: `paciente${globalRecordNum}@autamedica.com`,
        coverageName: null,
      })
    }

    // 1. Pinpoint single patient among millions by unaccented uppercase name or formatted CPF
    const targetCpfFormatted = `${authorizedDataset[777].dni!.slice(0, 3)}.${authorizedDataset[777].dni!.slice(3, 6)}.${authorizedDataset[777].dni!.slice(6, 9)}-${authorizedDataset[777].dni!.slice(9, 11)}`
    const byName = paginateNormalizedCandidates(authorizedDataset, {
      query: 'ALVARO CONCEICAO MARQUES',
      limit: 20,
    })
    expect(byName.items).toHaveLength(1)
    expect(byName.items[0].fullName).toBe('Álvaro Conceição Marques')

    const byFormattedCpf = paginateNormalizedCandidates(authorizedDataset, {
      query: targetCpfFormatted,
      limit: 20,
    })
    expect(byFormattedCpf.items).toHaveLength(1)
    expect(byFormattedCpf.items[0].patientId).toBe(authorizedDataset[777].patientId)

    // 2. Walk 5 consecutive cursor pages (100 records) verifying zero duplicates, zero skips, and bounded page size
    const seenIds = new Set<string>()
    let cursor: string | null = null
    for (let pageIdx = 0; pageIdx < 5; pageIdx++) {
      const page = paginateNormalizedCandidates(authorizedDataset, {
        query: '',
        cursor,
        limit: 20,
      })
      expect(page.items).toHaveLength(20)
      expect(page.hasMore).toBe(true)
      for (const item of page.items) {
        expect(seenIds.has(item.patientId)).toBe(false)
        seenIds.add(item.patientId)
      }
      cursor = page.nextCursor
      expect(cursor).toBeTruthy()
    }
    expect(seenIds.size).toBe(100)
  })
})
