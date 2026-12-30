import { describe, expect, it } from 'vitest'
import {
  buildRolePresenceIntervals,
  classifyAppointmentAttendance,
  summarizeAttendanceDenominator,
  type AttendanceCallEventInput,
  type AttendanceCallInput,
  type AttendanceAppointmentInput,
} from './attendance-classifier'
import { DEFAULT_ATTENDANCE_POLICY, resolveAttendancePolicy } from './attendance-policy'

const BASE_START = '2026-12-29T14:00:00.000Z'
const BASE_END = '2026-12-29T14:30:00.000Z'

function makeAppointment(overrides: Partial<AttendanceAppointmentInput> = {}): AttendanceAppointmentInput {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    startTime: BASE_START,
    endTime: BASE_END,
    durationMinutes: 30,
    status: 'confirmed',
    type: 'telemedicine',
    isPaid: true,
    isQa: false,
    ...overrides,
  }
}

function makeCall(overrides: Partial<AttendanceCallInput> = {}): AttendanceCallInput {
  return {
    id: 'call-1',
    roomId: 'room-1',
    status: 'connected',
    appointmentId: '00000000-0000-4000-8000-000000000001',
    createdAt: '2026-12-29T13:59:00.000Z',
    acceptedAt: '2026-12-29T14:00:00.000Z',
    endedAt: null,
    ...overrides,
  }
}

function makeEvent(
  at: string,
  type: string,
  role?: 'patient' | 'doctor',
  overrides: Partial<AttendanceCallEventInput> = {},
): AttendanceCallEventInput {
  return {
    callId: 'call-1',
    at,
    type,
    payload: role ? { reporterRole: role } : {},
    ...overrides,
  }
}

describe('attendance-policy', () => {
  it('exposes the default proposal thresholds and allows runtime env overrides', () => {
    expect(DEFAULT_ATTENDANCE_POLICY.minOverlapSeconds).toBe(60)
    expect(DEFAULT_ATTENDANCE_POLICY.arrivalToleranceMinutes).toBe(15)
    expect(DEFAULT_ATTENDANCE_POLICY.patientRealertMinutes).toBe(5)
    expect(DEFAULT_ATTENDANCE_POLICY.patientAdminAlertMinutes).toBe(10)
    expect(DEFAULT_ATTENDANCE_POLICY.patientMaxWaitMinutes).toBe(15)
    expect(DEFAULT_ATTENDANCE_POLICY.doctorMaxWaitMinutes).toBe(15)

    const custom = resolveAttendancePolicy({
      ATTENDANCE_MIN_OVERLAP_SECONDS: '90',
      ATTENDANCE_PATIENT_REALERT_MINUTES: '4',
      ATTENDANCE_PATIENT_ADMIN_ALERT_MINUTES: '8',
      ATTENDANCE_PATIENT_MAX_WAIT_MINUTES: '12',
    })
    expect(custom.minOverlapSeconds).toBe(90)
    expect(custom.patientRealertMinutes).toBe(4)
    expect(custom.patientAdminAlertMinutes).toBe(8)
    expect(custom.patientMaxWaitMinutes).toBe(12)
  })

  it('clamps non-monotonic env wait thresholds safely', () => {
    const clamped = resolveAttendancePolicy({
      ATTENDANCE_PATIENT_REALERT_MINUTES: '20',
      ATTENDANCE_PATIENT_ADMIN_ALERT_MINUTES: '18',
      ATTENDANCE_PATIENT_MAX_WAIT_MINUTES: '12',
    })
    expect(clamped.patientMaxWaitMinutes).toBe(12)
    expect(clamped.patientAdminAlertMinutes).toBe(12)
    expect(clamped.patientRealertMinutes).toBe(12)
  })
})

describe('classifyAppointmentAttendance — live states', () => {
  it('classifies sin_presencia inside window when neither participant has entered', () => {
    const result = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      now: '2026-12-29T14:04:00.000Z',
    })
    expect(result.liveState).toBe('sin_presencia')
    expect(result.finalState).toBeNull()
    expect(result.androidLiveState).toBe('READY_WAITING')
    expect(result.evidence.patientWaitSeconds).toBeNull()
  })

  it('classifies esperando_medico and tracks wait clock from max(start, firstPatientPresence)', () => {
    // Patient arrives 8 minutes early; wait clock must start at 14:00, not 13:52.
    const result = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      calls: [makeCall({ status: 'accepted' })],
      callEvents: [
        makeEvent('2026-12-29T13:52:00.000Z', 'signaling_connected', 'patient'),
      ],
      now: '2026-12-29T14:04:00.000Z',
    })
    expect(result.liveState).toBe('esperando_medico')
    expect(result.finalState).toBeNull()
    expect(result.androidLiveState).toBe('WAITING_DOCTOR')
    expect(result.evidence.patientWaitClockStartedAt).toBe('2026-12-29T14:00:00.000Z')
    expect(result.evidence.patientWaitSeconds).toBe(240)
    expect(result.hooks.shouldRealertDoctor).toBe(false)
  })

  it('classifies esperando_paciente when doctor is present before arrival tolerance expires', () => {
    const result = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      calls: [makeCall({ status: 'ringing' })],
      callEvents: [
        makeEvent('2026-12-29T14:01:00.000Z', 'signaling_connected', 'doctor'),
      ],
      now: '2026-12-29T14:08:00.000Z',
    })
    expect(result.liveState).toBe('esperando_paciente')
    expect(result.finalState).toBeNull()
    expect(result.androidLiveState).toBe('READY_WAITING')
  })

  it('classifies en_atencion when both patient and doctor are actively connected', () => {
    const result = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'in_progress' }),
      calls: [makeCall({ status: 'connected' })],
      callEvents: [
        makeEvent('2026-12-29T14:00:00.000Z', 'peer_connected', 'patient'),
        makeEvent('2026-12-29T14:01:00.000Z', 'peer_connected', 'doctor'),
      ],
      now: '2026-12-29T14:05:00.000Z',
    })
    expect(result.liveState).toBe('en_atencion')
    expect(result.finalState).toBeNull()
    expect(result.androidLiveState).toBe('IN_ATTENDANCE')
    expect(result.evidence.overlapSeconds).toBe(240)
    expect(result.evidence.patientWaitSeconds).toBe(60)
  })
})

describe('classifyAppointmentAttendance — thresholds T+5 / T+10 / T+15', () => {
  it('triggers doctor re-alert hook at T+5min, admin alert + patient options at T+10min, and closes at T+15min', () => {
    const baseInput = {
      appointment: makeAppointment({ isPaid: true }),
      calls: [makeCall({ status: 'accepted' })],
      callEvents: [
        makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'patient'),
      ],
    }

    const at4m59s = classifyAppointmentAttendance({ ...baseInput, now: '2026-12-29T14:04:59.000Z' })
    expect(at4m59s.liveState).toBe('esperando_medico')
    expect(at4m59s.milestonesTriggered).toEqual([])
    expect(at4m59s.hooks.shouldRealertDoctor).toBe(false)
    expect(at4m59s.hooks.shouldAlertAdmin).toBe(false)
    expect(at4m59s.hooks.showPatientWaitOptions).toBe(false)

    const at5m = classifyAppointmentAttendance({ ...baseInput, now: '2026-12-29T14:05:00.000Z' })
    expect(at5m.liveState).toBe('esperando_medico')
    expect(at5m.milestonesTriggered).toContain('doctor_realert_t5')
    expect(at5m.hooks.shouldRealertDoctor).toBe(true)
    expect(at5m.hooks.doctorRealertEligibleAt).toBe('2026-12-29T14:05:00.000Z')
    expect(at5m.hooks.shouldAlertAdmin).toBe(false)
    expect(at5m.hooks.showPatientWaitOptions).toBe(false)

    const at10m = classifyAppointmentAttendance({ ...baseInput, now: '2026-12-29T14:10:00.000Z' })
    expect(at10m.liveState).toBe('esperando_medico')
    expect(at10m.milestonesTriggered).toEqual(['doctor_realert_t5', 'admin_alert_t10', 'patient_options_t10'])
    expect(at10m.hooks.shouldRealertDoctor).toBe(true)
    expect(at10m.hooks.shouldAlertAdmin).toBe(true)
    expect(at10m.hooks.adminAlertReason).toBe('patient_waiting_over_threshold')
    expect(at10m.hooks.showPatientWaitOptions).toBe(true)
    expect(at10m.hooks.reviewCandidateForCompensation).toBe(false)

    const at15m = classifyAppointmentAttendance({ ...baseInput, now: '2026-12-29T14:15:00.000Z' })
    expect(at15m.liveState).toBeNull()
    expect(at15m.finalState).toBe('medico_ausente')
    expect(at15m.evidence.closureReason).toBe('patient_wait_timeout_doctor_absent')
    expect(at15m.evidence.closedAt).toBe('2026-12-29T14:15:00.000Z')
    expect(at15m.evidence.patientWaitSeconds).toBe(900)
    expect(at15m.milestonesTriggered).toEqual([
      'doctor_realert_t5',
      'admin_alert_t10',
      'patient_options_t10',
      'wait_closed_t15',
    ])
    expect(at15m.hooks.shouldAlertAdmin).toBe(true)
    expect(at15m.hooks.adminAlertReason).toBe('paid_medico_ausente')
    expect(at15m.hooks.showPatientWaitOptions).toBe(true)
    expect(at15m.hooks.reviewCandidateForCompensation).toBe(true)
  })
})

describe('classifyAppointmentAttendance — all final states & edge cases', () => {
  it('classifies atendida when verified overlap >= 60s and rejects partial overlap < 60s', () => {
    const partial59s = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'in_progress' }),
      calls: [makeCall({ status: 'ended', endedAt: '2026-12-29T14:06:00.000Z' })],
      callEvents: [
        makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'patient'),
        makeEvent('2026-12-29T14:02:59.000Z', 'user_left', 'patient'),
        makeEvent('2026-12-29T14:02:00.000Z', 'signaling_connected', 'doctor'),
        makeEvent('2026-12-29T14:05:00.000Z', 'user_left', 'doctor'),
      ],
      now: '2026-12-29T14:20:00.000Z',
    })
    expect(partial59s.evidence.overlapSeconds).toBe(59)
    expect(partial59s.finalState).toBe('ambigua')
    expect(partial59s.evidence.closureReason).toBe('partial_overlap_below_threshold')

    const exact60s = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'completed' }),
      calls: [makeCall({ status: 'ended', endedAt: '2026-12-29T14:06:00.000Z' })],
      callEvents: [
        makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'patient'),
        makeEvent('2026-12-29T14:03:00.000Z', 'user_left', 'patient'),
        makeEvent('2026-12-29T14:02:00.000Z', 'signaling_connected', 'doctor'),
        makeEvent('2026-12-29T14:05:00.000Z', 'user_left', 'doctor'),
      ],
      now: '2026-12-29T14:20:00.000Z',
    })
    expect(exact60s.evidence.overlapSeconds).toBe(60)
    expect(exact60s.finalState).toBe('atendida')
    expect(exact60s.evidence.closureReason).toBe('overlap_threshold_met')
  })

  it('classifies completed without overlap and without clinical act as ambigua, never atendida', () => {
    const withoutAct = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'completed' }),
      calls: [],
      callEvents: [],
      clinicalActs: [],
      now: '2026-12-29T15:00:00.000Z',
    })
    expect(withoutAct.finalState).toBe('ambigua')
    expect(withoutAct.evidence.closureReason).toBe('completed_without_sufficient_evidence')

    const withPrescription = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'completed' }),
      calls: [],
      callEvents: [],
      clinicalActs: [
        { kind: 'prescription', status: 'signed', createdAt: '2026-12-29T14:20:00.000Z' },
      ],
      now: '2026-12-29T15:00:00.000Z',
    })
    expect(withPrescription.finalState).toBe('atendida')
    expect(withPrescription.evidence.closureReason).toBe('clinical_act_linked')
    expect(withPrescription.evidence.linkedClinicalActsCount).toBe(1)
    expect(withPrescription.evidence.linkedClinicalActKinds).toEqual(['prescription'])
  })

  it('reproduces 2026-12-29 case 1 (patient 13:00-13:47, doctor 0 events, status confirmed -> medico_ausente)', () => {
    const result = classifyAppointmentAttendance({
      appointment: makeAppointment({
        startTime: '2026-12-29T13:00:00.000Z',
        endTime: '2026-12-29T13:30:00.000Z',
        status: 'confirmed',
        isPaid: true,
      }),
      calls: [makeCall({ status: 'accepted', createdAt: '2026-12-29T12:59:00.000Z' })],
      callEvents: [
        makeEvent('2026-12-29T13:00:00.000Z', 'signaling_connected', 'patient'),
        makeEvent('2026-12-29T13:20:00.000Z', 'quality_report', 'patient'),
        makeEvent('2026-12-29T13:47:00.000Z', 'debug_log', 'patient', {
          payload: {
            source: 'UnifiedVideoCall',
            message: 'Desmontando componente de videollamada',
            payload: { userType: 'patient' },
          },
        }),
      ],
      now: '2026-12-29T14:00:00.000Z',
    })
    expect(result.finalState).toBe('medico_ausente')
    expect(result.evidence.closedAt).toBe('2026-12-29T13:15:00.000Z')
    expect(result.evidence.firstPatientPresenceAt).toBe('2026-12-29T13:00:00.000Z')
    expect(result.evidence.firstDoctorPresenceAt).toBeNull()
    expect(result.hooks.shouldAlertAdmin).toBe(true)
    expect(result.hooks.adminAlertReason).toBe('paid_medico_ausente')
  })

  it('reproduces 2026-12-29 case 2 (patient 14:00-14:10, doctor 14:28-14:33, status in_progress -> sin_match)', () => {
    const result = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'in_progress', isPaid: true }),
      calls: [makeCall({ status: 'connected' })],
      callEvents: [
        makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'patient'),
        makeEvent('2026-12-29T14:05:00.000Z', 'ice_state_change', 'patient'),
        makeEvent('2026-12-29T14:10:00.000Z', 'user_left', 'patient'),
        makeEvent('2026-12-29T14:28:00.000Z', 'signaling_connected', 'doctor'),
        makeEvent('2026-12-29T14:33:00.000Z', 'user_left', 'doctor'),
      ],
      now: '2026-12-29T14:40:00.000Z',
    })
    expect(result.finalState).toBe('sin_match')
    expect(result.evidence.overlapSeconds).toBe(0)
    expect(result.evidence.patientArrivedWithinTolerance).toBe(true)
    expect(result.evidence.doctorArrivedWithinTolerance).toBe(false)
    expect(result.evidence.closureReason).toBe('both_entered_without_overlap')
    expect(result.hooks.shouldAlertAdmin).toBe(true)
    expect(result.hooks.adminAlertReason).toBe('paid_sin_match')
  })

  it('classifies paciente_ausente symmetrically at start+15min when only doctor entered', () => {
    const result = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      calls: [makeCall({ status: 'ringing' })],
      callEvents: [
        makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'doctor'),
        makeEvent('2026-12-29T14:15:30.000Z', 'user_left', 'doctor'),
      ],
      now: '2026-12-29T14:16:00.000Z',
    })
    expect(result.finalState).toBe('paciente_ausente')
    expect(result.evidence.closedAt).toBe('2026-12-29T14:15:00.000Z')
    expect(result.evidence.closureReason).toBe('doctor_wait_timeout_patient_absent')
  })

  it('classifies ambos_ausentes when neither participant entered and window closed', () => {
    const result = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      calls: [],
      callEvents: [],
      now: '2026-12-29T14:31:00.000Z',
    })
    expect(result.finalState).toBe('ambos_ausentes')
    expect(result.evidence.closedAt).toBe(BASE_END)
    expect(result.evidence.closureReason).toBe('window_closed_no_presence')
  })

  it('handles late arrival inside window (wait clock starts at late arrival) vs outside window', () => {
    // Patient arrives 10 min late (inside 15 min tolerance): wait clock starts at 14:10 -> closes at 14:25.
    const lateInsideStillWaiting = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      calls: [makeCall({ status: 'accepted' })],
      callEvents: [makeEvent('2026-12-29T14:10:00.000Z', 'signaling_connected', 'patient')],
      now: '2026-12-29T14:20:00.000Z',
    })
    expect(lateInsideStillWaiting.liveState).toBe('esperando_medico')
    expect(lateInsideStillWaiting.evidence.patientArrivedWithinTolerance).toBe(true)
    expect(lateInsideStillWaiting.evidence.patientWaitClockStartedAt).toBe('2026-12-29T14:10:00.000Z')
    expect(lateInsideStillWaiting.evidence.patientWaitSeconds).toBe(600)
    expect(lateInsideStillWaiting.hooks.showPatientWaitOptions).toBe(true)

    const lateInsideTimedOut = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      calls: [makeCall({ status: 'accepted' })],
      callEvents: [makeEvent('2026-12-29T14:10:00.000Z', 'signaling_connected', 'patient')],
      now: '2026-12-29T14:25:00.000Z',
    })
    expect(lateInsideTimedOut.finalState).toBe('medico_ausente')
    expect(lateInsideTimedOut.evidence.closedAt).toBe('2026-12-29T14:25:00.000Z')

    // Patient arrives outside 15 min tolerance (14:20) after doctor waited 14:00-14:16 -> sin_match.
    const lateOutside = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      calls: [makeCall({ status: 'ended', endedAt: '2026-12-29T14:25:00.000Z' })],
      callEvents: [
        makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'doctor'),
        makeEvent('2026-12-29T14:16:00.000Z', 'user_left', 'doctor'),
        makeEvent('2026-12-29T14:20:00.000Z', 'signaling_connected', 'patient'),
        makeEvent('2026-12-29T14:25:00.000Z', 'user_left', 'patient'),
      ],
      now: '2026-12-29T14:35:00.000Z',
    })
    expect(lateOutside.finalState).toBe('sin_match')
    expect(lateOutside.evidence.patientArrivedWithinTolerance).toBe(false)
    expect(lateOutside.evidence.doctorArrivedWithinTolerance).toBe(true)
  })

  it('classifies ambigua when events lack role attribution or manual no_show lacks evidence', () => {
    const missingRole = classifyAppointmentAttendance({
      appointment: makeAppointment(),
      calls: [makeCall({ status: 'ended', endedAt: '2026-12-29T14:15:00.000Z' })],
      callEvents: [
        makeEvent('2026-12-29T14:01:00.000Z', 'join_succeeded'),
        makeEvent('2026-12-29T14:05:00.000Z', 'first_remote_media'),
      ],
      now: '2026-12-29T14:40:00.000Z',
    })
    expect(missingRole.finalState).toBe('ambigua')
    expect(missingRole.evidence.closureReason).toBe('unattributed_presence_events')
    expect(missingRole.evidence.unattributedPresenceEvents).toBe(2)

    const unverifiedNoShow = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'no_show' }),
      calls: [],
      callEvents: [],
      now: '2026-12-29T14:40:00.000Z',
    })
    expect(unverifiedNoShow.finalState).toBe('ambigua')
    expect(unverifiedNoShow.evidence.closureReason).toBe('no_show_without_presence_evidence')

    const sessionOnlyWithoutRoleEvents = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'confirmed' }),
      telemedicineSessions: [
        {
          id: 'sess-1',
          appointmentId: '00000000-0000-4000-8000-000000000001',
          status: 'completed',
          startedAt: '2026-12-29T14:00:00.000Z',
          endedAt: '2026-12-29T14:20:00.000Z',
          durationSeconds: 1200,
        },
      ],
      now: '2026-12-29T14:40:00.000Z',
    })
    expect(sessionOnlyWithoutRoleEvents.finalState).toBe('ambigua')
    expect(sessionOnlyWithoutRoleEvents.evidence.closureReason).toBe('unattributed_session_activity')
  })

  it('is idempotent and resilient against duplicate, late, and out-of-order events', () => {
    const cleanEvents: AttendanceCallEventInput[] = [
      makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'patient'),
      makeEvent('2026-12-29T14:01:00.000Z', 'peer_connected', 'doctor'),
      makeEvent('2026-12-29T14:01:05.000Z', 'first_remote_media', 'patient'),
      makeEvent('2026-12-29T14:05:00.000Z', 'quality_report', 'patient'),
      makeEvent('2026-12-29T14:05:00.000Z', 'quality_report', 'doctor'),
      makeEvent('2026-12-29T14:06:00.000Z', 'user_left', 'patient'),
      makeEvent('2026-12-29T14:06:10.000Z', 'user_left', 'doctor'),
    ]

    // Out of order + duplicates + an impossible future event (must be ignored)
    const messyEvents: AttendanceCallEventInput[] = [
      cleanEvents[6],
      cleanEvents[3],
      cleanEvents[0],
      cleanEvents[0],
      cleanEvents[4],
      cleanEvents[2],
      cleanEvents[1],
      cleanEvents[5],
      cleanEvents[4],
      makeEvent('2026-12-30T10:00:00.000Z', 'quality_report', 'patient'),
    ]

    const call = makeCall({ status: 'ended', endedAt: '2026-12-29T14:06:15.000Z' })
    const now = '2026-12-29T14:40:00.000Z'

    const cleanResult = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'completed' }),
      calls: [call],
      callEvents: cleanEvents,
      now,
    })
    const messyResult = classifyAppointmentAttendance({
      appointment: makeAppointment({ status: 'completed' }),
      calls: [call],
      callEvents: messyEvents,
      now,
    })

    expect(messyResult).toEqual(cleanResult)
    expect(cleanResult.finalState).toBe('atendida')
    expect(cleanResult.evidence.overlapSeconds).toBe(300)

    const intervals = buildRolePresenceIntervals({
      calls: [call],
      callEvents: messyEvents,
      scheduledStartMs: Date.parse(BASE_START),
      scheduledEndMs: Date.parse(BASE_END),
      nowMs: Date.parse(now),
      policy: DEFAULT_ATTENDANCE_POLICY,
    })
    expect(intervals.totalConsideredEvents).toBe(cleanEvents.length)
  })
})

describe('summarizeAttendanceDenominator', () => {
  it('excludes QA, unpaid, and cancelled appointments from operational paid counts', () => {
    const attended = classifyAppointmentAttendance({
      appointment: makeAppointment({ id: 'a-1', isPaid: true, isQa: false }),
      clinicalActs: [{ kind: 'medical_record', createdAt: '2026-12-29T14:20:00.000Z' }],
      now: '2026-12-29T15:00:00.000Z',
    })
    const doctorAbsent = classifyAppointmentAttendance({
      appointment: makeAppointment({ id: 'a-2', isPaid: true, isQa: false }),
      calls: [makeCall({ id: 'c-2', status: 'accepted' })],
      callEvents: [makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'patient', { callId: 'c-2' })],
      now: '2026-12-29T14:20:00.000Z',
    })
    const qaAppointment = classifyAppointmentAttendance({
      appointment: makeAppointment({ id: 'a-qa', isPaid: true, isQa: true }),
      calls: [makeCall({ id: 'c-qa', status: 'accepted' })],
      callEvents: [makeEvent('2026-12-29T14:00:00.000Z', 'signaling_connected', 'patient', { callId: 'c-qa' })],
      now: '2026-12-29T14:20:00.000Z',
    })
    const unpaidAppointment = classifyAppointmentAttendance({
      appointment: makeAppointment({ id: 'a-unpaid', isPaid: false, isQa: false }),
      now: '2026-12-29T15:00:00.000Z',
    })
    const cancelledAppointment = classifyAppointmentAttendance({
      appointment: makeAppointment({ id: 'a-cancel', status: 'cancelled', isPaid: true, isQa: false }),
      now: '2026-12-29T15:00:00.000Z',
    })

    const summary = summarizeAttendanceDenominator([
      attended,
      doctorAbsent,
      qaAppointment,
      unpaidAppointment,
      cancelledAppointment,
    ])

    expect(summary.paidTotal).toBe(2)
    expect(summary.atendida).toBe(1)
    expect(summary.medico_ausente).toBe(1)
    expect(summary.paciente_ausente).toBe(0)
    expect(summary.ambos_ausentes).toBe(0)
    expect(summary.sin_match).toBe(0)
    expect(summary.ambigua).toBe(0)
    expect(summary.qaExcluded).toBe(1)
    expect(summary.unpaidExcluded).toBe(1)
    expect(summary.cancelledExcluded).toBe(1)
    expect(summary.alertsCount).toBe(1)
  })
})
