import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRepo = vi.hoisted(() => ({
  findDoctorByUserId: vi.fn(),
  getMetricsForDoctor: vi.fn(),
  getBadgesForDoctor: vi.fn(),
  getApprovedReviews: vi.fn(),
  getTopRanked: vi.fn(),
  getDoctorsByIds: vi.fn(),
  getProfilesByUserIds: vi.fn(),
  getBadgesByDoctorIds: vi.fn(),
  getDoctorCommentCounts: vi.fn(),
  getDoctorsByUserIds: vi.fn(),
  getVademecumBoostByDoctorIds: vi.fn(),
}))

vi.mock('../lib/repos/ranking', () => ({ rankingRepo: mockRepo }))
vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import { rankingService } from './ranking.service'

const makeMetrics = (doctorId: string, overallScore: number, rankPosition: number) => ({
  doctor_id: doctorId,
  avg_rating: 4.5,
  total_reviews: 10,
  total_consultations: 20,
  completed_consultations: 19,
  completion_rate: 95,
  overall_score: overallScore,
  rank_position: rankPosition,
  community_replies: 0,
  community_threads_helped: 0,
  community_helpful_reactions: 0,
  community_score: 0,
})

describe('rankingService vademecum validator boost (#1094)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRepo.findDoctorByUserId.mockResolvedValue({ id: 'doc-val', specialty: 'Clínica', years_experience: 8 })
    mockRepo.getMetricsForDoctor.mockResolvedValue(makeMetrics('doc-val', 70, 2))
    mockRepo.getBadgesForDoctor.mockResolvedValue([])
    mockRepo.getApprovedReviews.mockResolvedValue([])
    mockRepo.getTopRanked.mockResolvedValue([
      makeMetrics('doc-high', 75, 1),
      makeMetrics('doc-val', 70, 2),
      makeMetrics('doc-flagged', 68, 3),
    ])
    mockRepo.getDoctorsByIds.mockResolvedValue([
      { id: 'doc-high', specialty: 'Clínica', years_experience: 10, user_id: 'u-high' },
      { id: 'doc-val', specialty: 'Clínica', years_experience: 8, user_id: 'u-val' },
      { id: 'doc-flagged', specialty: 'Clínica', years_experience: 5, user_id: 'u-flag' },
    ])
    mockRepo.getProfilesByUserIds.mockResolvedValue([
      { user_id: 'u-high', first_name: 'Ana', last_name: 'Uno' },
      { user_id: 'u-val', first_name: 'Luis', last_name: 'Dos' },
      { user_id: 'u-flag', first_name: 'Sol', last_name: 'Tres' },
    ])
    mockRepo.getBadgesByDoctorIds.mockResolvedValue([])
  })

  it('applies capped visibility boost, attaches badge, and preserves abuse counts with 0 boost', async () => {
    mockRepo.getVademecumBoostByDoctorIds.mockResolvedValue(
      new Map([
        ['doc-val', {
          doctor_id: 'doc-val',
          active_validations_count: 10,
          critical_validations_count: 6,
          recent_30d_validations_count: 10,
          nuance_validations_count: 4,
          avg_review_duration_ms: 16000,
          reverted_count: 0,
          abuse_flagged_count: 0,
          visibility_boost: 10,
          visibility_boost_cap: 10,
          dispatch_boost: 0.1,
          dispatch_boost_cap: 0.1,
          last_validated_at: '2026-12-14T10:00:00Z',
          validator_tier: 'clinical_referent',
        }],
        ['doc-flagged', {
          doctor_id: 'doc-flagged',
          active_validations_count: 0,
          critical_validations_count: 0,
          recent_30d_validations_count: 0,
          nuance_validations_count: 0,
          avg_review_duration_ms: null,
          reverted_count: 2,
          abuse_flagged_count: 3,
          visibility_boost: 0,
          visibility_boost_cap: 10,
          dispatch_boost: 0,
          dispatch_boost_cap: 0.1,
          last_validated_at: null,
          validator_tier: 'none',
        }],
      ]),
    )

    const result = await rankingService.getLeaderboard({} as never, 'u-val')
    expect(result.ranked_doctors.map((d) => d.doctor_id)).toEqual(['doc-val', 'doc-high', 'doc-flagged'])
    expect(result.ranked_doctors[0]?.overall_score).toBe(70)
    expect(result.ranked_doctors[0]?.effective_score).toBe(80)
    expect(result.ranked_doctors[0]?.badges.some((b) => b.badge === 'vademecum_validator' && b.level === 'gold')).toBe(true)
    expect(result.current_doctor?.effective_score).toBe(80)
    expect(result.ranked_doctors[2]?.effective_score).toBe(68)
    expect(result.ranked_doctors[2]?.vademecum_metrics?.abuse_flagged_count).toBe(3)
    expect(result.ranked_doctors[2]?.vademecum_metrics?.reverted_count).toBe(2)
    expect(result.ranked_doctors[2]?.badges.some((b) => b.badge === 'vademecum_validator')).toBe(false)
  })

  it('prevents over-cap boost from exceeding +10 points', async () => {
    mockRepo.getVademecumBoostByDoctorIds.mockResolvedValue(
      new Map([
        ['doc-val', {
          doctor_id: 'doc-val',
          active_validations_count: 50,
          critical_validations_count: 20,
          recent_30d_validations_count: 50,
          nuance_validations_count: 10,
          avg_review_duration_ms: 14000,
          reverted_count: 0,
          abuse_flagged_count: 0,
          visibility_boost: 50,
          visibility_boost_cap: 10,
          dispatch_boost: 0.5,
          dispatch_boost_cap: 0.1,
          last_validated_at: '2026-12-14T10:00:00Z',
          validator_tier: 'clinical_referent',
        }],
      ]),
    )
    mockRepo.getTopRanked.mockResolvedValue([
      makeMetrics('doc-high', 85, 1),
      makeMetrics('doc-val', 70, 2),
    ])

    const result = await rankingService.getLeaderboard({} as never, 'u-val')
    expect(result.ranked_doctors.map((d) => d.doctor_id)).toEqual(['doc-high', 'doc-val'])
    expect(result.ranked_doctors[1]?.effective_score).toBe(80)
  })
})
