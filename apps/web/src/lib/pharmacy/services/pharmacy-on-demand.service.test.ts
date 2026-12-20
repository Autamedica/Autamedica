import { describe, expect, it, vi } from 'vitest'
import { PharmacyOnDemandService } from './pharmacy-on-demand.service'
import type { SupabaseClient } from '@supabase/supabase-js'

describe('PharmacyOnDemandService', () => {
  const service = new PharmacyOnDemandService()

  it('returns only the guest receipt even when an older RPC returns more fields', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { id: 'session', status: 'pending', created_at: 'now', queue_position: 2, reason: 'private' },
      error: null,
    })
    const result = await service.createRequest({ rpc } as unknown as SupabaseClient, {
      pharmacyId: null, pharmacyName: 'test', patientDni: 'test', patientName: 'test',
      patientPhone: 'test', reason: 'test',
    })
    expect(result).toEqual({
      request: { id: 'session', status: 'pending', created_at: 'now' }, queuePosition: 2,
    })
  })

  it('uses the scoped guest RPC for an assigned call and excludes identity fields', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        found: true, id: 'session', status: 'assigned', room_id: 'room', guest_invite_id: 'invite',
        queue_position: 0, patient_name: 'private', reason: 'private', doctor_name: 'private',
      },
      error: null,
    })
    const status = await service.getRequestStatus({ rpc } as unknown as SupabaseClient, 'session')
    expect(rpc).toHaveBeenCalledWith('get_pharmacy_consultation_request_status', { p_request_id: 'session' })
    expect(status?.patientJoinUrl).toBe('/call/join/room?invite=invite')
    expect(JSON.stringify(status)).not.toContain('private')
  })

  it('does not retry guest reads or cancellations against the table', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: '42501' } })
    const from = vi.fn()
    const admin = { rpc, from } as unknown as SupabaseClient
    await expect(service.getRequestStatus(admin, 'session')).rejects.toThrow('failed_to_read_guest_status')
    expect(await service.cancelRequest(admin, 'session')).toBe(false)
    expect(from).not.toHaveBeenCalled()
  })

  it('reads canonical Gen-2 duty and never falls back to a conflicting legacy flag', async () => {
    const maybeSingle = (data: unknown) => vi.fn().mockResolvedValue({ data, error: null })
    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: maybeSingle({
                  id: 'doc-1',
                  user_id: 'user-1',
                  license_number: 'MP-123',
                  specialty: 'Clinica Medica',
                  on_duty_pharmacy: false,
                  on_duty_since: null,
                  profiles: { first_name: 'Juan', last_name: 'Perez' },
                }),
              }),
            }),
          }
        }
        if (table === 'doctor_duty_status') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: maybeSingle({
                  is_on_duty: true,
                  duty_started_at: '2026-11-29T09:00:00.000Z',
                }),
              }),
            }),
          }
        }
        if (table === 'doctor_on_duty_sessions') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockReturnValue({
                      maybeSingle: maybeSingle({ id: 'session-canonical' }),
                    }),
                  }),
                }),
              }),
            }),
          }
        }
        if (table === 'pharmacy_consultation_requests') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ count: 0, error: null }),
            }),
          }
        }
        return {}
      }),
    } as unknown as SupabaseClient

    const status = await service.getDoctorOnDutyStatus(mockAdmin, 'user-1')

    expect(status).toEqual({
      onDuty: true,
      since: '2026-11-29T09:00:00.000Z',
      activeSessionId: 'session-canonical',
      waitingQueueCount: 0,
    })
  })

  it('toggles doctor on-duty status and creates active duty session', async () => {
    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'doc-1',
                    user_id: 'user-1',
                    license_number: 'MP-123',
                    specialty: 'Clinica Medica',
                    on_duty_pharmacy: false,
                    on_duty_since: null,
                    profiles: { first_name: 'Juan', last_name: 'Perez' },
                  },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          }
        }
        if (table === 'doctor_on_duty_sessions') {
          return {
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            }),
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: 'sess-999' },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'pharmacy_consultation_requests') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ count: 2, error: null }),
            }),
          }
        }
        return {}
      }),
    } as unknown as SupabaseClient

    const result = await service.toggleDoctorOnDuty(mockAdmin, 'user-1', true)

    expect(result.onDuty).toBe(true)
    expect(result.activeSessionId).toBe('sess-999')
    expect(result.waitingQueueCount).toBe(2)
  })

  it('claims a request atomically, creating a call and guest invite', async () => {
    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'doc-1',
                    user_id: 'user-1',
                    license_number: 'MP-123',
                    specialty: 'Clinica Medica',
                    on_duty_pharmacy: true,
                    on_duty_since: '2026-09-18T10:00:00Z',
                    profiles: { first_name: 'Juan', last_name: 'Perez' },
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'pharmacy_consultation_requests') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'req-1',
                    status: 'pending',
                    patient_dni: '30111222',
                    patient_name: 'Esteban Gomez',
                    patient_phone: '+5491144445555',
                    reason: 'Ibuprofeno 600mg',
                    pharmacy_name: 'Farmacity 20',
                  },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            }),
          }
        }
        if (table === 'calls') {
          return {
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: 'call-99', room_id: 'room_pharm_test' },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'call_guest_invites') {
          return {
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: 'invite-88' },
                  error: null,
                }),
              }),
            }),
          }
        }
        return {}
      }),
    } as unknown as SupabaseClient

    const claim = await service.claimRequest(mockAdmin, 'user-1', 'req-1', 'https://autamedica.com')

    expect(claim.requestId).toBe('req-1')
    expect(claim.callId).toBe('call-99')
    expect(claim.guestInviteId).toBe('invite-88')
    expect(claim.doctorRoomUrl).toContain('/doctors/call/')
    expect(claim.patientJoinUrl).toContain('/call/join/')
    expect(claim.patient.name).toBe('Esteban Gomez')
  })

  it('completes consultation and generates prefilled prescription URL', async () => {
    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'doc-1',
                    user_id: 'user-1',
                    license_number: 'MP-123',
                    specialty: 'Clinica Medica',
                    on_duty_pharmacy: true,
                    on_duty_since: '2026-09-18T10:00:00Z',
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'pharmacy_consultation_requests') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'req-1',
                    doctor_id: 'doc-1',
                    patient_dni: '30111222',
                    patient_name: 'Esteban Gomez',
                    reason: 'Ibuprofeno 600mg',
                    pharmacy_name: 'Farmacia Central',
                  },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          }
        }
        return {}
      }),
    } as unknown as SupabaseClient

    const result = await service.completeRequest(mockAdmin, 'user-1', 'req-1')

    expect(result.completed).toBe(true)
    expect(result.prescriptionUrl).toContain('/doctors/prescriptions?')
    expect(result.prescriptionUrl).toContain('patientName=Esteban+Gomez')
    expect(result.prescriptionUrl).toContain('patientDni=30111222')
    expect(result.prescriptionUrl).toContain('source=pharmacy_express')
  })
})
