import { describe, expect, it } from 'vitest'
import { resolveDoctorAcceptStatus } from './accept-call.service'

describe('resolveDoctorAcceptStatus', () => {
  it('accepts requested and ringing calls', () => {
    expect(resolveDoctorAcceptStatus('requested')).toEqual({ kind: 'accept' })
    expect(resolveDoctorAcceptStatus('ringing')).toEqual({ kind: 'accept' })
  })

  it('is idempotent once the SFU flow advanced past accepted', () => {
    expect(resolveDoctorAcceptStatus('accepted')).toEqual({ kind: 'already', status: 'accepted' })
    expect(resolveDoctorAcceptStatus('connecting')).toEqual({ kind: 'already', status: 'connecting' })
    expect(resolveDoctorAcceptStatus('connected')).toEqual({ kind: 'already', status: 'connected' })
  })

  it('conflicts on terminal calls', () => {
    expect(resolveDoctorAcceptStatus('declined').kind).toBe('conflict')
    expect(resolveDoctorAcceptStatus('canceled').kind).toBe('conflict')
    expect(resolveDoctorAcceptStatus('ended').kind).toBe('conflict')
  })
})
