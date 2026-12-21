import { describe, expect, it, vi } from 'vitest';
import { canIssueDocument, canScheduleAppointment } from './clinical-approval';

const slot = { day_of_week: 1, start_time: '09:00:00', end_time: '12:00:00', slot_duration: 30 };
const template = Array.from({ length: 7 }, (_, day_of_week) => ({
  ...slot, day_of_week, start_time: '00:00:00', end_time: '23:59:00',
}));

describe('doctor write access', () => {
  it.each(['prescription', 'certificate', 'medical_order'] as const)('requires explicit approval for %s', async (kind) => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: true, error: { code: '42501' } })
      .mockRejectedValueOnce(new Error('offline'));
    const auth = { supabase: { rpc: (name: string, args: unknown) =>
      name === 'license_evidence_status' ? { data: 'verified', error: null } : rpc(name, args) } } as never;
    expect(await canIssueDocument(auth, kind, 'owner')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('can_issue_doctor_document', { p_kind: kind, p_doctor_id: 'owner' });
    for (let i = 0; i < 4; i++) expect(await canIssueDocument(auth, kind)).toBe(false);
  });

  it.each(['prescription', 'certificate'] as const)('denies %s when only the old approval is available', async (kind) => {
    for (const data of ['missing', 'expired', 'changed', 'irregular', null, true]) {
      const rpc = vi.fn().mockResolvedValueOnce({ data: true, error: null })
        .mockResolvedValueOnce({ data, error: null });
      expect(await canIssueDocument({ supabase: { rpc } } as never, kind, 'owner')).toBe(false);
      expect(rpc).toHaveBeenLastCalledWith('license_evidence_status', { p_doctor_id: 'owner' });
    }
    const rpc = vi.fn().mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: 'verified', error: { code: '42501' } });
    expect(await canIssueDocument({ supabase: { rpc } } as never, kind)).toBe(false);
  });

  it('does not access the calendar for an unapproved doctor', async () => {
    const from = vi.fn();
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    expect(await canScheduleAppointment({ rpc, from } as never, 'owner')).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'empty calendar', data: [], allowed: false },
    { name: 'unsaved template', data: template, allowed: false },
    { name: 'empty time range', data: [{ ...slot, end_time: slot.start_time }], allowed: false },
    { name: 'invalid duration', data: [{ ...slot, slot_duration: 0 }], allowed: false },
    { name: 'valid saved slot', data: [slot], allowed: true },
  ])('checks saved availability for $name', async ({ data, allowed }) => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis() };
    query.eq.mockReturnValueOnce(query).mockResolvedValueOnce({ data, error: null });
    const from = vi.fn().mockReturnValue(query);
    expect(await canScheduleAppointment({ rpc, from } as never, 'owner')).toBe(allowed);
    expect(rpc).toHaveBeenCalledWith('admin_is_dispatch_doctor_approved', { p_doctor_id: 'owner' });
    expect(query.eq).toHaveBeenCalledWith('doctor_id', 'owner');
    expect(query.eq).toHaveBeenCalledWith('is_active', true);
  });
});
