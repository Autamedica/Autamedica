import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkRateLimit } from './rate-limit'

describe('checkRateLimit', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-25T06:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('allows normal usage up to the limit (profile flow: a few country changes in a minute)', () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(checkRateLimit('profile-normal-flow', 60, 60_000)).toBe(true)
    }
  })

  it('blocks only once the limit is exceeded and recovers after the window', () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect(checkRateLimit('profile-burst', 3, 60_000)).toBe(true)
    }
    expect(checkRateLimit('profile-burst', 3, 60_000)).toBe(false)

    vi.advanceTimersByTime(60_001)

    expect(checkRateLimit('profile-burst', 3, 60_000)).toBe(true)
  })

  it('keeps one client from consuming another client bucket', () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      checkRateLimit('ip-a:api', 3, 60_000)
    }

    expect(checkRateLimit('ip-a:api', 3, 60_000)).toBe(false)
    expect(checkRateLimit('ip-b:api', 3, 60_000)).toBe(true)
  })
})
