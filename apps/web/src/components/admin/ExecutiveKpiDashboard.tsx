'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock3, Download, FileCheck2, RefreshCcw, Receipt, ScanLine, TrendingUp } from 'lucide-react';
import { type Locale } from '../../i18n/index';
import { useAdminPreferences } from '../../hooks/admin/useAdminPreferences';
import { AdminTimestamp } from './AdminTimestamp';
import {
  buildAdminCsv,
  computeAdminPeriodRange,
  normalizeAdminPeriodPreset,
  syncAdminUrlParams,
  type AdminPeriodPreset,
} from '../../lib/admin/operator-context';
import { buildAdminContextHeaders } from '../../lib/admin/admin-fetch';
import { getDateKeyInTimeZone } from '../../i18n/patient-localization';

type Country = 'BR' | 'AR' | 'UNKNOWN';
type QaScope = 'real_only' | 'all' | 'qa_only';
type Group = { count: number; amount: number };
type PeriodWindow = {
  preset: AdminPeriodPreset;
  time_zone: string;
  time_zone_tag: string;
  from_date: string | null;
  to_date: string | null;
  start_utc: string;
  end_utc: string;
};
type Data = {
  generated_at: string;
  days: number;
  country: Country;
  qa_scope?: QaScope;
  qa_included?: boolean;
  period_window?: PeriodWindow;
  operational: {
    requests: number; completed_requests: number; expired_requests: number; cancelled_requests: number;
    started_calls_with_timestamp: number; started_within_five_minutes: number;
    wait_p50_minutes: number | null; wait_p90_minutes: number | null;
  };
  appointments: { total: number; completed: number; no_show: number; cancelled: number };
  documents: {
    prescriptions_total: number; prescriptions_draft: number; prescriptions_issued: number;
    certificates_signed: number; completed_appointments_with_issued_prescription: number;
  };
  payments: {
    approved: number; pending: number; refunded: number; approved_without_paid_at: number;
    approved_amount_by_currency: Record<string, Group>;
  };
  referrals: {
    code: string; name: string; active: boolean; requests: number; operationally_completed: number;
    approved_payments: number; eligible_commissions: number;
    eligible_commission_by_currency: Record<string, number>;
  }[];
  quality: {
    unattributed_country_requests: number;
    unattributed_country_appointments: number;
    unattributed_country_appointment_payments: number;
    qa_excluded_requests?: number;
    qa_excluded_appointments?: number;
    qa_excluded_payments?: number;
    qa_excluded_documents?: number;
    qr_scan_events_available: boolean;
    clinical_completion_verified: boolean;
  };
  unavailable: { metric: string; reason: string }[];
};

type ErrorCode = 'forbidden' | 'validate' | 'generic';

function Stat({ label, primary, detail, tone = 'normal' }: {
  label: string; primary: string; detail: string; tone?: 'normal' | 'warning';
}) {
  return (
    <article className={`rounded-xl border bg-white p-5 shadow-sm ${tone === 'warning' ? 'border-sky-200' : 'border-slate-200'}`}>
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-950">{primary}</p>
      <p className="mt-2 text-xs leading-5 text-slate-500">{detail}</p>
    </article>
  );
}

export interface ExecutiveKpiDashboardProps {
  initialLocale?: Locale;
}

function readInitialCountry(defaultCountry: string): Country {
  if (typeof window !== 'undefined') {
    const raw = new URLSearchParams(window.location.search).get('country')?.toUpperCase();
    if (raw === 'BR' || raw === 'AR' || raw === 'UNKNOWN') return raw;
  }
  return defaultCountry === 'AR' ? 'AR' : 'BR';
}

function readInitialPeriod(): AdminPeriodPreset {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('period') ?? params.get('days');
    const normalized = normalizeAdminPeriodPreset(raw, '30d');
    if (normalized !== 'all') return normalized;
  }
  return '30d';
}

function readInitialQaScope(): QaScope {
  if (typeof window !== 'undefined') {
    const raw = new URLSearchParams(window.location.search).get('qaScope');
    if (raw === 'real_only' || raw === 'all' || raw === 'qa_only') return raw;
  }
  return 'real_only';
}

export function ExecutiveKpiDashboard({ initialLocale }: ExecutiveKpiDashboardProps = {}) {
  const {
    prefs,
    locale,
    timeZone,
    defaultCountry,
    dict,
    formatNumber,
    formatCurrency,
  } = useAdminPreferences({ initialLocale });
  const copy = dict.admin.executive;
  const periodCopy = dict.admin.periods;
  const qaCopy = dict.admin.countryQa;

  const todayYmd = useMemo(() => getDateKeyInTimeZone(new Date(), timeZone), [timeZone]);

  const [country, setCountry] = useState<Country>(() => readInitialCountry(defaultCountry));
  const [period, setPeriod] = useState<AdminPeriodPreset>(() => readInitialPeriod());
  const [qaScope, setQaScope] = useState<QaScope>(() => readInitialQaScope());
  const [fromDate, setFromDate] = useState<string>(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('from') ?? ''
      : '',
  );
  const [toDate, setToDate] = useState<string>(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('to') ?? ''
      : '',
  );
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const c = params.get('country')?.toUpperCase();
      if (c === 'BR' || c === 'AR' || c === 'UNKNOWN') setCountry(c);
      const p = normalizeAdminPeriodPreset(params.get('period') ?? params.get('days'), '30d');
      if (p !== 'all') setPeriod(p);
      const q = params.get('qaScope');
      setQaScope(q === 'all' || q === 'qa_only' ? q : 'real_only');
      setFromDate(params.get('from') ?? '');
      setToDate(params.get('to') ?? '');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    syncAdminUrlParams(
      {
        country,
        period,
        qaScope: qaScope === 'real_only' ? null : qaScope,
        from: period === 'custom' ? (fromDate || todayYmd) : null,
        to: period === 'custom' ? (toDate || fromDate || todayYmd) : null,
        tz: timeZone,
      },
      { replace: true },
    );
  }, [country, period, qaScope, fromDate, toDate, timeZone, todayYmd]);

  const effectiveRange = useMemo(
    () =>
      computeAdminPeriodRange({
        preset: period,
        timeZone,
        fromDate: period === 'custom' ? (fromDate || todayYmd) : null,
        toDate: period === 'custom' ? (toDate || fromDate || todayYmd) : null,
      }),
    [period, timeZone, fromDate, toDate, todayYmd],
  );

  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setErrorCode(null);
    try {
      const qs = new URLSearchParams({
        country,
        period,
        qaScope,
        tz: timeZone,
      });
      if (period === '7d') qs.set('days', '7');
      else if (period === '90d') qs.set('days', '90');
      else qs.set('days', '30');

      if (period === 'custom') {
        qs.set('from', fromDate || todayYmd);
        qs.set('to', toDate || fromDate || todayYmd);
      }

      const result = await fetch(`/api/admin/executive-kpis?${qs.toString()}`, {
        signal,
        headers: {
          Accept: 'application/json',
          ...buildAdminContextHeaders({ locale, timeZone, country }),
        },
        cache: 'no-store',
      });
      if (!result.ok) {
        if (!signal.aborted) {
          setData(null);
          setErrorCode(result.status === 403 ? 'forbidden' : 'validate');
        }
        return;
      }
      const payload = (await result.json()) as Data;
      if (!signal.aborted) setData(payload);
    } catch {
      if (!signal.aborted) {
        setData(null);
        setErrorCode('generic');
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [country, period, qaScope, fromDate, toDate, timeZone, locale, todayYmd]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, refresh]);

  const value = (n: number): string => formatNumber(n);
  const ratio = (n: number, d: number, noDenominatorLabel: string): string =>
    d > 0
      ? `${formatNumber((n * 100) / d, { maximumFractionDigits: 1 })}%`
      : noDenominatorLabel;
  const amount = (n: number, currency: string): string => formatCurrency(n, currency);

  const handleExportCsv = () => {
    if (!data) return;
    const isPt = locale === 'pt';
    const csv = buildAdminCsv({
      reportTitle: copy.heading,
      prefs,
      countryFilter: country,
      periodRange: effectiveRange,
      headers: isPt
        ? ['Bloco', 'Indicador', 'Valor', 'Observação']
        : ['Bloque', 'Indicador', 'Valor', 'Observación'],
      rows: [
        [copy.opsHeading, copy.opsPharmacyRequests, data.operational.requests, copy.opsPharmacyRequestsDetail],
        [copy.opsHeading, copy.opsCompleted, data.operational.completed_requests, copy.opsCompletedNote],
        [copy.opsHeading, copy.opsCallStart, data.operational.started_within_five_minutes, copy.opsCallStartNote],
        [copy.docsHeading, copy.docsCompletedAppts, data.appointments.completed, ''],
        [copy.docsHeading, copy.docsIssuedRx, data.documents.prescriptions_issued, ''],
        [copy.docsHeading, copy.docsSignedCerts, data.documents.certificates_signed, ''],
        [copy.paymentsHeading, copy.payApproved, data.payments.approved, copy.payApprovedDetail],
        [copy.paymentsHeading, copy.payPending, data.payments.pending, copy.payPendingDetail],
        [copy.paymentsHeading, copy.payRefunded, data.payments.refunded, copy.payRefundedDetail],
        ...Object.entries(data.payments.approved_amount_by_currency).map(([curr, grp]) => [
          copy.paymentsHeading,
          `${copy.payCollectedIn} ${curr}`,
          formatCurrency(grp.amount, curr),
          `${grp.count} ${copy.payGrossDetail}`,
        ]),
      ],
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `autamedica-executive-${country.toLowerCase()}-${effectiveRange.fromDate ?? todayYmd}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const errorMessage =
    errorCode === 'forbidden'
      ? copy.errorForbidden
      : errorCode === 'validate'
        ? copy.errorValidate
        : errorCode === 'generic'
          ? copy.errorGeneric
          : null;

  const countryOptions: { id: Country; label: string }[] = [
    { id: 'BR', label: dict.admin.countries.BR },
    { id: 'AR', label: dict.admin.countries.AR },
    { id: 'UNKNOWN', label: dict.admin.countries.UNKNOWN },
  ];
  const requested = data?.operational.requests ?? 0;
  const completed = data?.operational.completed_requests ?? 0;
  const tracked = data?.operational.started_calls_with_timestamp ?? 0;
  const startedFive = data?.operational.started_within_five_minutes ?? 0;
  const completedAppts = data?.appointments.completed ?? 0;
  const attributedIssued = data?.documents.completed_appointments_with_issued_prescription ?? 0;
  const issuedPrescriptions = data?.documents.prescriptions_issued ?? 0;
  const prescriptions = data?.documents.prescriptions_total ?? 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-slate-950">{copy.panelHeading}</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            {copy.panelDescription}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!data || loading}
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm font-medium text-sky-700 hover:bg-sky-50 disabled:opacity-50"
          >
            <Download size={16} /> {dict.admin.preferencesBar.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => setRefresh((v) => v + 1)}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            <RefreshCcw size={16} /> {copy.refresh}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-sky-100 bg-white p-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor="kpi-country">{copy.countryLabel}</label>
          <select id="kpi-country" value={country} onChange={(e) => setCountry(e.target.value as Country)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900">
            {countryOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor="kpi-period">{copy.periodLabel}</label>
          <select
            id="kpi-period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as AdminPeriodPreset)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900"
          >
            <option value="today">{periodCopy.today}</option>
            <option value="yesterday">{periodCopy.yesterday}</option>
            <option value="this_week">{periodCopy.this_week}</option>
            <option value="7d">{copy.days7}</option>
            <option value="30d">{copy.days30}</option>
            <option value="90d">{copy.days90}</option>
            <option value="custom">{periodCopy.custom}</option>
          </select>
        </div>
        {period === 'custom' && (
          <>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor="kpi-from">{periodCopy.fromDate}</label>
              <input
                id="kpi-from"
                type="date"
                value={fromDate || todayYmd}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor="kpi-to">{periodCopy.toDate}</label>
              <input
                id="kpi-to"
                type="date"
                value={toDate || fromDate || todayYmd}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </>
        )}
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor="kpi-qa-scope">{qaCopy.qaScopeLabel}</label>
          <select
            id="kpi-qa-scope"
            value={qaScope}
            onChange={(e) => setQaScope(e.target.value as QaScope)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900"
          >
            <option value="real_only">{qaCopy.qaScopeRealOnly}</option>
            <option value="all">{qaCopy.qaScopeAll}</option>
            <option value="qa_only">{qaCopy.qaScopeQaOnly}</option>
          </select>
        </div>
        <div className="space-y-1 pb-1 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-semibold text-sky-800">
              {qaCopy.scopeDeclarationLabel}: {dict.admin.countries[country]} ·{' '}
              {period === 'today'
                ? periodCopy.today
                : period === 'yesterday'
                  ? periodCopy.yesterday
                  : period === 'this_week'
                    ? periodCopy.this_week
                    : period === '7d'
                      ? copy.days7
                      : period === '90d'
                        ? copy.days90
                        : period === 'custom'
                          ? periodCopy.custom
                          : copy.days30}{' '}
              · {qaScope === 'real_only' ? qaCopy.qaScopeRealOnly : qaScope === 'qa_only' ? qaCopy.qaScopeQaOnly : qaCopy.qaScopeAll}
            </span>
          </div>
          <p>
            {periodCopy.calculatedInTz}:{' '}
            <strong className="text-slate-700">{effectiveRange.timeZoneTag}</strong>
            {effectiveRange.fromDate && effectiveRange.toDate
              ? ` (${effectiveRange.fromDate} → ${effectiveRange.toDate})`
              : ''}
          </p>
          {data && !loading && (
            <p>
              {copy.updatedAt}:{' '}
              <AdminTimestamp
                value={data.generated_at}
                recordCountry={country === 'UNKNOWN' ? null : country}
                initialLocale={locale}
              />
            </p>
          )}
        </div>
      </div>

      {qaScope !== 'real_only' && (
        <div role="status" className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950">
          <p className="font-semibold text-sky-900">{qaCopy.qaIncludedBannerTitle}</p>
          <p className="mt-0.5 text-xs text-sky-800">{qaCopy.qaIncludedBannerBody}</p>
        </div>
      )}

      {loading && <p role="status" className="text-sm text-slate-600">{copy.loading}</p>}
      {errorMessage && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{errorMessage}</p>}

      {data && !loading && !errorMessage && (
        <>
          <section aria-label={copy.opsAria} className="space-y-4">
            <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><Clock3 size={20} /> {copy.opsHeading}</h3>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label={copy.opsPharmacyRequests} primary={value(requested)} detail={copy.opsPharmacyRequestsDetail} />
              <Stat label={copy.opsCompleted} primary={ratio(completed, requested, copy.noDenominator)}
                detail={`${value(completed)} ${copy.ofSeparator} ${value(requested)} ${copy.opsCompletedNote}`} />
              <Stat label={copy.opsCallStart} primary={ratio(startedFive, tracked, copy.noDenominator)}
                detail={`${value(startedFive)} ${copy.ofSeparator} ${value(tracked)} ${copy.opsCallStartNote}`} />
              <Stat label={copy.opsWaitP90} primary={data.operational.wait_p90_minutes === null ? copy.noData : `${formatNumber(data.operational.wait_p90_minutes)} min`}
                detail={`${copy.opsMedianLabel}: ${data.operational.wait_p50_minutes === null ? copy.noDataLower : formatNumber(data.operational.wait_p50_minutes)} min; ${copy.opsSampleLabel}: ${value(tracked)}`} />
            </div>
            <p className="text-xs text-slate-500">
              {value(data.operational.expired_requests)} {copy.opsExpiredLabel} {value(data.operational.cancelled_requests)} {copy.opsCancelledLabel}{' '}
              {copy.opsTimingDisclaimer}
            </p>
          </section>

          <section aria-label={copy.docsAria} className="space-y-4">
            <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><FileCheck2 size={20} /> {copy.docsHeading}</h3>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label={copy.docsCompletedAppts} primary={value(completedAppts)}
                detail={`${value(data.appointments.total)} ${copy.docsCreatedLabel} ${value(data.appointments.no_show)} ${copy.docsNoShowLabel}`} />
              <Stat label={copy.docsIssuedRx} primary={value(issuedPrescriptions)}
                detail={`${value(prescriptions)} ${copy.docsRegisteredTotal} ${value(data.documents.prescriptions_draft)} ${copy.docsDraftsExcluded}`} />
              <Stat label={copy.docsApptsWithRx} primary={ratio(attributedIssued, completedAppts, copy.noDenominator)}
                detail={`${value(attributedIssued)} ${copy.ofSeparator} ${value(completedAppts)} ${copy.docsApptsWithRxNote}`} />
              <Stat label={copy.docsSignedCerts} primary={value(data.documents.certificates_signed)}
                detail={copy.docsSignedCertsDetail} />
            </div>
            <p className="text-xs text-slate-500">
              {copy.docsMedicalNote}
            </p>
          </section>

          <section aria-label={copy.paymentsAria} className="space-y-4">
            <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><Receipt size={20} /> {copy.paymentsHeading}</h3>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label={copy.payApproved} primary={value(data.payments.approved)}
                detail={copy.payApprovedDetail} />
              <Stat label={copy.payPending} primary={value(data.payments.pending)}
                detail={copy.payPendingDetail} />
              <Stat label={copy.payRefunded} primary={value(data.payments.refunded)}
                detail={copy.payRefundedDetail} />
              <Stat label={copy.payNoPaidAt} primary={value(data.payments.approved_without_paid_at)}
                detail={copy.payNoPaidAtDetail} tone="warning" />
            </div>
            {Object.keys(data.payments.approved_amount_by_currency).length > 0 ? (
              <div className="flex flex-wrap gap-3">
                {Object.entries(data.payments.approved_amount_by_currency).map(([currency, group]) => (
                  <div className="rounded-lg border border-slate-200 bg-white px-5 py-4" key={currency}>
                    <p className="text-xs font-semibold text-slate-500">{copy.payCollectedIn} {currency}</p>
                    <p className="mt-1 text-xl font-semibold text-slate-900">{amount(group.amount, currency)}</p>
                    <p className="text-xs text-slate-500">{value(group.count)} {copy.payGrossDetail}</p>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-slate-500">{copy.payEmpty}</p>}
          </section>

          <section aria-label={copy.channelsAria} className="space-y-4">
            <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><ScanLine size={20} /> {copy.channelsHeading}</h3>
            {data.referrals.length === 0 ? <p className="text-sm text-slate-600">{copy.channelsEmpty}</p> : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600"><tr>
                    <th className="p-3">{copy.channelsColPartner}</th><th className="p-3">{copy.channelsColRequests}</th>
                    <th className="p-3">{copy.channelsColCompleted}</th><th className="p-3">{copy.channelsColApproved}</th>
                    <th className="p-3">{copy.channelsColCommissions}</th>
                  </tr></thead>
                  <tbody>{data.referrals.map((p) => (
                    <tr key={p.code} className="border-t border-slate-100">
                      <td className="p-3 font-medium text-slate-900">{p.name} ({p.code})</td>
                      <td className="p-3 tabular-nums">{value(p.requests)}</td>
                      <td className="p-3 tabular-nums">{value(p.operationally_completed)}</td>
                      <td className="p-3 tabular-nums">{value(p.approved_payments)}</td>
                      <td className="p-3 tabular-nums">{value(p.eligible_commissions)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-slate-500">{copy.channelsNote}</p>
          </section>

          <section aria-label={copy.qualityAria} className="space-y-4">
            <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><AlertTriangle size={20} /> {copy.qualityHeading}</h3>
            <div className="rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-slate-900 space-y-1">
              <p>
                {copy.qualityPrefix} {value(data.quality.unattributed_country_requests)} {copy.qualityRequests}
                {' '}{value(data.quality.unattributed_country_appointments)} {copy.qualityAppts}
                {' '}{value(data.quality.unattributed_country_appointment_payments)} {copy.qualityPayments}
              </p>
              {qaScope === 'real_only' && (
                <p className="text-xs text-sky-900">
                  {qaCopy.qaExcludedSummary}: {value(data.quality.qa_excluded_requests ?? 0)} {copy.qualityRequests}{' '}
                  {value(data.quality.qa_excluded_appointments ?? 0)} {copy.qualityAppts}{' '}
                  {value(data.quality.qa_excluded_payments ?? 0)} {copy.qualityPayments}
                </p>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {data.unavailable.map((item) => (
                <article key={item.metric} className="rounded-lg border border-dashed border-slate-300 bg-white p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><TrendingUp size={16} /> {item.metric}</p>
                  <p className="mt-1 text-sm text-slate-600">{item.reason}</p>
                  <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-[#0284C7]">{copy.qualityPending}</p>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
