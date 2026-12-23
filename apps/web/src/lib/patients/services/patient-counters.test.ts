import { describe, expect, it } from 'vitest';
import {
  classifyAppointmentBucket,
  computeAppointmentCounters,
  computeDocumentsCounters,
  computeMedicalHistoryTabCounters,
  computeTelemedicineAppointmentCounters,
  countUnreadDoctorMessages,
  countUnreadNotifications,
  filterAppointmentsByBucket,
  getEffectiveAppointmentStatus,
  selectNextUpcomingAppointment,
  type AppointmentFilterBucket,
} from './patient-counters';

const NOW_MS = Date.parse('2026-12-21T15:00:00Z');

describe('patient-counters (Issue #1060)', () => {
  it('returns all zeros for empty appointment list', () => {
    const counters = computeAppointmentCounters([], NOW_MS);
    expect(counters).toEqual({
      total: 0,
      live: 0,
      upcoming: 0,
      pendingPayment: 0,
      active: 0,
      completed: 0,
      cancelled: 0,
      missed: 0,
    });
    expect(selectNextUpcomingAppointment([], NOW_MS)).toBeNull();
  });

  it('returns exact counts for single-item appointment list', () => {
    const single = [
      { id: 'only-1', status: 'confirmed' as const, start_time: '2026-12-22T15:00:00Z', end_time: null, duration_minutes: 30 },
    ];
    const counters = computeAppointmentCounters(single, NOW_MS);
    expect(counters).toEqual({
      total: 1,
      live: 0,
      upcoming: 1,
      pendingPayment: 0,
      active: 1,
      completed: 0,
      cancelled: 0,
      missed: 0,
    });
    expect(filterAppointmentsByBucket(single, 'upcoming', NOW_MS)).toHaveLength(1);
    expect(selectNextUpcomingAppointment(single, NOW_MS)?.id).toBe('only-1');
  });

  it('maintains 1:1 parity between counters and filtered appointment buckets across every status', () => {
    const sample = [
      { id: '1', status: 'payment_pending' as const, start_time: '2026-12-22T15:00:00Z', end_time: null, duration_minutes: 30 },
      { id: '2', status: 'scheduled' as const, start_time: '2026-12-23T15:00:00Z', end_time: null, duration_minutes: 30 },
      { id: '3', status: 'confirmed' as const, start_time: '2026-12-24T15:00:00Z', end_time: null, duration_minutes: 30 },
      { id: '4', status: 'in_progress' as const, start_time: '2026-12-21T14:50:00Z', end_time: null, duration_minutes: 30 },
      { id: '5', status: 'completed' as const, start_time: '2026-12-10T15:00:00Z', end_time: null, duration_minutes: 30 },
      { id: '6', status: 'cancelled' as const, start_time: '2026-12-12T15:00:00Z', end_time: null, duration_minutes: 30 },
      { id: '7', status: 'no_show' as const, start_time: '2026-12-11T15:00:00Z', end_time: null, duration_minutes: 30 },
      // Past-due scheduled appointment (>2h after end_time) must be classified as missed/expired, NOT upcoming!
      { id: '8', status: 'scheduled' as const, start_time: '2026-12-20T10:00:00Z', end_time: null, duration_minutes: 30 },
    ];

    const counters = computeAppointmentCounters(sample, NOW_MS);
    expect(counters.total).toBe(8);
    expect(counters.pendingPayment).toBe(1);
    expect(counters.upcoming).toBe(3); // ids 1, 2, 3
    expect(counters.live).toBe(1); // id 4
    expect(counters.active).toBe(4); // upcoming + live
    expect(counters.completed).toBe(1); // id 5
    expect(counters.cancelled).toBe(1); // id 6
    expect(counters.missed).toBe(2); // id 7 (no_show) + id 8 (expired)
    expect(
      counters.live + counters.upcoming + counters.completed + counters.cancelled + counters.missed,
    ).toBe(counters.total);

    expect(getEffectiveAppointmentStatus(sample[7], NOW_MS)).toBe('expired');
    expect(classifyAppointmentBucket(sample[7], NOW_MS)).toBe('missed');

    const buckets: AppointmentFilterBucket[] = ['all', 'upcoming', 'live', 'completed', 'cancelled', 'missed'];
    for (const bucket of buckets) {
      const filtered = filterAppointmentsByBucket(sample, bucket, NOW_MS);
      const expected =
        bucket === 'all'
          ? counters.total
          : bucket === 'upcoming'
            ? counters.upcoming
            : bucket === 'live'
              ? counters.live
              : bucket === 'completed'
                ? counters.completed
                : bucket === 'cancelled'
                  ? counters.cancelled
                  : counters.missed;
      expect(filtered.length).toBe(expected);
    }
  });

  it('updates counters immediately after cancelling or completing an appointment', () => {
    const initial = [
      { id: 'a', status: 'confirmed' as const, start_time: '2026-12-22T15:00:00Z', end_time: null, duration_minutes: 30 },
      { id: 'b', status: 'scheduled' as const, start_time: '2026-12-23T15:00:00Z', end_time: null, duration_minutes: 30 },
    ];
    const before = computeAppointmentCounters(initial, NOW_MS);
    expect(before.upcoming).toBe(2);
    expect(before.cancelled).toBe(0);
    expect(before.completed).toBe(0);

    const afterCancel = initial.map((apt) =>
      apt.id === 'a' ? { ...apt, status: 'cancelled' as const } : apt,
    );
    const after = computeAppointmentCounters(afterCancel, NOW_MS);
    expect(after.upcoming).toBe(1);
    expect(after.cancelled).toBe(1);
    expect(after.total).toBe(2);

    const afterComplete = afterCancel.map((apt) =>
      apt.id === 'b' ? { ...apt, status: 'completed' as const } : apt,
    );
    const completedState = computeAppointmentCounters(afterComplete, NOW_MS);
    expect(completedState.upcoming).toBe(0);
    expect(completedState.cancelled).toBe(1);
    expect(completedState.completed).toBe(1);
    expect(completedState.active).toBe(0);
    expect(selectNextUpcomingAppointment(afterComplete, NOW_MS)).toBeNull();
  });

  it('selects in_progress appointment first, otherwise earliest future scheduled/confirmed', () => {
    const withLive = [
      { id: 'future', status: 'confirmed' as const, start_time: '2026-12-22T12:00:00Z', end_time: null, duration_minutes: 30 },
      { id: 'live', status: 'in_progress' as const, start_time: '2026-12-21T14:55:00Z', end_time: null, duration_minutes: 30 },
    ];
    expect(selectNextUpcomingAppointment(withLive, NOW_MS)?.id).toBe('live');

    const onlyFuture = [
      { id: 'cancelled', status: 'cancelled' as const, start_time: '2026-12-21T16:00:00Z', end_time: null, duration_minutes: 30 },
      { id: 'past', status: 'scheduled' as const, start_time: '2026-12-20T10:00:00Z', end_time: null, duration_minutes: 30 },
      { id: 'later', status: 'scheduled' as const, start_time: '2026-12-24T12:00:00Z', end_time: null, duration_minutes: 30 },
      { id: 'sooner', status: 'confirmed' as const, start_time: '2026-12-22T09:00:00Z', end_time: null, duration_minutes: 30 },
    ];
    expect(selectNextUpcomingAppointment(onlyFuture, NOW_MS)?.id).toBe('sooner');
  });

  it('counts unread notifications before/after reading and document totals before/after uploading', () => {
    const notifications = [
      { id: 'n1', read_at: null as string | null },
      { id: 'n2', read_at: '2026-12-20T10:00:00Z' as string | null },
      { id: 'n3', read_at: undefined as string | null | undefined },
    ];
    expect(countUnreadNotifications(notifications)).toBe(2);

    const afterReadOne = notifications.map((n) =>
      n.id === 'n1' ? { ...n, read_at: '2026-12-21T15:05:00Z' } : n,
    );
    expect(countUnreadNotifications(afterReadOne)).toBe(1);

    const afterReadAll = afterReadOne.map((n) => ({
      ...n,
      read_at: n.read_at ?? '2026-12-21T15:06:00Z',
    }));
    expect(countUnreadNotifications(afterReadAll)).toBe(0);

    const docsBefore = computeDocumentsCounters({ reportsCount: 2, certificatesCount: 1, archivedCount: 3 });
    expect(docsBefore).toEqual({
      reports: 2,
      certificates: 1,
      archived: 3,
      total: 6,
    });

    const docsAfterUpload = computeDocumentsCounters({
      reportsCount: docsBefore.reports + 1,
      certificatesCount: docsBefore.certificates,
      archivedCount: docsBefore.archived,
    });
    expect(docsAfterUpload.total).toBe(7);
  });

  it('computes telemedicine counters consistently with telemedicine filter views', () => {
    const mixed = [
      { id: 'clinic-1', type: 'consultation' as const, meeting_url: null, status: 'confirmed' as const, start_time: '2026-12-22T15:00:00Z', end_time: null, duration_minutes: 30 },
      { id: 'tele-upcoming', type: 'telemedicine' as const, meeting_url: null, status: 'confirmed' as const, start_time: '2026-12-23T15:00:00Z', end_time: null, duration_minutes: 30 },
      { id: 'tele-live', type: 'consultation' as const, meeting_url: '/patients/telemedicine?appointmentId=tele-live', status: 'in_progress' as const, start_time: '2026-12-21T14:50:00Z', end_time: null, duration_minutes: 30 },
      { id: 'tele-expired', type: 'telemedicine' as const, meeting_url: null, status: 'scheduled' as const, start_time: '2026-12-20T10:00:00Z', end_time: null, duration_minutes: 30 },
    ];

    const teleCounters = computeTelemedicineAppointmentCounters(mixed, NOW_MS);
    expect(teleCounters).toEqual({
      total: 3,
      live: 1,
      upcoming: 1,
      pendingPayment: 0,
      active: 2,
      completed: 0,
      cancelled: 0,
      missed: 1,
    });
  });

  it('counts unread doctor chat replies and medical history tabs accurately', () => {
    const chatMessages = [
      { role: 'doctor', createdAt: '2026-12-21T14:00:00Z' },
      { role: 'patient', createdAt: '2026-12-21T14:10:00Z' },
      { role: 'doctor', createdAt: '2026-12-21T14:20:00Z' },
      { role: 'doctor', createdAt: '2026-12-21T14:30:00Z' },
    ];

    expect(countUnreadDoctorMessages(chatMessages)).toBe(2);
    expect(countUnreadDoctorMessages(chatMessages, Date.parse('2026-12-21T14:25:00Z'))).toBe(1);
    expect(countUnreadDoctorMessages(chatMessages, Date.parse('2026-12-21T14:30:00Z'))).toBe(0);
    expect(countUnreadDoctorMessages([{ role: 'patient', createdAt: '2026-12-21T14:00:00Z' }])).toBe(0);

    expect(
      computeMedicalHistoryTabCounters({
        prescriptionsCount: 4,
        certificatesCount: 2,
        ordersCount: -1,
      }),
    ).toEqual({
      prescriptions: 4,
      certificates: 2,
      orders: 0,
      total: 6,
    });
  });
});
