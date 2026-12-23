import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  RefreshCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { type Locale } from '../../i18n/index';
import { useAdminPreferences } from '../../hooks/admin/useAdminPreferences';
import { AdminTimestamp } from './AdminTimestamp';
import {
  buildAdminCsv,
  buildAdminRecordDeepLink,
  computeAdminPeriodRange,
  doesOperatorLocaleDifferFromRecordCountry,
  isInstantInAdminPeriod,
  normalizeAdminPeriodPreset,
  syncAdminUrlParams,
  type AdminPeriodPreset,
} from '../../lib/admin/operator-context';
import { buildAdminContextHeaders } from '../../lib/admin/admin-fetch';
import { getDateKeyInTimeZone } from '../../i18n/patient-localization';
import { getCertificateTypeLabel } from '../../lib/doctors/services/certificate-catalog';
import {
  ALL_CLINICAL_EXCLUSION_REASONS,
  filterAndSummarizeClinicalDocuments,
  type ClinicalDocumentCountry,
  type ClinicalDocumentFilterState,
  type ClinicalDocumentKind,
  type ClinicalDocumentMetrics,
  type ClinicalDocumentQaScope,
  type ClinicalDocumentRecord,
  type ClinicalDocumentStateBucket,
  type IntegrationObservabilityCard,
  type OperationalDocumentAlert,
} from '../../lib/documents/clinical-document-visibility';

interface MemedHealthSnapshot {
  credentialsConfigured?: boolean;
  credentialsAccepted?: boolean;
  providerReachable?: boolean;
  clinicalEndToEndVerified?: boolean;
  flags?: Record<string, boolean>;
  effectiveFlags?: Record<string, boolean>;
  pilotReadiness?: { blockers?: string[] };
  farmalink?: {
    enabled?: boolean;
    baseUrlConfigured?: boolean;
    credentialsConfigured?: boolean;
    requireExternalAc?: boolean;
  };
}

interface ConsentSummarySnapshot {
  br_active: number;
  ar_active: number;
  br_total: number;
  ar_total: number;
}

interface DocumentAuditEvent {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  created_at: string;
  provider: string | null;
  error_code: string | null;
  country_code: string | null;
}

interface DocumentsOverviewResponse {
  generated_at: string;
  documents: ClinicalDocumentRecord[];
  metrics: ClinicalDocumentMetrics;
  certificates_metrics: ClinicalDocumentMetrics;
  integrations: IntegrationObservabilityCard[];
  alerts: OperationalDocumentAlert[];
  recent_events: DocumentAuditEvent[];
}

export interface AdminDocumentsPanelProps {
  locale: Locale;
  memedHealth?: MemedHealthSnapshot | null;
  brClinicalStatus?: string | null;
  arClinicalStatus?: string | null;
  consentSummary?: ConsentSummarySnapshot | null;
}

export function AdminDocumentsPanel({
  locale: initialLocale,
  memedHealth = null,
  brClinicalStatus = null,
  arClinicalStatus = null,
  consentSummary = null,
}: AdminDocumentsPanelProps) {
  const {
    prefs,
    locale,
    timeZone,
    dict,
    formatDateTime: formatOpDateTime,
  } = useAdminPreferences({ initialLocale });
  const copy = dict.admin.documents;
  const periodCopy = dict.admin.periods;
  const todayYmd = useMemo(() => getDateKeyInTimeZone(new Date(), timeZone), [timeZone]);

  const [overview, setOverview] = useState<DocumentsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<ClinicalDocumentRecord | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [periodPreset, setPeriodPreset] = useState<AdminPeriodPreset>(() => {
    if (typeof window === 'undefined') return 'all';
    const raw = new URLSearchParams(window.location.search).get('period');
    return normalizeAdminPeriodPreset(raw, 'all');
  });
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
  const [filters, setFilters] = useState<ClinicalDocumentFilterState>(() => {
    if (typeof window === 'undefined') {
      return { kind: 'all', country: 'all', state: 'all', days: 'all', qaScope: 'real_only', search: '' };
    }
    const params = new URLSearchParams(window.location.search);
    const kindParam = params.get('kind');
    const countryParam = params.get('country')?.toUpperCase();
    const stateParam = params.get('status');
    const qaParam = params.get('qa');
    return {
      kind:
        kindParam === 'certificate' || kindParam === 'prescription' || kindParam === 'medical_order' || kindParam === 'archive'
          ? kindParam
          : 'all',
      country:
        countryParam === 'AR' || countryParam === 'BR' || countryParam === 'UNKNOWN'
          ? countryParam
          : 'all',
      state:
        stateParam === 'visible' || stateParam === 'pending' || stateParam === 'draft' || stateParam === 'revoked'
          ? stateParam
          : 'all',
      days: 'all',
      qaScope:
        qaParam === 'all' || qaParam === 'qa_only' || qaParam === 'real_only'
          ? qaParam
          : 'real_only',
      search: params.get('q') ?? '',
    };
  });

  const periodRange = useMemo(
    () =>
      computeAdminPeriodRange({
        preset: periodPreset,
        timeZone,
        fromDate: periodPreset === 'custom' ? (fromDate || todayYmd) : null,
        toDate: periodPreset === 'custom' ? (toDate || fromDate || todayYmd) : null,
      }),
    [periodPreset, timeZone, fromDate, toDate, todayYmd],
  );

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/documents/overview', {
        signal,
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...buildAdminContextHeaders({ locale, timeZone }),
        },
      });
      const json = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: DocumentsOverviewResponse;
        error?: { message?: string };
      } | null;
      if (!response.ok || json?.success !== true || !json.data) {
        throw new Error(json?.error?.message || copy.loadError);
      }
      if (!signal?.aborted) {
        setOverview(json.data);
        const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const deepId = urlParams?.get('record');
        const deepKind = urlParams?.get('recordKind');
        setSelectedDoc((current) => {
          if (current) {
            return json.data?.documents.find((d) => d.id === current.id && d.kind === current.kind) ?? null;
          }
          if (deepId) {
            return (
              json.data?.documents.find(
                (d) => d.id === deepId && (!deepKind || d.kind === deepKind),
              ) ?? null
            );
          }
          return null;
        });
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(err instanceof Error ? err.message : copy.loadError);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [copy.loadError, locale, timeZone]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    syncAdminUrlParams(
      {
        kind: filters.kind === 'all' ? null : filters.kind,
        country: filters.country === 'all' ? null : filters.country,
        status: filters.state === 'all' ? null : filters.state,
        qa: filters.qaScope === 'real_only' ? null : filters.qaScope,
        period: periodPreset === 'all' ? null : periodPreset,
        from: periodPreset === 'custom' ? (fromDate || todayYmd) : null,
        to: periodPreset === 'custom' ? (toDate || fromDate || todayYmd) : null,
        q: filters.search?.trim() ? filters.search.trim() : null,
        record: selectedDoc ? selectedDoc.id : null,
        recordKind: selectedDoc ? selectedDoc.kind : null,
        tz: timeZone,
      },
      { replace: true },
    );
  }, [filters, periodPreset, fromDate, toDate, selectedDoc, timeZone, todayYmd]);

  const docsInPeriod = useMemo(() => {
    const docs = overview?.documents ?? [];
    if (periodPreset === 'all') return docs;
    return docs.filter((doc) => isInstantInAdminPeriod(doc.createdAt, periodRange));
  }, [overview?.documents, periodPreset, periodRange]);

  const filtered = useMemo(() => {
    return filterAndSummarizeClinicalDocuments(docsInPeriod, { ...filters, days: 'all' });
  }, [docsInPeriod, filters]);

  const certificatesSliceMetrics = useMemo(() => {
    return filterAndSummarizeClinicalDocuments(docsInPeriod, {
      ...filters,
      days: 'all',
      kind: 'certificate',
      state: 'all',
    }).metrics;
  }, [docsInPeriod, filters]);

  const activeReasons = useMemo(
    () =>
      ALL_CLINICAL_EXCLUSION_REASONS.filter(
        (reason) => filtered.metrics.byReason[reason] > 0,
      ),
    [filtered.metrics.byReason],
  );

  const kindLabel = (kind: ClinicalDocumentKind): string => {
    if (kind === 'certificate') return copy.kindOptions.certificate;
    if (kind === 'prescription') return copy.kindOptions.prescription;
    if (kind === 'medical_order') return copy.kindOptions.medical_order;
    return copy.kindOptions.archive;
  };

  const subTypeLabel = (doc: ClinicalDocumentRecord): string => {
    if (doc.kind === 'certificate' && doc.subType !== 'memed_atestado') {
      return getCertificateTypeLabel(doc.subType, doc.country === 'BR' ? 'BR' : 'AR');
    }
    if (doc.subType === 'memed_atestado') return 'Atestado Memed';
    return doc.subType.replace(/_/g, ' ');
  };

  const alertMessage = (alert: OperationalDocumentAlert): string => {
    if (alert.code === 'integration_unconfigured') return copy.alertFarmalinkUnconfigured;
    if (alert.code === 'integration_unreachable') {
      return `${copy.alertIntegrationUnreachable} ${alert.provider ?? ''}`.trim();
    }
    if (alert.code === 'farmalink_queue_pending') {
      return `${copy.alertFarmalinkQueuePending} ${alert.count ?? 0}`;
    }
    if (alert.code === 'issued_without_pdf') {
      return `${copy.alertIssuedWithoutPdf} ${alert.count ?? 0}`;
    }
    return `${copy.alertIssuedNotVisible} ${alert.count ?? 0}`;
  };

  const renderIntegrationCard = (card: IntegrationObservabilityCard) => {
    const isMemed = card.provider === 'memed';
    const effectiveEnv = card.environment === 'production'
      ? copy.integrationEnvProduction
      : card.environment === 'homologation'
        ? copy.integrationEnvHomologation
        : copy.integrationEnvNotConfigured;

    const effectiveHealth = isMemed && memedHealth?.providerReachable === false && card.credentialsConfigured
      ? copy.integrationHealthDegraded
      : card.health === 'healthy'
        ? copy.integrationHealthHealthy
        : card.health === 'degraded'
          ? copy.integrationHealthDegraded
          : card.health === 'disabled'
            ? copy.integrationHealthDisabled
            : copy.integrationHealthNotConfigured;

    const clinicalStatusValue = isMemed
      ? brClinicalStatus ?? card.clinicalStatus ?? copy.noData
      : arClinicalStatus ?? card.clinicalStatus ?? copy.noData;

    return (
      <article
        key={card.provider}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-sky-700">
              {isMemed ? 'Memed · Brasil' : 'Farmalink / RCTA · Argentina'}
            </p>
            <h4 className="mt-1 text-base font-semibold text-slate-950">
              {effectiveHealth}
            </h4>
          </div>
          <span
            className={
              'rounded-full border px-2.5 py-0.5 text-xs font-semibold ' +
              (card.health === 'healthy'
                ? 'border-sky-200 bg-sky-50 text-[#0284C7]'
                : card.health === 'degraded'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700')
            }
          >
            {effectiveEnv}
          </span>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 p-2">
            <dt className="text-slate-500">{copy.integrationCredsLabel}</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {card.credentialsConfigured
                ? copy.integrationConfiguredYes
                : copy.integrationConfiguredNo}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <dt className="text-slate-500">{copy.integrationQueueLabel}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
              {card.pendingQueueCount}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <dt className="text-slate-500">{copy.integrationClinicalStatusLabel}</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{clinicalStatusValue}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <dt className="text-slate-500">{copy.integrationOwnerLabel}</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{copy.integrationOwnerAdmin}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <dt className="text-slate-500">{copy.integrationLastSuccessLabel}</dt>
            <dd className="mt-0.5 font-medium text-slate-800">
              {card.lastSuccessAt
                ? formatOpDateTime(card.lastSuccessAt)
                : copy.noData}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <dt className="text-slate-500">{copy.integrationLastErrorLabel}</dt>
            <dd className="mt-0.5 font-medium text-slate-800">
              {card.lastErrorCode
                ? `${card.lastErrorCode}${card.lastErrorAt ? ` · ${formatOpDateTime(card.lastErrorAt)}` : ''}`
                : copy.noData}
            </dd>
          </div>
        </dl>

        {isMemed && memedHealth && (
          <div className="mt-3 space-y-1 text-xs text-slate-600">
            <p>
              {copy.integrationEffectiveFlagsLabel}: RX{' '}
              <strong>{memedHealth.effectiveFlags?.MEMED_RX_ENABLED ? 'true' : 'false'}</strong> ·
              Mobile{' '}
              <strong>{memedHealth.effectiveFlags?.MEMED_MOBILE_ENABLED ? 'true' : 'false'}</strong> ·
              E2E{' '}
              <strong>{memedHealth.clinicalEndToEndVerified ? 'verified' : 'pending'}</strong>
              {consentSummary
                ? ` · LGPD ${consentSummary.br_active}/${consentSummary.br_total}`
                : ''}
            </p>
            {(memedHealth.pilotReadiness?.blockers?.length ?? 0) > 0 && (
              <p className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-slate-800">
                <strong>{copy.integrationBlockersLabel}:</strong>{' '}
                {memedHealth.pilotReadiness?.blockers?.join(' · ')}
              </p>
            )}
            <p className="text-[11px] text-slate-500">{copy.integrationMemedBoundary}</p>
          </div>
        )}

        {!isMemed && (
          <p className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-slate-800">
            {copy.integrationFarmalinkBoundary}
          </p>
        )}
      </article>
    );
  };

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-sky-700">
            {copy.definitionTitle}
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-950">{copy.heading}</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">{copy.subtitle}</p>
          {overview?.generated_at && (
            <p className="mt-2 text-xs text-slate-500">
              <AdminTimestamp value={overview.generated_at} initialLocale={locale} />
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0284C7] transition hover:bg-sky-50 disabled:opacity-50"
        >
          <RefreshCcw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {copy.refresh}
        </button>
      </div>

      {loading && !overview && (
        <p role="status" className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          {copy.loading}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </p>
      )}

      {overview && (
        <>
          {/* Operational Alerts */}
          {overview.alerts.length > 0 && (
            <div className="space-y-2" aria-label={copy.alertsHeading}>
              {overview.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={
                    'flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold ' +
                    (alert.severity === 'critical'
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : 'border-sky-200 bg-sky-50 text-slate-900')
                  }
                >
                  <AlertTriangle
                    className={
                      'h-4 w-4 shrink-0 ' +
                      (alert.severity === 'critical' ? 'text-rose-600' : 'text-[#0284C7]')
                    }
                  />
                  <span>{alertMessage(alert)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Metric Definition & Numerator/Denominator Summary */}
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs text-slate-800">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <p className="font-bold text-[#0284C7]">{copy.definitionNumeratorLabel}</p>
                <p className="mt-0.5 leading-5 text-slate-700">{copy.definitionNumeratorText}</p>
              </div>
              <div>
                <p className="font-bold text-[#0284C7]">{copy.definitionDenominatorLabel}</p>
                <p className="mt-0.5 leading-5 text-slate-700">{copy.definitionDenominatorText}</p>
              </div>
            </div>
            {filters.qaScope === 'real_only' && (
              <p className="mt-2 font-semibold text-slate-700">
                {copy.qaExcludedNotice}{' '}
                <span className="rounded-full border border-sky-200 bg-white px-2 py-0.5 tabular-nums text-[#0284C7]">
                  {filtered.metrics.qaExcludedCount}
                </span>
              </p>
            )}
          </div>

          {/* 4 KPI Cards with 1:1 parity */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-xl border border-sky-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">{copy.kpiVisibleTitle}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">
                {filtered.metrics.ratioLabel}
              </p>
              <p className="mt-1 text-xs text-slate-600">{copy.kpiVisibleDetail}</p>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">{copy.kpiCertificatesTitle}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">
                {certificatesSliceMetrics.ratioLabel}
              </p>
              <p className="mt-1 text-xs text-slate-600">{copy.kpiCertificatesDetail}</p>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">{copy.kpiPendingTitle}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#0284C7]">
                {filtered.metrics.pendingPipeline}
              </p>
              <p className="mt-1 text-xs text-slate-600">{copy.kpiPendingDetail}</p>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">{copy.kpiDraftRevokedTitle}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">
                {filtered.metrics.drafts + filtered.metrics.revoked}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {copy.kpiDraftRevokedDetailPrefix} {filtered.metrics.drafts} ·{' '}
                {copy.kpiDraftRevokedDetailSuffix} {filtered.metrics.revoked}
              </p>
            </article>
          </div>

          {/* Breakdown of documents outside the numerator */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">{copy.causesHeading}</h3>
            {activeReasons.length === 0 ? (
              <p className="mt-2 text-xs text-slate-600">{copy.causesEmpty}</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {activeReasons.map((reason) => (
                  <span
                    key={reason}
                    className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-slate-800"
                  >
                    <span>{copy.reasons[reason]}</span>
                    <strong className="tabular-nums text-[#0284C7]">
                      {filtered.metrics.byReason[reason]}
                    </strong>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Integrations panel */}
          <div className="space-y-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {copy.integrationsHeading}
              </h3>
              <p className="text-xs text-slate-600">{copy.integrationsSubheading}</p>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {overview.integrations.map(renderIntegrationCard)}
            </div>
          </div>

          {/* Filters */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <label className="text-xs font-semibold text-slate-600">
                {copy.filterKindLabel}
                <select
                  value={filters.kind}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      kind: e.target.value as 'all' | ClinicalDocumentKind,
                    }))
                  }
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-normal text-slate-900"
                >
                  <option value="all">{copy.kindOptions.all}</option>
                  <option value="certificate">{copy.kindOptions.certificate}</option>
                  <option value="prescription">{copy.kindOptions.prescription}</option>
                  <option value="medical_order">{copy.kindOptions.medical_order}</option>
                  <option value="archive">{copy.kindOptions.archive}</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600">
                {copy.filterCountryLabel}
                <select
                  value={filters.country}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      country: e.target.value as 'all' | ClinicalDocumentCountry,
                    }))
                  }
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-normal text-slate-900"
                >
                  <option value="all">{copy.countryOptions.all}</option>
                  <option value="AR">{copy.countryOptions.AR}</option>
                  <option value="BR">{copy.countryOptions.BR}</option>
                  <option value="UNKNOWN">{copy.countryOptions.UNKNOWN}</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600">
                {copy.filterStateLabel}
                <select
                  value={filters.state}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      state: e.target.value as 'all' | ClinicalDocumentStateBucket,
                    }))
                  }
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-normal text-slate-900"
                >
                  <option value="all">{copy.stateOptions.all}</option>
                  <option value="visible">{copy.stateOptions.visible}</option>
                  <option value="pending">{copy.stateOptions.pending}</option>
                  <option value="draft">{copy.stateOptions.draft}</option>
                  <option value="revoked">{copy.stateOptions.revoked}</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600">
                {copy.filterPeriodLabel}
                <select
                  value={periodPreset}
                  onChange={(e) => {
                    const next = normalizeAdminPeriodPreset(e.target.value, 'all');
                    setPeriodPreset(next);
                  }}
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-normal text-slate-900"
                >
                  <option value="today">{periodCopy.today}</option>
                  <option value="yesterday">{periodCopy.yesterday}</option>
                  <option value="this_week">{periodCopy.this_week}</option>
                  <option value="7d">{copy.periodOptions.d7}</option>
                  <option value="30d">{copy.periodOptions.d30}</option>
                  <option value="90d">{copy.periodOptions.d90}</option>
                  <option value="custom">{periodCopy.custom}</option>
                  <option value="all">{copy.periodOptions.all}</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600">
                {copy.filterQaLabel}
                <select
                  value={filters.qaScope}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      qaScope: e.target.value as ClinicalDocumentQaScope,
                    }))
                  }
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-normal text-slate-900"
                >
                  <option value="real_only">{copy.qaOptions.real_only}</option>
                  <option value="all">{copy.qaOptions.all}</option>
                  <option value="qa_only">{copy.qaOptions.qa_only}</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-600">
                {copy.filterSearchLabel}
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={filters.search ?? ''}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, search: e.target.value }))
                    }
                    placeholder={copy.filterSearchPlaceholder}
                    className="min-h-10 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-sm font-normal text-slate-900"
                  />
                </div>
              </label>
            </div>

            {periodPreset === 'custom' && (
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <label className="text-xs font-semibold text-slate-600">
                  {periodCopy.fromDate}
                  <input
                    type="date"
                    value={fromDate || todayYmd}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="mt-1 block rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {periodCopy.toDate}
                  <input
                    type="date"
                    value={toDate || fromDate || todayYmd}
                    onChange={(e) => setToDate(e.target.value)}
                    className="mt-1 block rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900"
                  />
                </label>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-600">
                {copy.listCounterPrefix} <strong className="tabular-nums">{filtered.items.length}</strong>{' '}
                {copy.listCounterMiddle}{' '}
                <strong className="tabular-nums text-[#0284C7]">
                  {filtered.metrics.ratioLabel}
                </strong>{' '}
                · {periodCopy.calculatedInTz}: <strong>{periodRange.timeZoneTag}</strong>
              </p>
              <button
                type="button"
                disabled={filtered.items.length === 0}
                onClick={() => {
                  const csv = buildAdminCsv({
                    reportTitle: copy.heading,
                    prefs,
                    countryFilter: filters.country === 'all' ? 'ALL' : filters.country,
                    periodRange,
                    headers: [
                      copy.colType,
                      copy.colCountry,
                      copy.colIssuerPatient,
                      copy.colStatus,
                      copy.colDate,
                      'ID',
                    ],
                    rows: filtered.items.map((doc) => [
                      `${kindLabel(doc.kind)} (${subTypeLabel(doc)})`,
                      `${doc.country} · ${doc.isQa ? copy.badgeQa : copy.badgeReal}`,
                      `${doc.doctorLabel ?? '—'} / ${doc.patientRef ?? '—'}`,
                      `${doc.status}${doc.exclusionReason ? ` (${copy.reasons[doc.exclusionReason]})` : ''}`,
                      formatOpDateTime(doc.createdAt),
                      doc.id,
                    ]),
                  });
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `autamedica-documents-${todayYmd}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {dict.admin.preferencesBar.exportCsv}
              </button>
            </div>
          </div>

          {/* Unified Document Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="p-3">{copy.colType}</th>
                  <th className="p-3">{copy.colCountry}</th>
                  <th className="p-3">{copy.colIssuerPatient}</th>
                  <th className="p-3">{copy.colStatus}</th>
                  <th className="p-3">{copy.colPipeline}</th>
                  <th className="p-3">{copy.colDate}</th>
                  <th className="p-3">{copy.colAction}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-sm text-slate-500">
                      {copy.emptyList}
                    </td>
                  </tr>
                ) : (
                  filtered.items.map((doc) => {
                    const reasonLabel = doc.exclusionReason
                      ? copy.reasons[doc.exclusionReason]
                      : copy.badgeVisible;
                    return (
                      <tr key={`${doc.kind}-${doc.id}`} className="border-t border-slate-100">
                        <td className="p-3">
                          <p className="font-semibold text-slate-900">{kindLabel(doc.kind)}</p>
                          <p className="text-xs capitalize text-slate-500">{subTypeLabel(doc)}</p>
                          {doc.verificationCode && (
                            <p className="mt-0.5 font-mono text-[11px] text-[#0284C7]">
                              {doc.verificationCode}
                            </p>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-semibold text-[#0284C7]">
                              {doc.country}
                            </span>
                            <span
                              className={
                                'rounded-full border px-2 py-0.5 text-xs font-semibold ' +
                                (doc.isQa
                                  ? 'border-slate-300 bg-slate-100 text-slate-700'
                                  : 'border-sky-200 bg-white text-slate-700')
                              }
                            >
                              {doc.isQa ? copy.badgeQa : copy.badgeReal}
                            </span>
                          </div>
                        </td>
                        <td className="p-3 text-xs text-slate-700">
                          <p className="font-medium text-slate-900">
                            {doc.doctorLabel ?? copy.noData}
                          </p>
                          <p className="font-mono text-slate-500">
                            {doc.patientRef ? `…${doc.patientRef}` : copy.noData}
                          </p>
                        </td>
                        <td className="p-3">
                          <span
                            className={
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ' +
                              (doc.exclusionReason === null
                                ? 'border-sky-200 bg-sky-50 text-[#0284C7]'
                                : doc.stage === 'revoked'
                                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                                  : 'border-slate-200 bg-slate-50 text-slate-700')
                            }
                          >
                            {doc.status}
                          </span>
                          <p className="mt-1 text-xs text-slate-600">{reasonLabel}</p>
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1 text-[11px]">
                            {(
                              [
                                [copy.stepEmitted, doc.steps.emitted],
                                [copy.stepSigned, doc.steps.signed],
                                [copy.stepPdf, doc.steps.pdfGenerated],
                                [copy.stepPatient, doc.steps.visibleToPatient],
                                [copy.stepQr, doc.steps.qrVerifiable],
                              ] as const
                            ).map(([label, ok]) => (
                              <span
                                key={label}
                                className={
                                  'rounded px-1.5 py-0.5 font-medium ' +
                                  (ok
                                    ? 'border border-sky-200 bg-sky-50 text-[#0284C7]'
                                    : 'border border-slate-200 bg-white text-slate-400')
                                }
                              >
                                {label}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3 text-xs text-slate-600">
                          <AdminTimestamp
                            value={doc.createdAt}
                            recordCountry={doc.country === 'UNKNOWN' ? null : doc.country}
                            initialLocale={locale}
                          />
                        </td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => setSelectedDoc(doc)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {copy.viewDetail}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Audited Document Detail Panel */}
          {selectedDoc && (
            <article className="rounded-xl border border-sky-300 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-sky-700">
                    {kindLabel(selectedDoc.kind)} · {subTypeLabel(selectedDoc)}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold text-slate-950">
                    {copy.detailHeading}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">{copy.detailAuditNotice}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const link = buildAdminRecordDeepLink('/admin/governance', selectedDoc.id, {
                        tab: 'documents',
                        recordKind: selectedDoc.kind,
                        currentSearch: typeof window !== 'undefined' ? window.location.search : '',
                        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
                      });
                      void navigator.clipboard?.writeText(link);
                      setCopiedLink(true);
                      window.setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedLink ? dict.admin.preferencesBar.linkCopied : dict.admin.preferencesBar.copyLink}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDoc(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    {copy.closeDetail}
                  </button>
                </div>
              </div>

              {doesOperatorLocaleDifferFromRecordCountry(locale, selectedDoc.country) && (
                <p className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900">
                  {dict.admin.confirmDialog.localeMismatchWarning}
                </p>
              )}

              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {copy.detailPipelineTitle}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-5">
                  {(
                    [
                      [copy.stepEmitted, selectedDoc.steps.emitted],
                      [copy.stepSigned, selectedDoc.steps.signed],
                      [copy.stepPdf, selectedDoc.steps.pdfGenerated],
                      [copy.stepPatient, selectedDoc.steps.visibleToPatient],
                      [copy.stepQr, selectedDoc.steps.qrVerifiable],
                    ] as const
                  ).map(([label, ok]) => (
                    <div
                      key={label}
                      className={
                        'flex items-center gap-2 rounded-lg border p-2.5 text-xs font-semibold ' +
                        (ok
                          ? 'border-sky-200 bg-sky-50 text-[#0284C7]'
                          : 'border-slate-200 bg-slate-50 text-slate-500')
                      }
                    >
                      {ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0EA5E9]" />
                      ) : (
                        <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-slate-500">{copy.detailCodeLabel}</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                    {selectedDoc.verificationCode ?? selectedDoc.providerReference ?? selectedDoc.id}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-slate-500">{copy.detailProviderLabel}</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {copy.providers[selectedDoc.provider]}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-slate-500">{copy.detailSignatureMethodLabel}</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {selectedDoc.signatureMethod ?? copy.noData}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-slate-500">{copy.detailSignatureHashLabel}</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">
                    {selectedDoc.signatureHashPrefix ?? copy.noData}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-slate-500">{copy.detailQaSignalLabel}</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {selectedDoc.isQa
                      ? `${copy.badgeQa}${selectedDoc.qaSignal ? ` (${selectedDoc.qaSignal})` : ''}`
                      : copy.badgeReal}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-slate-500">{copy.detailExclusionLabel}</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {selectedDoc.exclusionReason
                      ? copy.reasons[selectedDoc.exclusionReason]
                      : copy.detailNoExclusion}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                {selectedDoc.previewUrl ? (
                  <a
                    href={selectedDoc.previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0284C7]"
                  >
                    <FileCheck2 className="h-4 w-4" />
                    {copy.detailPreviewPdf}
                  </a>
                ) : (
                  <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    {copy.detailPreviewUnavailable}
                  </span>
                )}

                {selectedDoc.verifyUrl && (
                  <a
                    href={selectedDoc.verifyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-200 bg-white px-4 py-2 text-xs font-semibold text-[#0284C7] transition hover:bg-sky-50"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {copy.detailOpenVerify}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </article>
          )}

          {/* Sanitized audit events */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">{copy.eventsHeading}</h3>
            {overview.recent_events.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">{copy.eventsEmpty}</p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100">
                {overview.recent_events.slice(0, 20).map((evt) => (
                  <p key={evt.id} className="py-2 text-xs text-slate-700">
                    <span className="text-slate-500">
                      <AdminTimestamp
                        value={evt.created_at}
                        recordCountry={evt.country_code}
                        initialLocale={locale}
                      />
                    </span>{' '}
                    · <strong>{evt.country_code ?? '—'}</strong> ·{' '}
                    {evt.provider ?? evt.resource_type} · {evt.action}
                    {evt.error_code ? ` · ${evt.error_code}` : ''}
                  </p>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
