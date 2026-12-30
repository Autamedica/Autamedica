import { describe, expect, it, vi } from 'vitest'
import { buildDoctorLicensePills, createDoctorsAdapter } from './doctors.adapter'

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const doctor = {
  license_type: 'MN', license_number: '123', uf_brazil: 'RS',
  enrollment_jurisdiction: 'Nacional',
  doctor_licenses: [
    { license_type: 'CRM', license_number: '456', uf_brazil: 'RS', status: 'active' },
    { license_type: 'MP', license_number: '789', province: 'Córdoba', status: 'active' },
    { license_type: 'CRO', license_number: '111', uf_brazil: 'SP', status: 'active' },
    { license_type: 'UNKNOWN', license_number: '222', status: 'active' },
    { license_type: 'MN', license_number: '333', status: 'inactive' },
  ],
}
describe('country-specific medical credential labels', () => {
  it('does not turn MN into CRM because an unrelated UF is present', () => {
    const pills = buildDoctorLicensePills(doctor, 'AR')
    expect(pills).toHaveLength(2)
    expect(pills.every(p => p.country === 'AR')).toBe(true)
    expect(pills[0]?.label).toContain('MN 123')
    expect(pills.some(p => /CRM|CRO|222|333/.test(p.label))).toBe(false)
  })
  it('shows only active CRM credentials for BR and never relabels dentistry', () => {
    const pills = buildDoctorLicensePills(doctor, 'BR')
    expect(pills).toHaveLength(1)
    expect(pills[0]?.label).toContain('CRM 456')
  })
  it('does not default unknown credential types to Argentina', () => {
    expect(buildDoctorLicensePills({ ...doctor, license_type: null, doctor_licenses: [] }, 'AR')).toEqual([])
  })
})

function buildMockSupabase(
  doctorRows: Array<Record<string, unknown>>,
  availabilityRows: Array<{ doctor_id: string; start_time: string; end_time: string; updated_at?: string }>,
  rpcResult: { data: unknown; error: { code?: string; message?: string } | null },
  presenceRows?: Array<{ doctor_id: string; last_seen_at?: string | null; agenda_reconfirmed_at?: string | null }>,
  dutyRows: Array<{ doctor_id: string; last_heartbeat_at?: string | null }> = [],
) {
  const defaultPresence = presenceRows ?? doctorRows.map((row) => ({
    doctor_id: String(row.id),
    last_seen_at: new Date().toISOString(),
    agenda_reconfirmed_at: null,
  }))
  return {
    from: (table: string) => {
      if (table === 'doctors') {
        const q = {
          select: () => q,
          eq: () => q,
          then: (resolve: (val: unknown) => unknown) => resolve({ data: doctorRows, error: null }),
        }
        return q
      }
      if (table === 'doctor_availability') {
        const q = {
          select: () => q,
          in: () => q,
          eq: () => q,
          then: (resolve: (val: unknown) => unknown) => resolve({ data: availabilityRows, error: null }),
        }
        return q
      }
      if (table === 'doctor_presence') {
        const q = {
          select: () => q,
          in: () => q,
          then: (resolve: (val: unknown) => unknown) => resolve({ data: defaultPresence, error: null }),
        }
        return q
      }
      if (table === 'doctor_duty_status') {
        const q = {
          select: () => q,
          in: () => q,
          then: (resolve: (val: unknown) => unknown) => resolve({ data: dutyRows, error: null }),
        }
        return q
      }
      if (table === 'doctor_subscriptions') {
        const q = {
          select: () => q,
          in: () => q,
          then: (resolve: (val: unknown) => unknown) => resolve({ data: [], error: null }),
        }
        return q
      }
      throw new Error(`Unexpected table: ${table}`)
    },
    rpc: vi.fn(async (name: string) => name === 'admin_approved_market_doctors'
      ? { data: doctorRows.map(row => row.id), error: null }
      : rpcResult),
  }
}

describe('patient directory capped vademecum visibility boost (#1094)', () => {
  const makeDoctor = (id: string, first: string, overallScore: number) => ({
    id,
    specialty: 'Clínica Médica',
    consultation_fee: 10000,
    license_number: `MN-${id}`,
    license_type: 'MN',
    enrollment_jurisdiction: 'CABA',
    uf_brazil: null,
    signature_image_url: null,
    stamp_image_url: null,
    profile: { first_name: first, last_name: 'Sintético', avatar_url: null },
    doctor_ranking_metrics: { overall_score: overallScore, rank_position: null },
    doctor_licenses: [],
  })

  it('orders active validator above equal-score non-validator when both have availability', async () => {
    const supabase = buildMockSupabase(
      [makeDoctor('a', 'Alfa', 70), makeDoctor('b', 'Beta', 70)],
      [
        { doctor_id: 'a', start_time: '09:00:00', end_time: '12:00:00' },
        { doctor_id: 'b', start_time: '09:00:00', end_time: '12:00:00' },
      ],
      {
        data: [{
          doctor_id: 'b',
          active_validations_count: 6,
          critical_validations_count: 3,
          recent_30d_validations_count: 6,
          nuance_validations_count: 2,
          avg_review_duration_ms: 15000,
          reverted_count: 0,
          abuse_flagged_count: 0,
          visibility_boost: 6,
          visibility_boost_cap: 10,
          dispatch_boost: 0.06,
          dispatch_boost_cap: 0.1,
          last_validated_at: '2026-12-14T12:00:00Z',
          validator_tier: 'featured',
        }],
        error: null,
      },
    )

    const result = await createDoctorsAdapter(supabase as never).listActive('AR')
    expect(result.map((d) => d.id)).toEqual(['b', 'a'])
    expect(result[0]?.overall_score).toBe(76)
    expect(result[0]?.base_overall_score).toBe(70)
    expect(result[0]?.is_vademecum_validator).toBe(true)
    expect(result[1]?.is_vademecum_validator).toBe(false)
  })

  it('respects explicit +10 cap and keeps availability ahead of boost', async () => {
    const supabase = buildMockSupabase(
      [
        makeDoctor('high', 'High', 90),
        makeDoctor('validator-avail', 'ValAvail', 75),
        makeDoctor('validator-no-avail', 'ValNoAvail', 88),
      ],
      [
        { doctor_id: 'high', start_time: '09:00:00', end_time: '12:00:00' },
        { doctor_id: 'validator-avail', start_time: '09:00:00', end_time: '12:00:00' },
      ],
      {
        data: [
          {
            doctor_id: 'validator-avail',
            active_validations_count: 15,
            visibility_boost: 99,
            visibility_boost_cap: 10,
            dispatch_boost: 0.99,
            dispatch_boost_cap: 0.1,
          },
          {
            doctor_id: 'validator-no-avail',
            active_validations_count: 15,
            visibility_boost: 10,
            visibility_boost_cap: 10,
            dispatch_boost: 0.1,
            dispatch_boost_cap: 0.1,
          },
        ],
        error: null,
      },
    )

    const result = await createDoctorsAdapter(supabase as never).listActive('AR')
    expect(result.map((d) => d.id)).toEqual(['high', 'validator-avail', 'validator-no-avail'])
    expect(result[1]?.overall_score).toBe(85)
  })

  it('falls back cleanly to base scores when boost RPC is unavailable pre-migration', async () => {
    const supabase = buildMockSupabase(
      [makeDoctor('a', 'Alfa', 70), makeDoctor('b', 'Beta', 80)],
      [
        { doctor_id: 'a', start_time: '09:00:00', end_time: '12:00:00' },
        { doctor_id: 'b', start_time: '09:00:00', end_time: '12:00:00' },
      ],
      { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } },
    )

    const result = await createDoctorsAdapter(supabase as never).listActive('AR')
    expect(result.map((d) => d.id)).toEqual(['b', 'a'])
    expect(result[0]?.vademecum_visibility_boost).toBe(0)
    expect(result[0]?.is_vademecum_validator).toBe(false)
  })

  it('excludes doctors without recent 14-day activity while keeping fresh doctors (#1429)', async () => {
    const now = Date.now()
    const freshIso = new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString()
    const staleIso = new Date(now - 20 * 24 * 60 * 60 * 1000).toISOString()

    const supabase = buildMockSupabase(
      [makeDoctor('fresh', 'Fresco', 75), makeDoctor('stale', 'Inactivo', 95), makeDoctor('avail-fresh', 'Agenda', 70)],
      [
        { doctor_id: 'fresh', start_time: '09:00:00', end_time: '12:00:00', updated_at: staleIso },
        { doctor_id: 'stale', start_time: '09:00:00', end_time: '12:00:00', updated_at: staleIso },
        { doctor_id: 'avail-fresh', start_time: '09:00:00', end_time: '12:00:00', updated_at: freshIso },
      ],
      { data: [], error: null },
      [
        { doctor_id: 'fresh', last_seen_at: freshIso },
        { doctor_id: 'stale', last_seen_at: staleIso },
      ],
    )

    const result = await createDoctorsAdapter(supabase as never).listActive('AR')
    expect(result.map((d) => d.id)).toEqual(['fresh', 'avail-fresh'])
    expect(result.every((d) => d.has_recent_presence === true && d.agenda_paused === false)).toBe(true)
  })
})

