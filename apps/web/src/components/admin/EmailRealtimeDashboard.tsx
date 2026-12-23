'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileCode2,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase-browser';
import { fetchAdminJson } from '@/lib/admin/admin-fetch';
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences';
import { syncAdminUrlParams } from '@/lib/admin/operator-context';
import type { Locale } from '@/i18n/index';
import type {
  DeliveryLifecycleState,
  EmailCountry,
  EmailDeliveryRecord,
  EmailObservabilitySnapshot,
  EmailPeriodDays,
  EmailProviderId,
  EmailQaScope,
  NormalizedEmailEventRecord,
} from '@/lib/email/email-observability';
import type { EmailTemplateCatalogEntry } from '@/lib/email/email-templates-catalog';
import { AdminTimestamp } from './AdminTimestamp';

interface EmailOverviewPayload extends EmailObservabilitySnapshot {
  templates: EmailTemplateCatalogEntry[];
  resendAudit: Array<{
    id: string;
    actorId: string | null;
    action: string;
    jobId: string | null;
    reason: string | null;
    jobType: string | null;
    newJobId: string | null;
    createdAt: string;
  }>;
  sourceStatus: {
    emailJobsOk: boolean;
    growthEventsOk: boolean;
    realtimeLogOk: boolean;
  };
}

interface ChartBucket {
  time: string;
  entregados: number;
  abiertos: number;
  clics: number;
}

interface TopLead {
  email: string;
  opens: number;
  clicks: number;
  delivered: number;
  bounced: number;
  total: number;
  score: number;
  lastEventAt: string;
  lastSubject: string | null;
}

type ActiveTab = 'deliveries' | 'events' | 'suppressions' | 'templates';

export interface EmailRealtimeDashboardProps {
  initialLocale?: Locale;
  canResend?: boolean;
}

export function EmailRealtimeDashboard({
  initialLocale,
  canResend = false,
}: EmailRealtimeDashboardProps = {}) {
  const { locale, timeZone, dict, formatTime, formatDateTime } = useAdminPreferences({ initialLocale });
  const copy = dict.admin.emailObservability;
  const [activeTab, setActiveTab] = useState<ActiveTab>('deliveries');
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [overview, setOverview] = useState<EmailOverviewPayload | null>(null);

  // Filters
  const [days, setDays] = useState<EmailPeriodDays>(30);
  const [provider, setProvider] = useState<'all' | EmailProviderId>('all');
  const [jobType, setJobType] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<'all' | DeliveryLifecycleState>('all');
  const [country, setCountry] = useState<'all' | EmailCountry>('all');
  const [localeFilter, setLocaleFilter] = useState<'all' | Locale>('all');
  const [qaScope, setQaScope] = useState<EmailQaScope>('real_only');
  const [selectedSubject, setSelectedSubject] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('subject') ?? '' : '',
  );
  const [searchEmail, setSearchEmail] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('q') ?? '' : '',
  );

  // Delivery detail modal + audited resend
  const [selectedDelivery, setSelectedDelivery] = useState<EmailDeliveryRecord | null>(null);
  const [resendReason, setResendReason] = useState('');
  const [resendSubmitting, setResendSubmitting] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Template catalog previewer
  const [previewLocale, setPreviewLocale] = useState<Locale>(locale);
  const [selectedTemplateType, setSelectedTemplateType] = useState<string>('patient_prescription_ready');
  const [previewFormat, setPreviewFormat] = useState<'html' | 'text'>('html');

  useEffect(() => {
    setPreviewLocale(locale);
  }, [locale]);

  useEffect(() => {
    syncAdminUrlParams(
      {
        q: searchEmail.trim() || null,
        subject: selectedSubject || null,
        tz: timeZone,
      },
      { replace: true },
    );
  }, [searchEmail, selectedSubject, timeZone]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const params = new URLSearchParams();
      params.set('days', String(days));
      params.set('provider', provider);
      params.set('jobType', jobType);
      params.set('state', stateFilter);
      params.set('country', country);
      params.set('locale', localeFilter);
      params.set('qaScope', qaScope);
      if (selectedSubject) params.set('subject', selectedSubject);
      if (searchEmail.trim()) params.set('search', searchEmail.trim());

      const data = await fetchAdminJson<EmailOverviewPayload>(`/api/admin/email/overview?${params.toString()}`);
      setOverview(data);
    } catch (error) {
      setFetchError(error instanceof Error ? error.message : copy.loadError);
    } finally {
      setLoading(false);
    }
  }, [
    copy.loadError,
    country,
    days,
    jobType,
    localeFilter,
    provider,
    qaScope,
    searchEmail,
    selectedSubject,
    stateFilter,
  ]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Realtime subscription refreshes server-backed observability when new webhook events arrive
  useEffect(() => {
    let client: ReturnType<typeof getBrowserSupabaseClient> | null = null;
    try {
      client = getBrowserSupabaseClient();
    } catch {
      return;
    }
    const channel = client
      .channel('realtime_emails_observability')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'email_events_log' },
        () => {
          void loadOverview();
        },
      )
      .subscribe();

    return () => {
      client?.removeChannel(channel);
    };
  }, [loadOverview]);

  const events = useMemo(() => overview?.events ?? [], [overview?.events]);
  const deliveries = useMemo(() => overview?.deliveries ?? [], [overview?.deliveries]);
  const suppressions = useMemo(() => overview?.suppressions ?? [], [overview?.suppressions]);
  const templates = useMemo(() => overview?.templates ?? [], [overview?.templates]);

  const recentEvents = useMemo(() => {
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    return events.filter((event) => {
      const t = new Date(event.at).getTime();
      return !Number.isNaN(t) && t >= oneHourAgo;
    });
  }, [events]);

  const chartData = useMemo(() => {
    const grouped: Record<string, ChartBucket> = {};
    for (const event of [...recentEvents].reverse()) {
      const date = new Date(event.at);
      if (Number.isNaN(date.getTime())) continue;
      const min = formatTime(date);
      if (!grouped[min]) grouped[min] = { time: min, entregados: 0, abiertos: 0, clics: 0 };
      if (event.eventType === 'delivered') grouped[min].entregados += 1;
      if (event.eventType === 'opened') grouped[min].abiertos += 1;
      if (event.eventType === 'clicked') grouped[min].clics += 1;
    }
    return Object.values(grouped);
  }, [recentEvents, formatTime]);

  const chartMax = Math.max(
    1,
    ...chartData.map((bucket) => bucket.entregados + bucket.abiertos + bucket.clics),
  );

  const topLeads = useMemo(() => calculateTopLeads(events), [events]);

  const activeTemplate = useMemo(
    () => templates.find((tpl) => tpl.jobType === selectedTemplateType) ?? templates[0] ?? null,
    [selectedTemplateType, templates],
  );

  const hasActiveFilters = Boolean(
    selectedSubject ||
      searchEmail ||
      provider !== 'all' ||
      jobType !== 'all' ||
      stateFilter !== 'all' ||
      country !== 'all' ||
      localeFilter !== 'all' ||
      qaScope !== 'real_only' ||
      days !== 30,
  );

  function resetFilters() {
    setDays(30);
    setProvider('all');
    setJobType('all');
    setStateFilter('all');
    setCountry('all');
    setLocaleFilter('all');
    setQaScope('real_only');
    setSelectedSubject('');
    setSearchEmail('');
  }

  async function handleAuditedResend(delivery: EmailDeliveryRecord) {
    setResendFeedback(null);
    if (resendReason.trim().length < 5) {
      setResendFeedback({ kind: 'error', text: copy.deliveries.resendReasonLabel });
      return;
    }

    setResendSubmitting(true);
    try {
      await fetchAdminJson('/api/admin/email/resend', {
        method: 'POST',
        body: JSON.stringify({ jobId: delivery.id, reason: resendReason.trim() }),
      });
      setResendFeedback({ kind: 'success', text: copy.deliveries.resendQueuedSuccess });
      setResendReason('');
      await loadOverview();
    } catch (error) {
      setResendFeedback({
        kind: 'error',
        text: error instanceof Error ? error.message : dict.admin.common.errorGeneric,
      });
    } finally {
      setResendSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-sky-700">{copy.eyebrow}</p>
          <h2 className="mt-1 text-xl font-bold text-slate-900">{copy.heading}</h2>
          <p className="mt-1 text-sm text-slate-500">{copy.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              {copy.clearFilters}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {copy.refreshButton}
          </button>
        </div>
      </div>

      {/* Safe Mode / QA Banner */}
      {overview?.safeMode && (
        <div className="flex items-center gap-2 rounded-md border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <ShieldCheck className="h-4 w-4 shrink-0 text-sky-600" />
          <span>{copy.safeModeBanner}</span>
        </div>
      )}

      {/* Error Banner */}
      {fetchError && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {fetchError}
        </div>
      )}

      {/* Global Zero-Event Explanation */}
      {overview?.zeroReason && (
        <div className="flex items-start gap-3 rounded-md border border-sky-200 bg-sky-50/70 px-4 py-3 text-sm text-slate-800">
          <Mail className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <div>
            <p className="font-semibold text-slate-900">{copy.zeroReasons[overview.zeroReason]}</p>
            {overview.summary.qaExcludedDeliveries > 0 && (
              <p className="mt-1 text-xs text-slate-600">
                {overview.summary.qaExcludedDeliveries} {copy.qaExcludedNote}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Operational Alerts */}
      {overview && (
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              {copy.alerts.sectionTitle}
            </h3>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {overview.alerts.length}
            </span>
          </div>
          {overview.alerts.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <CheckCircle2 className="h-4 w-4 text-sky-600" />
              <span>{copy.alerts.none}</span>
            </div>
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {overview.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-xs ${
                    alert.severity === 'critical'
                      ? 'border-red-200 bg-red-50 text-red-900'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-semibold">
                      {copy.alerts.codes[alert.code]}
                      {alert.provider !== 'all' ? ` · ${alert.provider.toUpperCase()}` : ''}
                    </div>
                    <div className="mt-0.5 opacity-90">{alert.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Provider Health Cards (Brevo × Resend) */}
      {overview && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-800">{copy.providers.sectionTitle}</h3>
          <div className="grid gap-4 lg:grid-cols-2">
            {overview.providers.map((card) => (
              <div
                key={card.provider}
                className="space-y-3 rounded-lg border border-slate-200 bg-white p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-base font-bold uppercase tracking-wide text-slate-900">
                      {card.provider}
                    </span>
                    <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {copy.providers.environment}: {card.environment}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      card.status === 'healthy'
                        ? 'bg-sky-50 text-sky-700'
                        : card.status === 'silent_webhooks'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {copy.providers.statusLabels[card.status]}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-3">
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.providers.credentials}</div>
                    <div className="font-semibold text-slate-800">
                      {card.credentialsConfigured ? copy.providers.configured : copy.providers.missing}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.providers.webhookAuth}</div>
                    <div className="font-semibold text-slate-800">
                      {card.webhookSecretConfigured ? copy.providers.configured : copy.providers.missing}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.providers.senderDomain}</div>
                    <div className="font-mono text-[11px] font-semibold text-slate-800">
                      {card.senderDomain}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.providers.lastSend}</div>
                    <div className="font-medium text-slate-800">
                      {card.lastSentAt ? formatDateTime(card.lastSentAt) : copy.providers.none}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.providers.lastEvent}</div>
                    <div className="font-medium text-slate-800">
                      {card.lastEventAt ? formatDateTime(card.lastEventAt) : copy.providers.none}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.providers.dnsAuth}</div>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {(['spf', 'dkim', 'dmarc'] as const).map((record) => (
                        <span
                          key={record}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            card.dnsAuth[record] === 'verified'
                              ? 'bg-sky-100 text-sky-800'
                              : card.dnsAuth[record] === 'failed'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {record}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                  <div>
                    <span className="font-semibold text-slate-700">{copy.providers.webhookUrl}: </span>
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">
                      {card.webhookEndpoint}
                    </code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">{copy.providers.primaryFor}: </span>
                    <span>{card.ownedPrimaryTypes.join(', ')}</span>
                  </div>
                  {card.lastError && (
                    <div className="rounded bg-red-50 px-2 py-1 text-red-700">
                      <span className="font-semibold">{copy.providers.lastError}: </span>
                      {card.lastError}
                    </div>
                  )}
                  {card.whyZero && (
                    <div className="rounded bg-sky-50 px-2 py-1 text-sky-900">
                      {copy.zeroReasons[card.whyZero]}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Multi-Dimensional Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-xs font-semibold text-slate-600">
          {copy.filters.period}
          <select
            value={String(days)}
            onChange={(e) => setDays(e.target.value === 'all' ? 'all' : (Number(e.target.value) as EmailPeriodDays))}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            <option value="7">{copy.filters.period7d}</option>
            <option value="30">{copy.filters.period30d}</option>
            <option value="90">{copy.filters.period90d}</option>
            <option value="all">{copy.filters.periodAll}</option>
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          {copy.filters.provider}
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as 'all' | EmailProviderId)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">{copy.filters.allProviders}</option>
            <option value="brevo">Brevo</option>
            <option value="resend">Resend</option>
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          {copy.filters.jobType}
          <select
            value={jobType}
            onChange={(e) => setJobType(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">{copy.filters.allTypes}</option>
            {(overview?.availableJobTypes ?? []).map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          {copy.filters.state}
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value as 'all' | DeliveryLifecycleState)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">{copy.filters.allStates}</option>
            {(
              [
                'pending',
                'sent',
                'delivered',
                'delayed',
                'bounced',
                'complained',
                'failed',
                'suppressed',
                'cancelled',
              ] as const
            ).map((stateKey) => (
              <option key={stateKey} value={stateKey}>
                {copy.deliveries.states[stateKey]}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          {copy.filters.country}
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value as 'all' | EmailCountry)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">{copy.filters.allCountries}</option>
            <option value="AR">Argentina (AR)</option>
            <option value="BR">Brasil (BR)</option>
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          {copy.filters.locale}
          <select
            value={localeFilter}
            onChange={(e) => setLocaleFilter(e.target.value as 'all' | Locale)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">{copy.filters.allLocales}</option>
            <option value="es">Español (ES)</option>
            <option value="pt">Português (PT)</option>
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          {copy.filters.qaScope}
          <select
            value={qaScope}
            onChange={(e) => setQaScope(e.target.value as EmailQaScope)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            <option value="real_only">{copy.filters.qaRealOnly}</option>
            <option value="all">{copy.filters.qaAll}</option>
            <option value="qa_only">{copy.filters.qaOnly}</option>
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          {copy.filters.subject}
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          >
            <option value="">
              {copy.filters.allSubjects} ({overview?.availableSubjects.length ?? 0})
            </option>
            {(overview?.availableSubjects ?? []).map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-4">
          {copy.filters.searchLabel}
          <input
            type="text"
            value={searchEmail}
            onChange={(e) => setSearchEmail(e.target.value)}
            placeholder={copy.filters.searchPlaceholder}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-sky-500 focus:outline-none"
          />
        </label>
      </div>

      {/* KPI Counter Grid */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          <StatBox label={copy.stats.pending} value={overview?.summary.pending ?? 0} color="text-slate-700" />
          <StatBox label={copy.stats.sent} value={overview?.summary.sent ?? 0} color="text-sky-700" />
          <StatBox label={copy.stats.delivered} value={overview?.summary.delivered ?? 0} color="text-sky-600" />
          <StatBox label={copy.stats.opened} value={overview?.summary.opened ?? 0} color="text-blue-600" />
          <StatBox label={copy.stats.clicks} value={overview?.summary.clicked ?? 0} color="text-sky-800" />
          <StatBox label={copy.stats.bounced} value={overview?.summary.bounced ?? 0} color="text-red-600" />
          <StatBox label={copy.stats.failed} value={overview?.summary.failed ?? 0} color="text-red-700" />
          <StatBox label={copy.stats.suppressed} value={overview?.summary.suppressed ?? 0} color="text-amber-700" />
        </div>
        <p className="text-xs text-slate-500">
          {copy.stats.definitionsNote}
          {(overview?.summary.qaExcludedDeliveries ?? 0) > 0
            ? ` · ${overview?.summary.qaExcludedDeliveries} ${copy.qaExcludedNote}`
            : ''}
        </p>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'deliveries', label: `${copy.tabs.deliveries} (${deliveries.length})` },
            { id: 'events', label: `${copy.tabs.events} (${events.length})` },
            { id: 'suppressions', label: `${copy.tabs.suppressions} (${suppressions.length})` },
            { id: 'templates', label: `${copy.tabs.templates} (${templates.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === tab.id
                ? 'bg-[#0284C7] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-sky-50 hover:text-sky-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Outbox Deliveries & Timeline */}
      {activeTab === 'deliveries' && (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-800">{copy.deliveries.title}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">{copy.deliveries.colType}</th>
                  <th className="px-4 py-3">{copy.deliveries.colRecipient}</th>
                  <th className="px-4 py-3">{copy.deliveries.colProvider}</th>
                  <th className="px-4 py-3">{copy.deliveries.colLocaleCountry}</th>
                  <th className="px-4 py-3">{copy.deliveries.colState}</th>
                  <th className="px-4 py-3">{copy.deliveries.colCorrelation}</th>
                  <th className="px-4 py-3">{copy.deliveries.colDate}</th>
                  <th className="px-4 py-3 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deliveries.slice(0, 100).map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{item.jobType}</div>
                      <div className="text-[11px] text-slate-500">v{item.templateVersion}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-slate-800">{item.recipientMasked}</div>
                      {item.isQa && (
                        <span className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          QA
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 uppercase text-slate-700">{item.provider}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {item.locale.toUpperCase()} · {item.country}
                    </td>
                    <td className="px-4 py-3">
                      <StateBadge state={item.state} label={copy.deliveries.states[item.state]} />
                    </td>
                    <td className="max-w-[160px] truncate px-4 py-3 font-mono text-[11px] text-slate-500">
                      {item.correlationId ?? '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDateTime(item.lastEventAt ?? item.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDelivery(item);
                          setResendReason('');
                          setResendFeedback(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {copy.deliveries.inspectButton}
                      </button>
                    </td>
                  </tr>
                ))}
                {deliveries.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                      {copy.deliveries.empty}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Events Chart, Top Leads & Unified Event Stream */}
      {activeTab === 'events' && (
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{dict.admin.emailRealtime.heading}</h3>
            <p className="text-sm text-slate-500">{dict.admin.emailRealtime.subtitle}</p>
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-800">{copy.events.chartTitle}</h3>
            <div className="h-64">
              <div className="flex h-full items-end gap-2 border-b border-l border-slate-200 px-3 pb-6">
                {chartData.length === 0 ? (
                  <div className="flex h-full w-full items-center justify-center text-sm text-slate-400">
                    {copy.events.noRecentEvents}
                  </div>
                ) : (
                  chartData.map((bucket) => {
                    const total = bucket.entregados + bucket.abiertos + bucket.clics;
                    const height = Math.max(8, Math.round((total / chartMax) * 200));
                    return (
                      <div key={bucket.time} className="flex min-w-8 flex-1 flex-col items-center gap-2">
                        <div
                          className="flex w-full max-w-12 flex-col justify-end overflow-hidden rounded-t bg-slate-100"
                          style={{ height }}
                        >
                          <div className="bg-sky-800" style={{ height: `${(bucket.clics / Math.max(1, total)) * 100}%` }} />
                          <div className="bg-sky-500" style={{ height: `${(bucket.abiertos / Math.max(1, total)) * 100}%` }} />
                          <div className="bg-blue-600" style={{ height: `${(bucket.entregados / Math.max(1, total)) * 100}%` }} />
                        </div>
                        <span className="text-[10px] text-slate-400">{bucket.time}</span>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="mt-3 flex gap-4 text-xs text-slate-500">
                <LegendItem color="bg-blue-600" label={copy.events.legendDelivered} />
                <LegendItem color="bg-sky-500" label={copy.events.legendOpened} />
                <LegendItem color="bg-sky-800" label={copy.events.legendClicks} />
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">{copy.events.topLeadsTitle}</h3>
                <p className="text-xs text-slate-500">{copy.events.topLeadsSubtitle}</p>
              </div>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600">
                Top 10
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-white text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">{copy.events.colLead}</th>
                    <th className="px-4 py-3 text-right">{copy.events.colOpens}</th>
                    <th className="px-4 py-3 text-right">{copy.events.colClicks}</th>
                    <th className="px-4 py-3 text-right">{copy.events.colScore}</th>
                    <th className="px-4 py-3">{copy.events.colLastInteraction}</th>
                    <th className="px-4 py-3">{copy.events.colLastSubject}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topLeads.map((lead) => (
                    <tr key={lead.email} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-medium text-slate-900">{lead.email}</div>
                        <div className="text-xs text-slate-500">
                          {lead.delivered} {copy.stats.delivered.toLowerCase()} · {lead.bounced}{' '}
                          {copy.stats.bounced.toLowerCase()} · {lead.total}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-sky-600">{lead.opens}</td>
                      <td className="px-4 py-3 text-right font-semibold text-sky-800">{lead.clicks}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">{lead.score}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateTime(lead.lastEventAt)}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-600">
                        {lead.lastSubject || '-'}
                      </td>
                    </tr>
                  ))}
                  {topLeads.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                        {copy.events.topLeadsEmpty}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-800">
              {copy.events.recentStreamTitle} ({events.length})
            </h3>
            <div className="space-y-2">
              {events.slice(0, 20).map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs"
                >
                  <AdminTimestamp value={ev.at} includeSeconds initialLocale={locale} className="font-mono text-slate-500" />
                  <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-700">
                    {ev.provider}
                  </span>
                  <span className="font-mono text-slate-800">{ev.emailMasked}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-700">
                    {ev.eventType}
                  </span>
                </div>
              ))}
              {events.length === 0 && (
                <p className="text-sm text-slate-500">{copy.events.recentStreamEmpty}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Suppressions & Marketing Opt-Outs */}
      {activeTab === 'suppressions' && (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-800">{copy.suppressions.title}</h3>
            <p className="mt-1 text-xs text-slate-500">{copy.suppressions.subtitle}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">{copy.suppressions.colAddress}</th>
                  <th className="px-4 py-3">{copy.suppressions.colReason}</th>
                  <th className="px-4 py-3">{copy.suppressions.colImpact}</th>
                  <th className="px-4 py-3">{copy.suppressions.colProvider}</th>
                  <th className="px-4 py-3">{copy.suppressions.colDate}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppressions.map((item) => (
                  <tr key={`${item.email}-${item.reason}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-medium text-slate-800">{item.emailMasked}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          item.severity === 'permanent_suppression'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        <ShieldAlert className="h-3 w-3" />
                        {item.reason === 'hard_bounce'
                          ? copy.suppressions.reasonHardBounce
                          : item.reason === 'complained'
                            ? copy.suppressions.reasonComplained
                            : copy.suppressions.reasonMarketingOptOut}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {item.severity === 'permanent_suppression'
                        ? copy.suppressions.impactPermanent
                        : copy.suppressions.impactMarketingOnly}
                    </td>
                    <td className="px-4 py-3 uppercase text-slate-500">{item.provider ?? '-'}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDateTime(item.detectedAt)}
                    </td>
                  </tr>
                ))}
                {suppressions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                      {copy.suppressions.empty}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PT / ES Templates Previewer (Fictional Data Only) */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-sky-200 bg-sky-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{copy.templates.title}</h3>
              <p className="mt-1 text-xs text-slate-600">{copy.templates.subtitle}</p>
              <p className="mt-1 text-[11px] font-medium text-sky-800">{copy.templates.fictionalNotice}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">{copy.templates.previewLocaleLabel}:</span>
              <button
                type="button"
                onClick={() => setPreviewLocale('es')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  previewLocale === 'es' ? 'bg-[#0284C7] text-white' : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                ES (AR)
              </button>
              <button
                type="button"
                onClick={() => setPreviewLocale('pt')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  previewLocale === 'pt' ? 'bg-[#0284C7] text-white' : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                PT (BR)
              </button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
              {templates.map((tpl) => (
                <button
                  key={tpl.jobType}
                  type="button"
                  onClick={() => setSelectedTemplateType(tpl.jobType)}
                  className={`w-full rounded-md px-3 py-2 text-left text-xs transition ${
                    activeTemplate?.jobType === tpl.jobType
                      ? 'bg-[#0284C7] text-white shadow-sm'
                      : 'bg-white text-slate-700 hover:bg-sky-50'
                  }`}
                >
                  <div className="font-semibold">{tpl.jobType}</div>
                  <div
                    className={`mt-0.5 text-[10px] ${
                      activeTemplate?.jobType === tpl.jobType ? 'text-sky-100' : 'text-slate-500'
                    }`}
                  >
                    v{tpl.version} · {tpl.primaryProvider.toUpperCase()} → {tpl.fallbackProvider.toUpperCase()}
                  </div>
                </button>
              ))}
            </div>

            {activeTemplate && (
              <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                    {copy.templates.versionLabel} {activeTemplate.version}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {activeTemplate.category === 'transactional_essential'
                      ? copy.templates.categoryEssential
                      : copy.templates.categoryMarketing}
                  </span>
                  {activeTemplate.discreetClinical && (
                    <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-900">
                      {copy.templates.discreetBadge}
                    </span>
                  )}
                </div>

                <div className="grid gap-2 rounded-md border border-slate-100 bg-slate-50 p-3 text-xs sm:grid-cols-2">
                  <div>
                    <span className="font-semibold text-slate-600">{copy.templates.subjectLabel}: </span>
                    <span className="text-slate-900">{activeTemplate.previews[previewLocale].subject}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600">{copy.templates.preheaderLabel}: </span>
                    <span className="text-slate-700">{activeTemplate.previews[previewLocale].preheader}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600">{copy.templates.timezoneLabel}: </span>
                    <span className="font-mono text-slate-700">
                      {activeTemplate.previews[previewLocale].timezone}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600">{copy.templates.currencyLabel}: </span>
                    <span className="font-mono text-slate-700">
                      {activeTemplate.previews[previewLocale].currency}
                    </span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-slate-600">{copy.templates.variablesLabel}: </span>
                    <span className="font-mono text-[11px] text-slate-600">
                      {activeTemplate.variables.join(', ')}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewFormat('html')}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
                      previewFormat === 'html' ? 'bg-sky-100 text-sky-900' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {copy.templates.htmlTab}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewFormat('text')}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
                      previewFormat === 'text' ? 'bg-sky-100 text-sky-900' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    {copy.templates.textTab}
                  </button>
                </div>

                {previewFormat === 'html' ? (
                  <iframe
                    title={`Preview ${activeTemplate.jobType} ${previewLocale}`}
                    sandbox=""
                    srcDoc={activeTemplate.previews[previewLocale].html}
                    className="h-[460px] w-full rounded-md border border-slate-200 bg-slate-50"
                  />
                ) : (
                  <pre className="max-h-[460px] overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800">
                    {activeTemplate.previews[previewLocale].text}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delivery Timeline & Audited Resend Modal */}
      {selectedDelivery && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{copy.deliveries.timelineTitle}</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedDelivery.jobType} · v{selectedDelivery.templateVersion} ·{' '}
                  {selectedDelivery.recipientMasked}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDelivery(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label={copy.deliveries.closeDetail}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-md bg-slate-50 p-3 text-xs sm:grid-cols-3">
              <div>
                <div className="text-slate-400">{copy.deliveries.sourceLabel}</div>
                <div className="font-semibold text-slate-800">{selectedDelivery.source}</div>
              </div>
              <div>
                <div className="text-slate-400">{copy.deliveries.colProvider}</div>
                <div className="font-semibold uppercase text-slate-800">{selectedDelivery.provider}</div>
              </div>
              <div>
                <div className="text-slate-400">{copy.deliveries.attemptsLabel}</div>
                <div className="font-semibold text-slate-800">
                  {selectedDelivery.attempts} / {selectedDelivery.maxAttempts}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <div className="text-slate-400">{copy.deliveries.messageIdLabel}</div>
                <div className="break-all font-mono text-[11px] text-slate-700">
                  {selectedDelivery.providerMessageId ?? '-'}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <div className="text-slate-400">{copy.deliveries.errorLabel}</div>
                <div className="text-slate-700">{selectedDelivery.lastError ?? copy.deliveries.noError}</div>
              </div>
            </div>

            <ol className="mt-5 space-y-3 border-l-2 border-sky-200 pl-4">
              {selectedDelivery.timeline.map((step, index) => (
                <li key={`${step.stage}-${step.at}-${index}`} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-[#0EA5E9]" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {copy.deliveries.stages[step.stage]}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(step.at)}
                    </span>
                  </div>
                  {step.detail && <p className="mt-0.5 text-slate-600">{step.detail}</p>}
                </li>
              ))}
            </ol>

            {/* Restricted & Audited Resend */}
            <div className="mt-6 space-y-3 border-t border-slate-100 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {copy.deliveries.resendSectionTitle}
              </h4>
              <p className="text-xs text-slate-600">
                {copy.deliveries.resendBlockedReasons[selectedDelivery.resendEligibility.reason]}
              </p>

              {canResend && selectedDelivery.resendEligibility.allowed && (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {copy.deliveries.resendReasonLabel}
                    <input
                      type="text"
                      value={resendReason}
                      onChange={(e) => setResendReason(e.target.value)}
                      placeholder={copy.deliveries.resendReasonPlaceholder}
                      maxLength={300}
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={resendSubmitting || resendReason.trim().length < 5}
                    onClick={() => void handleAuditedResend(selectedDelivery)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0284C7] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0EA5E9] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {resendSubmitting ? copy.deliveries.resendSubmitting : copy.deliveries.resendButton}
                  </button>
                </div>
              )}

              {resendFeedback && (
                <div
                  role="status"
                  className={`rounded-md px-3 py-2 text-xs ${
                    resendFeedback.kind === 'success'
                      ? 'border border-sky-200 bg-sky-50 text-sky-900'
                      : 'border border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {resendFeedback.text}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function calculateTopLeads(events: NormalizedEmailEventRecord[]): TopLead[] {
  const leads = new Map<string, TopLead>();
  for (const event of events) {
    const email = event.emailMasked;
    const current = leads.get(email) ?? {
      email,
      opens: 0,
      clicks: 0,
      delivered: 0,
      bounced: 0,
      total: 0,
      score: 0,
      lastEventAt: event.at,
      lastSubject: event.subject,
    };

    current.total += 1;
    if (event.eventType === 'opened') current.opens += 1;
    if (event.eventType === 'clicked') current.clicks += 1;
    if (event.eventType === 'delivered') current.delivered += 1;
    if (event.eventType === 'hard_bounce' || event.eventType === 'soft_bounce') {
      current.bounced += 1;
    }

    if (event.at >= current.lastEventAt) {
      current.lastEventAt = event.at;
      current.lastSubject = event.subject;
    }
    current.score = current.opens + current.clicks * 3;
    leads.set(email, current);
  }

  return Array.from(leads.values())
    .filter((lead) => lead.opens > 0 || lead.clicks > 0)
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      return right.lastEventAt.localeCompare(left.lastEventAt);
    })
    .slice(0, 10);
}

function StatBox({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
      <div className={`text-2xl font-black ${color}`}>{value}</div>
      <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </div>
    </div>
  );
}

function StateBadge({ state, label }: { state: DeliveryLifecycleState; label: string }) {
  const tone =
    state === 'delivered'
      ? 'bg-sky-50 text-sky-700'
      : state === 'sent' || state === 'processing'
        ? 'bg-blue-50 text-blue-700'
        : state === 'bounced' || state === 'complained' || state === 'failed'
          ? 'bg-red-50 text-red-700'
          : state === 'suppressed' || state === 'delayed'
            ? 'bg-amber-50 text-amber-800'
            : 'bg-slate-100 text-slate-700';

  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{label}</span>;
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`h-2.5 w-2.5 rounded-sm ${color}`} />
      {label}
    </span>
  );
}
