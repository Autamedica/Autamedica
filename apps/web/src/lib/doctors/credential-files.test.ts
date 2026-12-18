import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/pages/api/doctors/credential-files';
import { GET, PATCH } from '@/pages/api/admin/doctors/credential-files';
import { credentialPath, EVIDENCE_BUCKET, readCredential } from './credential-files';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), from: vi.fn(), storage: vi.fn(), upload: vi.fn(), remove: vi.fn(), download: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  withAuthRole: mocks.auth,
  isAuthed: (result: unknown) => !(result instanceof Response),
}));
vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({ from: mocks.from, storage: { from: mocks.storage } }),
}));

const doctor = '11111111-1111-4111-8111-111111111111';
const owner = '22222222-2222-4222-8222-222222222222';
const reviewer = '33333333-3333-4333-8333-333333333333';
const fileId = '44444444-4444-4444-8444-444444444444';
const previous = { doctor_id: doctor, kind: 'degree', extension: 'jpg', id: fileId, review_status: 'rejected' };
const origin = 'https://synthetic.invalid';
const endpoint = `${origin}/api/admin/doctors/credential-files?doctorId=${doctor}`;

function submission(kind = 'degree', body = '%PDF-synthetic', headers: Record<string, string> = {}) {
  return new Request(`${origin}/api/doctors/credential-files?kind=${kind}&doctorId=${reviewer}&status=accepted`, {
    method: 'POST', headers: { Authorization: 'Bearer synthetic', 'Content-Type': 'application/pdf', ...headers }, body,
  });
}

function review(status: string, reason?: string) {
  return new Request(endpoint, {
    method: 'PATCH', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, fileId, doctorId: doctor, reason }),
  });
}

const context = (request: Request) => ({ request, locals: { runtime: { env: {} } } }) as never;
function query(data: unknown, error: { code: string } | null = null) {
  return {
    select: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data, error }),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: owner } });
  mocks.storage.mockReturnValue({ upload: mocks.upload, remove: mocks.remove, download: mocks.download });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
});

describe('professional credential intake', () => {
  it('allows pending doctors to submit private files without accepting a doctor ID or review status', async () => {
    const lookup = query({ id: doctor });
    const insert = query({ id: fileId });
    mocks.from.mockReturnValueOnce(lookup).mockReturnValueOnce(query(null)).mockReturnValueOnce(insert);
    const response = await POST(context(submission('identity')));
    expect(response.status).toBe(201);
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), ['doctor'], expect.anything());
    expect(lookup.eq).toHaveBeenCalledWith('user_id', owner);
    expect(mocks.storage).toHaveBeenCalledWith(EVIDENCE_BUCKET);
    expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({
      doctor_id: doctor, kind: 'identity', extension: 'pdf', review_status: 'pending_review', reviewed_by: null,
    }));
    const path = mocks.upload.mock.calls[0]?.[0] as string;
    expect(path.startsWith(`${doctor}/submissions/identity/`)).toBe(true);
    expect(path.endsWith('.pdf')).toBe(true);
    expect(await response.json()).toEqual({
      success: true, data: { kind: 'identity', status: 'pending_review', submitted_at: expect.any(String) },
    });
  });

  it('replaces one rejected item with a new review ID and removes only its previous private object', async () => {
    const update = query({ id: 'new' });
    mocks.from.mockReturnValueOnce(query({ id: doctor })).mockReturnValueOnce(query(previous)).mockReturnValueOnce(update);
    expect((await POST(context(submission()))).status).toBe(201);
    expect(update.eq).toHaveBeenCalledWith('id', fileId);
    expect(update.eq).toHaveBeenCalledWith('review_status', 'rejected');
    expect(update.update).toHaveBeenCalledWith(expect.objectContaining({
      id: expect.not.stringMatching(fileId), review_status: 'pending_review', correction_reason: null, reviewed_at: null,
    }));
    expect(mocks.remove).toHaveBeenCalledWith([credentialPath(previous)]);
  });

  it('cleans up an unreferenced concurrent upload without deleting the reviewed file', async () => {
    mocks.from.mockReturnValueOnce(query({ id: doctor })).mockReturnValueOnce(query(previous))
      .mockReturnValueOnce(query(null)).mockReturnValueOnce(query(null));
    expect((await POST(context(submission()))).status).toBe(409);
    expect(mocks.remove).toHaveBeenCalledWith([mocks.upload.mock.calls[0]?.[0]]);
    expect(mocks.remove).not.toHaveBeenCalledWith([credentialPath(previous)]);
  });

  it('rejects spoofing, bad signatures, invalid references and oversize bodies before storage', async () => {
    expect(await readCredential(submission('../cfm'))).toBeNull();
    expect(await readCredential(submission('identity', 'not a PDF'))).toBeNull();
    expect(await readCredential(submission('degree', '%PDF-', { 'Content-Length': '10485761' }))).toBeNull();
    expect(await readCredential(submission('degree', '%PDF-extra', { 'Content-Length': '5' }))).toBeNull();
    expect(() => credentialPath({ ...previous, id: '../other' })).toThrow();
    expect((await POST(context(submission('degree', '%PDF-', { Origin: 'https://other.invalid' })))).status).toBe(403);
    mocks.from.mockReturnValueOnce(query(null));
    expect((await POST(context(submission()))).status).toBe(403);
    expect(mocks.storage).not.toHaveBeenCalled();
  });

  it('does not change a submission when storage rejects the upload', async () => {
    mocks.from.mockReturnValueOnce(query({ id: doctor })).mockReturnValueOnce(query(previous));
    mocks.upload.mockResolvedValue({ error: { message: 'synthetic' } });
    expect((await POST(context(submission()))).status).toBe(500);
    expect(mocks.from).toHaveBeenCalledTimes(2);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe('independent credential review', () => {
  it('requires admin access for downloads and decisions', async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await GET(context(new Request(endpoint)))).status).toBe(403);
    expect((await PATCH(context(review('accepted')))).status).toBe(403);
    expect(mocks.auth).toHaveBeenCalledWith(expect.any(Request), ['admin', 'platform_admin'], expect.anything());
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('serves only the requested revision as a private attachment', async () => {
    const lookup = query(previous);
    mocks.from.mockReturnValueOnce(lookup);
    mocks.download.mockResolvedValue({ data: new Blob(['synthetic']), error: null });
    const response = await GET(context(new Request(`${endpoint}&fileId=${fileId}`)));
    expect(lookup.eq).toHaveBeenCalledWith('doctor_id', doctor);
    expect(lookup.eq).toHaveBeenCalledWith('id', fileId);
    expect(mocks.download).toHaveBeenCalledWith(credentialPath(previous));
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(response.headers.get('Content-Disposition')).toContain('attachment');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('rejects self-review, rejection without an explanation and attempts to change clinical status', async () => {
    expect((await PATCH(context(review('rejected', '   ')))).status).toBe(400);
    expect((await PATCH(context(review('active')))).status).toBe(400);
    mocks.from.mockReturnValueOnce(query({ user_id: owner }));
    expect((await PATCH(context(review('accepted')))).status).toBe(403);
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it('records the authenticated reviewer and refuses a stale revision', async () => {
    mocks.auth.mockResolvedValue({ user: { id: reviewer } });
    const update = query(null);
    mocks.from.mockReturnValueOnce(query({ user_id: owner })).mockReturnValueOnce(update);
    expect((await PATCH(context(review('rejected', ' Ilegible ')))).status).toBe(409);
    expect(update.eq).toHaveBeenCalledWith('id', fileId);
    expect(update.eq).toHaveBeenCalledWith('review_status', 'pending_review');
    expect(update.update).toHaveBeenCalledWith({
      review_status: 'rejected', reviewed_at: expect.any(String), reviewed_by: reviewer, correction_reason: 'Ilegible',
    });
  });
});
