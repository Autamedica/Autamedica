"use client";

import { useCallback, useEffect, useState } from "react";
import { logger } from "@autamedica/shared";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { VademecumInteractionDrawer } from "@/components/doctors/VademecumInteractionDrawer";
import { ApiError, fetchApi } from "@/lib/api-client";
import type { VademecumValidatorMetricsData } from "@/lib/doctors/lib/vademecum-boost";
import {
  type VademecumUiLocale,
  type VademecumValidationCopy,
  formatSeverityBadge,
  getVademecumValidationCopy,
  resolveVademecumLocale,
  resolveVademecumValidationUiError,
} from "@/lib/doctors/lib/vademecum-validation-ui";
import type {
  VademecumCoverageSummary,
  VademecumQueueItem,
  VademecumQueueResponse,
} from "@/lib/doctors/services/vademecum-validation.service";

interface QueueApiData {
  queue: VademecumQueueResponse;
  coverage: VademecumCoverageSummary;
}

interface MetricsApiData {
  available: boolean;
  metrics: VademecumValidatorMetricsData | null;
}

export interface VademecumValidationPageProps {
  locale?: string;
}

const PAGE_SIZE = 25;

function targetDisplay(item: VademecumQueueItem, copy: VademecumValidationCopy): string {
  if (item.target_type === "family") {
    return `${item.target_family_name_es ?? item.target_family_id ?? copy.queue.defaultFamilyName} ${copy.queue.familyTag}`;
  }
  return item.target_drug_name_es ?? item.target_drug_id ?? copy.queue.defaultDrugName;
}

function SectionFallback({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
    >
      {message}
    </div>
  );
}

function VademecumValidationContent({ locale }: { locale: VademecumUiLocale }) {
  const copy = getVademecumValidationCopy(locale);

  const [data, setData] = useState<QueueApiData | null>(null);
  const [metricsData, setMetricsData] = useState<VademecumValidatorMetricsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serviceUnavailableMessage, setServiceUnavailableMessage] = useState<string | null>(null);
  const [verificationBlocked, setVerificationBlocked] = useState(false);

  const [severity, setSeverity] = useState("");
  const [targetType, setTargetType] = useState("");
  const [onlyUnvalidated, setOnlyUnvalidated] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedInteractionId, setSelectedInteractionId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    setServiceUnavailableMessage(null);
    setVerificationBlocked(false);

    const params = new URLSearchParams();
    if (severity) params.set("severity", severity);
    if (targetType) params.set("targetType", targetType);
    if (onlyUnvalidated) params.set("onlyUnvalidated", "true");
    if (search) params.set("search", search);
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String(offset));

    try {
      const response = await fetchApi<QueueApiData>(`/api/doctors/vademecum/queue?${params.toString()}`);
      setData(response);
    } catch (err) {
      const resolved = resolveVademecumValidationUiError(err, locale);
      if (resolved.shouldReport && !(err instanceof ApiError)) {
        logger.error("[VademecumValidationPage] unexpected queue failure", {
          kind: resolved.kind,
          technicalCode: resolved.technicalCode,
        });
      }
      if (resolved.kind === "verification_required") {
        setVerificationBlocked(true);
      } else if (resolved.kind === "service_unavailable") {
        setServiceUnavailableMessage(resolved.message);
      } else {
        setError(resolved.message);
      }
    } finally {
      setLoading(false);
    }
  }, [locale, offset, onlyUnvalidated, search, severity, targetType]);

  const fetchMetrics = useCallback(async () => {
    try {
      const response = await fetchApi<MetricsApiData>("/api/doctors/vademecum/metrics");
      if (response.available && response.metrics) {
        setMetricsData(response.metrics);
      }
    } catch {
      // Non-blocking observability panel; validation queue remains usable.
    }
  }, []);

  useEffect(() => {
    void fetchQueue();
    void fetchMetrics();
  }, [fetchMetrics, fetchQueue]);

  if (verificationBlocked) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <h2 className="text-base font-semibold">{copy.verificationRequiredTitle}</h2>
            <p className="mt-1 text-sm text-amber-800">{copy.verificationRequiredBody}</p>
            <a
              href="/doctors/perfil"
              className="mt-4 inline-flex items-center rounded-full bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0284C7]"
            >
              {copy.verificationRequiredCta}
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (serviceUnavailableMessage && !data) {
    return (
      <div
        role="status"
        data-testid="vademecum-validation-unavailable"
        className="rounded-2xl border border-sky-200 bg-sky-50 p-6 text-slate-900 shadow-sm"
      >
        <div className="flex items-start gap-3">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#0284C7]" />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900">
              {copy.serviceUnavailableTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-700">{serviceUnavailableMessage}</p>
            <p className="mt-1 text-xs text-slate-500">{copy.serviceUnavailableHint}</p>
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchQueue()}
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0284C7] disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {copy.retryLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const coverage = data?.coverage;
  const queue = data?.queue;
  const coveragePct = (coverage?.total_published_interactions ?? 0) > 0
    ? Math.round(((coverage?.validated_interactions_count ?? 0) / (coverage?.total_published_interactions ?? 1)) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{copy.kpis.validatedTitle}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {coverage ? `${coverage.validated_interactions_count} / ${coverage.total_published_interactions}` : "—"}
          </p>
          <p className="mt-1 text-xs text-[#0284C7]">
            {coverage ? `${coveragePct}${copy.kpis.publishedCoverageSuffix}` : ""}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{copy.kpis.activeValidatorsTitle}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {coverage ? coverage.active_validators_count : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">{copy.kpis.activeValidatorsSubtitle}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{copy.kpis.withDisagreementTitle}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {coverage ? coverage.interactions_with_disagreement_count : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">{copy.kpis.withDisagreementSubtitle}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{copy.kpis.featuredPerInteractionTitle}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {coverage ? `Top ${coverage.featured_validators_limit}` : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">{copy.kpis.featuredPerInteractionSubtitle}</p>
        </div>
      </div>

      {metricsData ? (
        <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl">
              <h2 className="text-sm font-semibold text-slate-900">{copy.metrics.title}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                {copy.metrics.ruleDescription(
                  metricsData.policy.visibility_boost_max_points,
                  (metricsData.policy.dispatch_boost_cap * 100).toFixed(0),
                )}
              </p>
            </div>
            {metricsData.my_metrics ? (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  metricsData.my_metrics.has_live_dispatch_presence
                    ? "bg-sky-100 text-[#0284C7]"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {metricsData.my_metrics.has_live_dispatch_presence
                  ? copy.metrics.livePresenceActive
                  : copy.metrics.livePresenceInactive}
              </span>
            ) : null}
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {metricsData.my_metrics ? (
              <>
                <div className="rounded-xl border border-white bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">
                    {copy.metrics.myVisibilityBoostTitle}
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-slate-900">
                    +{metricsData.my_metrics.visibility_boost.toFixed(2)} / +{metricsData.policy.visibility_boost_max_points}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {copy.metrics.myVisibilityBoostMeta(
                      metricsData.my_metrics.active_validations_count,
                      metricsData.my_metrics.critical_validations_count,
                    )}
                  </p>
                </div>
                <div className="rounded-xl border border-white bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">
                    {copy.metrics.myDispatchBoostTitle}
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-slate-900">
                    +{(metricsData.my_metrics.dispatch_boost * 100).toFixed(1)}% / +{(metricsData.policy.dispatch_boost_cap * 100).toFixed(0)}%
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {copy.metrics.avgDurationPrefix}{" "}
                    {metricsData.my_metrics.avg_review_duration_ms !== null
                      ? `${(metricsData.my_metrics.avg_review_duration_ms / 1000).toFixed(1)} s`
                      : "—"}
                  </p>
                </div>
              </>
            ) : null}
            <div className="rounded-xl border border-white bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">
                {copy.metrics.denseConsensusTitle}
              </p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">
                {metricsData.telemetry.dense_consensus_interactions_count}
              </p>
              <p className="text-[11px] text-slate-500">
                {copy.metrics.globalAvgPrefix}{" "}
                {metricsData.telemetry.avg_review_duration_ms !== null
                  ? `${(metricsData.telemetry.avg_review_duration_ms / 1000).toFixed(1)} s`
                  : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-white bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">
                {copy.metrics.controlSignalsTitle}
              </p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">
                {copy.metrics.controlSignalsValues(
                  metricsData.telemetry.open_abuse_signals_count,
                  metricsData.telemetry.peer_reverted_count,
                )}
              </p>
              <p className="text-[11px] text-slate-500">
                {metricsData.telemetry.peer_disputed_events_count} {copy.metrics.disputesRegisteredSuffix}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={copy.filters.searchPlaceholder}
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-200"
            />
          </div>
          <select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setOffset(0);
            }}
            aria-label={copy.filters.severityAriaLabel}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
          >
            <option value="">{copy.filters.allSeverities}</option>
            <option value="contraindicated">{copy.filters.severityContraindicated}</option>
            <option value="major_action_required">{copy.filters.severityMajor}</option>
            <option value="moderate_monitor">{copy.filters.severityModerate}</option>
            <option value="minor">{copy.filters.severityMinor}</option>
          </select>
          <select
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value);
              setOffset(0);
            }}
            aria-label={copy.filters.targetTypeAriaLabel}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
          >
            <option value="">{copy.filters.allTypes}</option>
            <option value="drug">{copy.filters.typeDrugToDrug}</option>
            <option value="family">{copy.filters.typeDrugToFamily}</option>
          </select>
        </div>
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={onlyUnvalidated}
            onChange={(e) => {
              setOnlyUnvalidated(e.target.checked);
              setOffset(0);
            }}
            className="h-4 w-4 rounded border-slate-300 text-[#0EA5E9] focus:ring-[#0EA5E9]"
          />
          {copy.filters.onlyUnvalidatedLabel}
        </label>
      </div>

      {serviceUnavailableMessage ? (
        <div
          role="status"
          data-testid="vademecum-validation-unavailable"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-800"
        >
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-[#0284C7]" />
            <span>{serviceUnavailableMessage}</span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchQueue()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0EA5E9] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-60"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {copy.retryLabel}
          </button>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchQueue()}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {copy.retryLabel}
          </button>
        </div>
      ) : null}

      <div className="space-y-3">
        {loading && !data ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0EA5E9]" />
            {copy.queue.loading}
          </div>
        ) : null}

        {queue?.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            <BookOpen className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            {copy.queue.empty}
          </div>
        ) : null}

        {queue?.items.map((item) => {
          const badge = formatSeverityBadge(item.severity_tier, locale);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedInteractionId(item.id)}
              className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-[#0EA5E9]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>
                      {badge.label}
                    </span>
                    <span className="text-xs font-medium text-slate-500">{item.id}</span>
                    {item.my_validation ? (
                      <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-[#0284C7]">
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                        {copy.queue.validatedByMeBadge}
                      </span>
                    ) : null}
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-slate-900">
                    {item.drug_a_name_es} + {targetDisplay(item, copy)}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">{item.clinical_consequence}</p>
                </div>
                <div className="shrink-0 text-right text-xs text-slate-500">
                  <p className="font-semibold text-slate-800">
                    {copy.queue.validationsCountLabel(item.total_validations)}
                  </p>
                  <p className="mt-0.5">
                    {copy.queue.featuredSlotsFreeLabel(item.featured_slots_remaining)}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  {copy.queue.sourceFooter(item.source_chapter_id, item.source_pages)}
                </span>
                <span>
                  {copy.queue.breakdownLabel(
                    item.correct_count,
                    item.correct_with_nuance_count,
                    item.incorrect_count,
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {(queue?.total ?? 0) > PAGE_SIZE ? (
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
          <span>
            {copy.queue.showingRange(
              offset + 1,
              Math.min(offset + PAGE_SIZE, queue?.total ?? 0),
              queue?.total ?? 0,
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              {copy.queue.previousPage}
            </button>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= (queue?.total ?? 0) || loading}
              onClick={() => setOffset(offset + PAGE_SIZE)}
              className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              {copy.queue.nextPage}
            </button>
          </div>
        </div>
      ) : null}

      <VademecumInteractionDrawer
        interactionId={selectedInteractionId}
        locale={locale}
        onClose={() => setSelectedInteractionId(null)}
        onUpdated={() => {
          void fetchQueue();
          void fetchMetrics();
        }}
      />
    </div>
  );
}

export function VademecumValidationPage({ locale }: VademecumValidationPageProps = {}) {
  const [resolvedLocale, setResolvedLocale] = useState<VademecumUiLocale>(() =>
    resolveVademecumLocale(locale),
  );

  useEffect(() => {
    setResolvedLocale(resolveVademecumLocale(locale));
  }, [locale]);

  const copy = getVademecumValidationCopy(resolvedLocale);

  return (
    <DoctorsPortalFrame
      title={copy.portalTitle}
      description={copy.portalDescription}
      activeSection="vademecum"
    >
      <ErrorBoundary fallback={<SectionFallback message={copy.fallbackError} />}>
        <VademecumValidationContent locale={resolvedLocale} />
      </ErrorBoundary>
    </DoctorsPortalFrame>
  );
}
