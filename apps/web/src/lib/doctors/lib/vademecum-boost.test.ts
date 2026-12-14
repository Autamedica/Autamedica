import { describe, expect, it, vi } from 'vitest'

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import {
  VADEMECUM_DISPATCH_BOOST_MAX_BPS,
  VADEMECUM_VISIBILITY_BOOST_MAX_POINTS,
  buildVademecumValidatorBadge,
  computeEffectiveVisibilityScore,
  fetchDoctorsVademecumBoostMap,
  isMissingBoostRpcError,
  normalizeDoctorBoostRows,
} from './vademecum-boost'

describe('vademecum boost helpers (#1094)', () => {
  it('exposes explicit documented caps', () => {
    expect(VADEMECUM_DISPATCH_BOOST_MAX_BPS).toBe(1000)
    expect(VADEMECUM_VISIBILITY_BOOST_MAX_POINTS).toBe(10)
  })

  it('clamps visibility boost and total score cleanly', () => {
    expect(computeEffectiveVisibilityScore(70, 5)).toBe(75)
    expect(computeEffectiveVisibilityScore(70, 999)).toBe(80)
    expect(computeEffectiveVisibilityScore(96, 10)).toBe(100)
    expect(computeEffectiveVisibilityScore(50, -5)).toBe(50)
  })

  it('zeros boosts when active_validations_count is 0 while keeping observability counts', () => {
    const map = normalizeDoctorBoostRows([
      {
        doctor_id: 'doc-1',
        active_validations_count: 0,
        critical_validations_count: 0,
        recent_30d_validations_count: 0,
        nuance_validations_count: 0,
        avg_review_duration_ms: null,
        reverted_count: 3,
        abuse_flagged_count: 2,
        visibility_boost: 8,
        visibility_boost_cap: 10,
        dispatch_boost: 0.08,
        dispatch_boost_cap: 0.1,
        last_validated_at: null,
        validator_tier: 'none',
      },
    ])
    const row = map.get('doc-1')
    expect(row).toBeDefined()
    expect(row?.visibility_boost).toBe(0)
    expect(row?.dispatch_boost).toBe(0)
    expect(row?.reverted_count).toBe(3)
    expect(row?.abuse_flagged_count).toBe(2)
    expect(buildVademecumValidatorBadge(row)).toBeNull()
  })

  it('assigns bronze, silver, and gold validator badges from active counts', () => {
    const base = {
      doctor_id: 'doc-2',
      critical_validations_count: 2,
      recent_30d_validations_count: 2,
      nuance_validations_count: 1,
      avg_review_duration_ms: 12000,
      reverted_count: 0,
      abuse_flagged_count: 0,
      visibility_boost: 4,
      visibility_boost_cap: 10,
      dispatch_boost: 0.04,
      dispatch_boost_cap: 0.1,
      last_validated_at: '2026-12-14T12:00:00Z',
      validator_tier: 'active' as const,
    }
    expect(buildVademecumValidatorBadge({ ...base, active_validations_count: 1 })?.level).toBe('bronze')
    expect(buildVademecumValidatorBadge({ ...base, active_validations_count: 5 })?.level).toBe('silver')
    expect(buildVademecumValidatorBadge({ ...base, active_validations_count: 10 })?.level).toBe('gold')
  })

  it('degrades gracefully when RPC does not exist pre-migration', async () => {
    expect(isMissingBoostRpcError({ code: 'PGRST202', message: 'Could not find the function' })).toBe(true)
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: '42883', message: 'function does not exist' },
    }))
    const map = await fetchDoctorsVademecumBoostMap({ rpc }, ['doc-1'])
    expect(map.size).toBe(0)
    expect(rpc).toHaveBeenCalledWith('list_doctors_vademecum_visibility_boost', {
      p_doctor_ids: ['doc-1'],
    })
  })
})
