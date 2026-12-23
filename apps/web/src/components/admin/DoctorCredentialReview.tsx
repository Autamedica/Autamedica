import { useEffect, useState } from 'react';
import { fetchApi } from '@/lib/api-client';
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences';
import { AdminTimestamp } from './AdminTimestamp';
import type { Locale } from '@/i18n/index';

type Submission = {
  id: string;
  kind: 'degree' | 'identity';
  submitted_at: string;
  review_status: 'pending_review' | 'accepted' | 'rejected';
  reviewed_at: string | null;
  correction_reason: string | null;
};

const endpoint = '/api/admin/doctors/credential-files';

export function DoctorCredentialReview({
  doctorId,
  doctorCountry = null,
  initialLocale,
}: {
  doctorId: string;
  doctorCountry?: string | null;
  initialLocale?: Locale;
}) {
  const { locale, dict, translateStatus } = useAdminPreferences({ initialLocale });
  const copy = dict.admin.doctorsModule;
  const [files, setFiles] = useState<Submission[] | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const url = `${endpoint}?doctorId=${encodeURIComponent(doctorId)}`;

  useEffect(() => {
    const controller = new AbortController();
    void fetchApi<Submission[]>(url, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setFiles(result); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [url, revision]);

  function reload() {
    setFiles(null);
    setError(false);
    setReasons({});
    setRevision((value) => value + 1);
  }

  async function review(fileId: string, status: 'accepted' | 'rejected') {
    if (saving) return;
    setSaving(true);
    try {
      await fetchApi(endpoint, {
        method: 'PATCH',
        body: { doctorId, fileId, status, reason: status === 'rejected' ? reasons[fileId]?.trim() : undefined },
      });
      reload();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-sky-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="font-bold">{copy.credentialsHeading}</h5>
        <button type="button" className="text-sky-700 underline" onClick={reload} disabled={saving}>
          {dict.admin.common.refresh}
        </button>
      </div>
      <p className="text-slate-600">{copy.credentialsSubtitle}</p>
      {error ? (
        <p role="alert">{copy.credentialsError}</p>
      ) : files === null ? (
        <p role="status">{copy.credentialsLoading}</p>
      ) : files.length === 0 ? (
        <p>{copy.credentialsEmpty}</p>
      ) : files.map((file) => (
        <div key={file.id} className="space-y-2 border-t border-sky-100 pt-3">
          <p className="font-semibold">
            {file.kind === 'degree' ? copy.credentialsDegree : copy.credentialsIdentity}
          </p>
          <p className="flex flex-wrap items-center gap-1.5">
            <span>{translateStatus(file.review_status)}</span>
            <span>·</span>
            <AdminTimestamp
              value={file.submitted_at}
              recordCountry={doctorCountry}
              mode="date"
              initialLocale={locale}
            />
          </p>
          <a className="inline-block text-sky-700 underline" href={`${url}&fileId=${encodeURIComponent(file.id)}`} download>
            {copy.credentialsDownload}
          </a>
          {file.correction_reason && <p>{file.correction_reason}</p>}
          {file.review_status === 'pending_review' && (
            <fieldset disabled={saving} className="space-y-2">
              <label className="block">
                {copy.credentialsReasonLabel}
                <textarea
                  className="mt-1 block w-full rounded border border-slate-300 p-2"
                  maxLength={500}
                  value={reasons[file.id] ?? ''}
                  onChange={(event) => setReasons({ ...reasons, [file.id]: event.currentTarget.value })}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="rounded bg-sky-700 px-3 py-2 text-white disabled:opacity-50"
                  disabled={Boolean(reasons[file.id]?.trim())} onClick={() => void review(file.id, 'accepted')}>
                  {copy.credentialsAccept}
                </button>
                <button type="button" className="rounded border border-sky-600 px-3 py-2 text-sky-700 disabled:opacity-50"
                  disabled={!reasons[file.id]?.trim()} onClick={() => void review(file.id, 'rejected')}>
                  {copy.credentialsReject}
                </button>
              </div>
            </fieldset>
          )}
        </div>
      ))}
    </section>
  );
}
