import { describe, expect, it } from 'vitest';
import {
  filterExpiringPrescriptions,
  resolvePrescriptionDaysLeft,
} from './expiring-prescriptions';

const NOW_MS = Date.parse('2026-12-13T12:00:00.000Z');

describe('resolvePrescriptionDaysLeft & filterExpiringPrescriptions', () => {
  it('excludes newly issued active prescriptions whose dispense_window_end is 30 days away', () => {
    const issued = [
      {
        id: 'rx-active-fresh',
        status: 'active',
        created_at: '2026-12-13T11:00:00.000Z',
        clinical_data: { medication: 'Enalapril 10mg' },
      },
    ];
    const windowMap = new Map<string, string | null>([
      ['rx-active-fresh', '2027-01-12'],
    ]);

    expect(
      resolvePrescriptionDaysLeft(issued[0], '2027-01-12', NOW_MS),
    ).toBe(30);
    expect(filterExpiringPrescriptions(issued, windowMap, 7, NOW_MS)).toEqual([]);
  });

  it('includes active, sent, and signed prescriptions expiring within 0..7 days sorted ascending', () => {
    const prescriptions = [
      {
        id: 'rx-sent-5d',
        status: 'sent',
        created_at: '2026-11-18T10:00:00.000Z',
        clinical_data: { medication: 'Losartan' },
      },
      {
        id: 'rx-active-0d',
        status: 'active',
        created_at: '2026-11-13T10:00:00.000Z',
        clinical_data: { medication: 'Metformina' },
      },
      {
        id: 'rx-signed-2d',
        status: 'signed',
        created_at: '2026-11-15T10:00:00.000Z',
        clinical_data: { expiring_in_days: 2, medication: 'Atorvastatina' },
      },
      {
        id: 'rx-active-8d',
        status: 'active',
        created_at: '2026-11-21T10:00:00.000Z',
        clinical_data: { medication: 'Levotiroxina' },
      },
    ];
    const windowMap = new Map<string, string | null>([
      ['rx-sent-5d', '2026-12-18'],
      ['rx-active-0d', '2026-12-13'],
      ['rx-active-8d', '2026-12-21'],
    ]);

    const filtered = filterExpiringPrescriptions(
      prescriptions,
      windowMap,
      7,
      NOW_MS,
    );
    expect(filtered.map((item) => [item.id, item.daysLeft])).toEqual([
      ['rx-active-0d', 0],
      ['rx-signed-2d', 2],
      ['rx-sent-5d', 5],
    ]);
  });

  it('excludes already-expired prescriptions cleanly', () => {
    const expired = [
      {
        id: 'rx-expired',
        status: 'active',
        created_at: '2026-11-01T10:00:00.000Z',
        clinical_data: {},
      },
    ];
    const windowMap = new Map<string, string | null>([
      ['rx-expired', '2026-12-12'],
    ]);

    expect(resolvePrescriptionDaysLeft(expired[0], '2026-12-12', NOW_MS)).toBe(
      -1,
    );
    expect(filterExpiringPrescriptions(expired, windowMap, 7, NOW_MS)).toEqual(
      [],
    );
  });

  it('returns null and excludes rows without expiry metadata instead of fabricating 5 days', () => {
    const unannotated = [
      {
        id: 'rx-no-expiry',
        status: 'active',
        created_at: '2026-12-13T10:00:00.000Z',
        clinical_data: { medication: 'Ibuprofeno' },
      },
    ];

    expect(
      resolvePrescriptionDaysLeft(unannotated[0], undefined, NOW_MS),
    ).toBeNull();
    expect(
      filterExpiringPrescriptions(unannotated, new Map(), 7, NOW_MS),
    ).toEqual([]);
  });

  it('falls back to clinical_data.expiration_date and created_at + duration_days when dispense_window_end is absent', () => {
    const clinicalDateRow = {
      id: 'rx-clinical-date',
      created_at: '2026-11-20T12:00:00.000Z',
      clinical_data: { expiration_date: '2026-12-17' },
    };
    const durationRow = {
      id: 'rx-duration',
      created_at: '2026-11-20T12:00:00.000Z',
      clinical_data: { duration_days: 26 },
    };

    expect(
      resolvePrescriptionDaysLeft(clinicalDateRow, null, NOW_MS),
    ).toBe(4);
    expect(resolvePrescriptionDaysLeft(durationRow, null, NOW_MS)).toBe(3);

    const filtered = filterExpiringPrescriptions(
      [clinicalDateRow, durationRow],
      undefined,
      7,
      NOW_MS,
    );
    expect(filtered.map((item) => [item.id, item.daysLeft])).toEqual([
      ['rx-duration', 3],
      ['rx-clinical-date', 4],
    ]);
  });
});
