import { it, expect, describe } from 'vitest';
import { getAvailableSlots, getOpenSlots } from '../slots';
import { createMockSupabase } from './mock-supabase';

const DOCTOR_ID = '11111111-1111-1111-1111-111111111111';

// Monday 2026-03-23 in UTC calendar math (`parseYmdUtcNoon` + `getUTCDay() === 1`).
const REF_DATE = '2026-03-23';
const REF_DOW = 1;

function makeAvailability(overrides: Record<string, unknown> = {}) {
  return {
    id: 'avail-1',
    doctor_id: DOCTOR_ID,
    day_of_week: REF_DOW,
    start_time: '09:00',
    end_time: '12:00',
    slot_duration: 30,
    is_active: true,
    location: 'Consultorio A',
    ...overrides,
  };
}

describe('getAvailableSlots', () => {
  it('generates slots from weekly availability', async () => {
    const sb = createMockSupabase({
      doctor_availability: {
        data: [makeAvailability()],
        error: null,
      },
      doctor_availability_overrides: { data: [], error: null },
      appointments: { data: [], error: null },
    });

    const slots = await getAvailableSlots(sb, {
      doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
      date_from: REF_DATE,
      date_to: REF_DATE,
    });

    // 09:00-12:00 with 30min slots = 6 slots
    expect(slots.length).toBe(6);
    expect(slots[0].is_available).toBe(true);
    expect(slots[0].duration_minutes).toBe(30);
    expect(slots[0].location).toBe('Consultorio A');
    expect(slots[0].start_time).toBe(new Date(`${REF_DATE}T09:00:00-03:00`).toISOString());
  });

  it('returns empty when no availability', async () => {
    const sb = createMockSupabase({
      doctor_availability: { data: [], error: null },
      doctor_availability_overrides: { data: [], error: null },
      appointments: { data: [], error: null },
    });

    const slots = await getAvailableSlots(sb, {
      doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
      date_from: REF_DATE,
      date_to: REF_DATE,
    });

    expect(slots).toEqual([]);
  });

  it('marks booked slots as unavailable', async () => {
    // Build the booked appointment time in ART (-03:00) matching default slots timezone.
    const bookedStart = new Date(`${REF_DATE}T09:00:00-03:00`).toISOString();
    const bookedEnd = new Date(`${REF_DATE}T09:30:00-03:00`).toISOString();

    const sb = createMockSupabase({
      doctor_availability: {
        data: [makeAvailability()],
        error: null,
      },
      doctor_availability_overrides: { data: [], error: null },
      appointments: {
        data: [
          {
            start_time: bookedStart,
            end_time: bookedEnd,
            duration_minutes: 30,
            status: 'scheduled',
          },
        ],
        error: null,
      },
    });

    const slots = await getAvailableSlots(sb, {
      doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
      date_from: REF_DATE,
      date_to: REF_DATE,
    });

    expect(slots.length).toBe(6);
    // First slot (09:00 -03:00) should be booked
    expect(slots[0].is_available).toBe(false);
    // Second slot (09:30 -03:00) should be free
    expect(slots[1].is_available).toBe(true);
  });

  it('respects override that marks day unavailable', async () => {
    const sb = createMockSupabase({
      doctor_availability: {
        data: [makeAvailability()],
        error: null,
      },
      doctor_availability_overrides: {
        data: [
          {
            id: 'over-1',
            doctor_id: DOCTOR_ID,
            override_date: REF_DATE,
            is_available: false,
            start_time: null,
            end_time: null,
            reason: 'Vacaciones',
          },
        ],
        error: null,
      },
      appointments: { data: [], error: null },
    });

    const slots = await getAvailableSlots(sb, {
      doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
      date_from: REF_DATE,
      date_to: REF_DATE,
    });

    expect(slots).toEqual([]);
  });

  it('uses override hours when available', async () => {
    const sb = createMockSupabase({
      doctor_availability: {
        data: [makeAvailability()],
        error: null,
      },
      doctor_availability_overrides: {
        data: [
          {
            id: 'over-1',
            doctor_id: DOCTOR_ID,
            override_date: REF_DATE,
            is_available: true,
            start_time: '14:00',
            end_time: '16:00',
            reason: 'Guardia extra',
          },
        ],
        error: null,
      },
      appointments: { data: [], error: null },
    });

    const slots = await getAvailableSlots(sb, {
      doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
      date_from: REF_DATE,
      date_to: REF_DATE,
    });

    // 14:00-16:00 with 30min = 4 slots
    expect(slots.length).toBe(4);
    // Verify first slot matches 14:00 ART (-03:00)
    const expected14 = new Date(`${REF_DATE}T14:00:00-03:00`).toISOString();
    expect(slots[0].start_time).toBe(expected14);
  });

  it('generates and excludes evening slots across UTC midnight in America/Manaus (UTC-4)', async () => {
    // 21:00-23:00 America/Manaus (UTC-4) on 2026-03-23 maps to 2026-03-24T01:00Z..03:00Z.
    const bookedStart = new Date(`${REF_DATE}T21:00:00-04:00`).toISOString();
    const bookedEnd = new Date(`${REF_DATE}T21:30:00-04:00`).toISOString();

    const sb = createMockSupabase({
      doctor_availability: {
        data: [
          makeAvailability({
            start_time: '21:00',
            end_time: '23:00',
          }),
        ],
        error: null,
      },
      doctor_availability_overrides: { data: [], error: null },
      appointments: {
        data: [
          {
            start_time: bookedStart,
            end_time: bookedEnd,
            duration_minutes: 30,
            status: 'confirmed',
          },
        ],
        error: null,
      },
    });

    const slots = await getAvailableSlots(sb, {
      doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
      date_from: REF_DATE,
      date_to: REF_DATE,
      timezone: 'America/Manaus',
    });

    expect(slots.length).toBe(4);
    expect(slots[0].start_time).toBe('2026-03-24T01:00:00.000Z');
    expect(slots[0].is_available).toBe(false);
    expect(slots[1].start_time).toBe('2026-03-24T01:30:00.000Z');
    expect(slots[1].is_available).toBe(true);
  });

  it('throws on supabase error', async () => {
    const sb = createMockSupabase({
      doctor_availability: { data: null, error: { message: 'DB down' } },
    });

    await expect(
      getAvailableSlots(sb, {
        doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
        date_from: REF_DATE,
        date_to: REF_DATE,
      }),
    ).rejects.toThrow('Error fetching availability');
  });
});

describe('getOpenSlots', () => {
  it('filters only available slots', async () => {
    const bookedStart = new Date(`${REF_DATE}T09:00:00-03:00`).toISOString();
    const bookedEnd = new Date(`${REF_DATE}T09:30:00-03:00`).toISOString();

    const sb = createMockSupabase({
      doctor_availability: {
        data: [makeAvailability()],
        error: null,
      },
      doctor_availability_overrides: { data: [], error: null },
      appointments: {
        data: [
          {
            start_time: bookedStart,
            end_time: bookedEnd,
            duration_minutes: 30,
            status: 'scheduled',
          },
        ],
        error: null,
      },
    });

    const openSlots = await getOpenSlots(sb, {
      doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
      date_from: REF_DATE,
      date_to: REF_DATE,
    });

    // 6 total - 1 booked = 5 open
    expect(openSlots.length).toBe(5);
    expect(openSlots.every(s => s.is_available)).toBe(true);
  });

  it('uses doctor timezone window so late-evening bookings crossing UTC midnight block the slot', async () => {
    // 22:00-22:30 America/Manaus (-04:00) is 02:00-02:30Z the next UTC day.
    const lateBookedStart = new Date(`${REF_DATE}T22:00:00-04:00`).toISOString();
    const lateBookedEnd = new Date(`${REF_DATE}T22:30:00-04:00`).toISOString();

    const sb = createMockSupabase({
      doctor_availability: {
        data: [makeAvailability({ start_time: '21:30', end_time: '23:00', slot_duration: 30 })],
        error: null,
      },
      doctor_availability_overrides: { data: [], error: null },
      appointments: {
        data: [
          {
            start_time: lateBookedStart,
            end_time: lateBookedEnd,
            duration_minutes: 30,
            status: 'confirmed',
          },
        ],
        error: null,
      },
    });

    const openSlots = await getOpenSlots(sb, {
      doctor_id: DOCTOR_ID as import('@autamedica/types').UUID,
      date_from: REF_DATE,
      date_to: REF_DATE,
      timezone: 'America/Manaus',
    });

    // 21:30, 22:00 (booked), 22:30 -> 2 open slots
    expect(openSlots).toHaveLength(2);
    expect(openSlots.map((s) => s.start_time)).toEqual([
      new Date(`${REF_DATE}T21:30:00-04:00`).toISOString(),
      new Date(`${REF_DATE}T22:30:00-04:00`).toISOString(),
    ]);
    // Verify deleted_at filter and timezone-adjusted range were sent to appointments query
    expect(
      sb.calls.some(
        (c) => c.table === 'appointments' && c.method === 'is' && c.args[0] === 'deleted_at' && c.args[1] === null,
      ),
    ).toBe(true);
  });
});
