import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@autamedica/types'
import type { CallStatus } from '@autamedica/telemedicine'
import { callResponseRepo } from '@/lib/calls/repos/call-response.repo'
import { resolveDoctorId } from '@/lib/doctors/lib/resolve-room'

type Db = SupabaseClient<Database>

export interface AcceptCallRequest {
  doctorUserId: string
  callId: string
}

export interface AcceptCallResponse {
  callId: string
  roomId: string
  status: CallStatus
  changed: boolean
}

type AcceptCallOutcome =
  | { kind: 'ok'; data: AcceptCallResponse }
  | { kind: 'not_found'; message: string }
  | { kind: 'forbidden'; message: string }
  | { kind: 'conflict'; message: string }

const ACCEPTABLE_STATUSES = new Set<CallStatus>(['requested', 'ringing'])
// DoctorCallPage fires accept when the patient connects, by which time the
// SFU flow may already have advanced the call past 'accepted'. Treating
// those states as success keeps accept idempotent instead of attempting a
// backwards transition (connecting/connected -> accepted) that the DB
// state machine rejects with a 500.
const ALREADY_ACCEPTED_STATUSES = new Set<CallStatus>(['accepted', 'connecting', 'connected'])

export function resolveDoctorAcceptStatus(
  currentStatus: CallStatus,
): { kind: 'accept' } | { kind: 'already'; status: CallStatus } | { kind: 'conflict'; message: string } {
  if (ALREADY_ACCEPTED_STATUSES.has(currentStatus)) {
    return { kind: 'already', status: currentStatus }
  }
  if (ACCEPTABLE_STATUSES.has(currentStatus)) {
    return { kind: 'accept' }
  }
  return { kind: 'conflict', message: 'call_not_accepting_doctor' }
}

function matchesDoctor(
  doctorProfileId: string | null,
  callDoctorId: string,
  doctorUserId: string,
): boolean {
  return callDoctorId === doctorUserId || (doctorProfileId !== null && callDoctorId === doctorProfileId)
}

export const acceptCallService = {
  async accept(
    admin: Db,
    actorSupabase: Db,
    input: AcceptCallRequest,
  ): Promise<AcceptCallOutcome> {
    const doctorProfileId = await resolveDoctorId(admin, input.doctorUserId)
    if (!doctorProfileId) {
      return { kind: 'forbidden', message: 'doctor_not_found' }
    }

    const call = await callResponseRepo.findById(admin, input.callId)
    if (!call) {
      return { kind: 'not_found', message: 'call_not_found' }
    }

    if (!matchesDoctor(doctorProfileId, call.doctor_id, input.doctorUserId)) {
      return { kind: 'forbidden', message: 'call_access_denied' }
    }

    const resolution = resolveDoctorAcceptStatus(call.status)
    if (resolution.kind === 'conflict') {
      return resolution
    }

    if (resolution.kind === 'already') {
      return {
        kind: 'ok',
        data: { callId: call.id, roomId: call.room_id, status: resolution.status, changed: false },
      }
    }

    // Go through the actor-checked RPC like cancel/respond instead of a
    // direct table UPDATE, which RLS/transition rules reject.
    const updated = await callResponseRepo.updateCallStatus(actorSupabase, call.id, 'accepted')
    if (!updated) {
      throw new Error('Unable to update call status to accepted')
    }

    return {
      kind: 'ok',
      data: { callId: call.id, roomId: call.room_id, status: 'accepted', changed: true },
    }
  },
}
