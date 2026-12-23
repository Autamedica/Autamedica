import { useCallback, useEffect, useMemo, useState } from 'react';
import { type Locale } from '../../i18n/index';
import { useAdminPreferences } from '../../hooks/admin/useAdminPreferences';
import { syncAdminUrlParams } from '../../lib/admin/operator-context';
import { buildAdminContextHeaders } from '../../lib/admin/admin-fetch';

type Account = {
  id: string;
  name: string;
  account_type: string;
  status: string;
  main_phone_e164: string | null;
  main_email: string | null;
  whatsapp_url: string | null;
  address: string | null;
  city: string | null;
  website: string | null;
  priority: number;
  score: number;
  tags: string[];
  last_contacted_at: string | null;
  next_action_at: string | null;
  created_at: string;
};

type ApiData = {
  accounts: Account[];
  count: number;
  status_counts: Record<string, number>;
};

const statuses = [
  'prospect',
  'qualified',
  'contacted',
  'meeting_scheduled',
  'proposal_sent',
  'won',
  'lost',
  'do_not_contact',
  'all',
] as const;

type CrmStatus = (typeof statuses)[number];

const outcomes = [
  { id: 'no_answer', status: 'contacted' },
  { id: 'connected', status: 'contacted' },
  { id: 'interested', status: 'qualified' },
  { id: 'meeting_scheduled', status: 'meeting_scheduled' },
  { id: 'not_interested', status: 'lost' },
  { id: 'do_not_contact', status: 'do_not_contact' },
] as const;

type Outcome = (typeof outcomes)[number];

export interface CrmDashboardUIProps {
  devBypass?: boolean;
  initialLocale?: Locale;
}

export function CrmDashboardUI({ devBypass = false, initialLocale }: CrmDashboardUIProps) {
  const { locale, timeZone, dict, translateStatus } = useAdminPreferences({ initialLocale });
  const [status, setStatus] = useState<CrmStatus>(() => {
    if (typeof window === 'undefined') return 'prospect';
    const raw = new URLSearchParams(window.location.search).get('status');
    const allowed: readonly CrmStatus[] = [
      'all', 'prospect', 'qualified', 'contacted', 'meeting_scheduled',
      'proposal_sent', 'won', 'lost', 'do_not_contact',
    ];
    return allowed.includes(raw as CrmStatus) ? (raw as CrmStatus) : 'prospect';
  });
  const [query, setQuery] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('q') ?? '' : '',
  );
  const [data, setData] = useState<ApiData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<{ kind: 'load' | 'save'; detail?: string } | null>(null);

  const copy = dict.admin.crm;

  useEffect(() => {
    syncAdminUrlParams(
      {
        status: status === 'prospect' ? null : status,
        q: query.trim() || null,
        tz: timeZone,
      },
      { replace: true },
    );
  }, [status, query, timeZone]);

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('status');
      const allowed: readonly CrmStatus[] = [
        'all', 'prospect', 'qualified', 'contacted', 'meeting_scheduled',
        'proposal_sent', 'won', 'lost', 'do_not_contact',
      ];
      setStatus(allowed.includes(raw as CrmStatus) ? (raw as CrmStatus) : 'prospect');
      setQuery(params.get('q') ?? '');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const statusLabel = (key: string): string => {
    if (key === 'all') return dict.admin.common.all;
    return translateStatus(key);
  };

  const apiUrl = useMemo(() => {
    const params = new URLSearchParams({ status, limit: '150' });
    if (query.trim()) params.set('q', query.trim());
    if (devBypass) params.set('dev_admin', '1');
    return `/api/admin/crm?${params.toString()}`;
  }, [devBypass, query, status]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(apiUrl);
      const payload = await response.json();
      if (!response.ok) {
        setError({ kind: 'load', detail: typeof payload.error === 'string' ? payload.error : undefined });
        return;
      }
      setData(payload);
    } catch (err) {
      setError({ kind: 'load', detail: err instanceof Error ? err.message : undefined });
    } finally {
      setLoading(false);
    }
  }, [apiUrl]);

  useEffect(() => {
    void load();
  }, [load]);

  async function registerOutcome(account: Account, outcome: Outcome) {
    setSavingId(account.id);
    setError(null);
    try {
      const params = devBypass ? '?dev_admin=1' : '';
      const label = copy.outcomes[outcome.id];
      const response = await fetch(`/api/admin/crm${params}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAdminContextHeaders({ locale, timeZone }),
        },
        body: JSON.stringify({
          account_id: account.id,
          outcome: outcome.id,
          status: outcome.status,
          note: `${copy.quickNotePrefix}: ${label}`,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError({ kind: 'save', detail: typeof payload.error === 'string' ? payload.error : undefined });
        return;
      }
      await load();
    } catch (err) {
      setError({ kind: 'save', detail: err instanceof Error ? err.message : undefined });
    } finally {
      setSavingId(null);
    }
  }

  const errorText = error
    ? `${error.kind === 'load' ? copy.loadError : copy.saveError}${error.detail ? ` (${error.detail})` : ''}`
    : null;

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-sky-700">{copy.eyebrow}</p>
          <h2 className="mt-1 text-2xl font-semibold text-slate-950">{copy.panelHeading}</h2>
          <p className="mt-1 text-sm text-slate-500">{copy.panelDescription}</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={copy.searchPlaceholder}
            className="h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-sky-500"
          />
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as CrmStatus)}
            className="h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-sky-500"
          >
            {statuses.map((item) => (
              <option key={item} value={item}>{statusLabel(item)}</option>
            ))}
          </select>
        </div>
      </section>

      {data && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Object.entries(data.status_counts).map(([key, value]) => (
            <div key={key} className="rounded-md border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase text-slate-500">{statusLabel(key)}</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
            </div>
          ))}
        </section>
      )}

      {errorText && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorText}</div>}
      {loading && <div role="status" className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-500">{copy.loading}</div>}

      {!loading && data && (
        <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3 text-sm text-slate-500">
            {data.count} {copy.countSuffix}
          </div>
          {data.accounts.length === 0 ? (
            <div className="px-4 py-10 text-sm text-slate-500">
              {copy.emptyState}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">{copy.colAccount}</th>
                    <th className="px-4 py-3 text-left">{copy.colContact}</th>
                    <th className="px-4 py-3 text-left">{copy.colType}</th>
                    <th className="px-4 py-3 text-center">{copy.colScore}</th>
                    <th className="px-4 py-3 text-left">{copy.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.accounts.map((account) => (
                    <tr key={account.id} className="align-top hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{account.name}</div>
                        <div className="mt-1 max-w-md text-xs text-slate-500">{account.address || account.city || '-'}</div>
                        {account.website && (
                          <a href={account.website} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-sky-700 hover:underline">
                            {copy.web}
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {account.main_phone_e164 ? (
                          <div className="space-y-1">
                            <a href={`tel:${account.main_phone_e164}`} className="block font-medium text-slate-800 hover:text-sky-700">
                              {account.main_phone_e164}
                            </a>

                            {account.main_email && (
                              <a href={'mailto:' + account.main_email} className="block text-xs font-medium text-blue-700 hover:underline">
                                {account.main_email}
                              </a>
                            )}
                            {account.whatsapp_url && (
                              <a href={account.whatsapp_url} target="_blank" rel="noreferrer" className="text-xs font-medium text-emerald-700 hover:underline">
                                {copy.whatsapp}
                              </a>
                            )}
                          </div>
                        ) : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">{account.account_type}</span>
                        <div className="mt-2 text-xs text-slate-500">{statusLabel(account.status)}</div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-sky-50 text-sm font-bold text-sky-700">
                          {account.score}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          {outcomes.map((outcome) => (
                            <button
                              key={outcome.id}
                              disabled={savingId === account.id}
                              onClick={() => void registerOutcome(account, outcome)}
                              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-sky-400 hover:text-sky-700 disabled:opacity-50"
                            >
                              {copy.outcomes[outcome.id]}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
