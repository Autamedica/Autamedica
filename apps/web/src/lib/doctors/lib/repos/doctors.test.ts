import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@autamedica/types'

vi.mock('@/lib/supabase-browser', () => ({
  getBrowserSupabaseClient: vi.fn(),
}))

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
  toCamel: <T,>(value: unknown): T => {
    if (Array.isArray(value)) {
      return value.map((item) => convertKeys(item)) as T
    }
    return convertKeys(value) as T
  },
}))

function convertKeys(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return input
  }
  const out: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    const camelKey = key.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase())
    out[camelKey] = val && typeof val === 'object' ? convertKeys(val) : val
  }
  return out
}

import { doctorsRepo, isRecoverableDoctorProfileColumnError } from './doctors'

function createMockClient(responses: Array<{ data: unknown; error: unknown }>) {
  const selectCalls: string[] = []
  let callIndex = 0

  const builder = {
    select(columns: string) {
      selectCalls.push(columns)
      return builder
    },
    eq() {
      return builder
    },
    maybeSingle() {
      const response = responses[callIndex] ?? { data: null, error: null }
      callIndex += 1
      return Promise.resolve(response)
    },
  }

  const client = {
    from: vi.fn(() => builder),
  } as unknown as SupabaseClient<Database>

  return { client, selectCalls }
}

describe('doctorsRepo jurisdiction fields', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('selects care_country, license_type, and uf_brazil in findByUserId', async () => {
    const { client, selectCalls } = createMockClient([
      {
        data: {
          id: 'doc-br-1',
          user_id: 'user-br-1',
          specialty: 'Clínica Médica',
          license_number: '965432',
          license_type: 'CRM',
          care_country: 'BR',
          uf_brazil: 'SP',
          active: true,
          profile: {
            user_id: 'user-br-1',
            first_name: 'Carlos',
            last_name: 'Silva',
            email: 'dr.br@example.com',
            role: 'doctor',
          },
        },
        error: null,
      },
    ])

    const doctor = await doctorsRepo.findByUserId('user-br-1', client)
    const doctorRecord = doctor as unknown as Record<string, unknown> | null

    expect(selectCalls).toHaveLength(1)
    expect(selectCalls[0]).toContain('care_country')
    expect(selectCalls[0]).toContain('license_type')
    expect(selectCalls[0]).toContain('uf_brazil')
    expect(doctorRecord?.careCountry).toBe('BR')
    expect(doctorRecord?.licenseType).toBe('CRM')
    expect(doctorRecord?.ufBrazil).toBe('SP')
  })

  it('falls back cleanly to legacy select when care_country column is missing', async () => {
    const { client, selectCalls } = createMockClient([
      {
        data: null,
        error: { code: '42703', message: 'column doctors.care_country does not exist' },
      },
      {
        data: {
          id: 'doc-legacy-1',
          user_id: 'user-legacy-1',
          specialty: 'Medicina Interna',
          license_number: '12345',
          active: true,
        },
        error: null,
      },
    ])

    const doctor = await doctorsRepo.findByUserId('user-legacy-1', client)

    expect(selectCalls).toHaveLength(2)
    expect(selectCalls[0]).toContain('care_country')
    expect(selectCalls[1]).not.toContain('care_country')
    expect(doctor?.id).toBe('doc-legacy-1')
  })

  it('recognizes care_country, license_type, and uf_brazil errors as recoverable', () => {
    expect(
      isRecoverableDoctorProfileColumnError({ message: 'Could not find care_country column' }),
    ).toBe(true)
    expect(
      isRecoverableDoctorProfileColumnError({ message: 'Could not find uf_brazil column' }),
    ).toBe(true)
    expect(
      isRecoverableDoctorProfileColumnError({ message: 'Could not find license_type column' }),
    ).toBe(true)
  })
})
