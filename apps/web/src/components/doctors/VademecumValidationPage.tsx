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
import {
  MotionFeedbackContainer,
  MotionProvider,
  MotionStatePanel,
} from "@/components/ui/motion/MotionPrimitives";
import { ApiError, fetchApi } from "@/lib/api-client";
import type { VademecumValidatorMetricsData } from "@/lib/doctors/lib/vademecum-boost";
import { getI18n } from "@/i18n/index";
import {
  type VademecumUiLocale,
  type VademecumValidationCopy,
  formatSeverityBadge,
  formatValidationDate,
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
      className="rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-5 text-sm text-[var(--au-danger-text)]"
    >
      {message}
    </div>
  );
}

function VademecumValidationContent({ locale }: { locale: VademecumUiLocale }) {
  const copy = getVademecumValidationCopy(locale);
  const catalogCopy = getI18n(locale).dict.doctorPortal.vademecum;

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
      <MotionFeedbackContainer
        role="status"
        ariaLive="polite"
        className="rounded-2xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] p-6 text-[var(--au-text-primary)] shadow-sm"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--au-accent-text)]" />
          <div>
            <h2 className="text-base font-semibold text-[var(--au-text-primary)]">
              {copy.verificationRequiredTitle}
            </h2>
            <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
              {copy.verificationRequiredBody}
            </p>
            <a
              href="/doctors/perfil"
              className="au-press mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-[var(--au-accent)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors motion-reduce:transition-none hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
            >
              {copy.verificationRequiredCta}
            </a>
          </div>
        </div>
      </MotionFeedbackContainer>
    );
  }

  if (serviceUnavailableMessage && !data) {
    return (
      <MotionFeedbackContainer
        role="status"
        ariaLive="polite"
        className="rounded-2xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] p-6 text-[var(--au-text-primary)] shadow-sm"
      >
        <div data-testid="vademecum-validation-unavailable" className="flex items-start gap-3">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--au-accent-text)]" />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-[var(--au-text-primary)]">
              {copy.serviceUnavailableTitle}
            </h2>
            <p className="mt-1 text-sm text-[var(--au-text-secondary)]">{serviceUnavailableMessage}</p>
            <p className="mt-1 text-xs text-[var(--au-text-muted)]">{copy.serviceUnavailableHint}</p>
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchQueue()}
              className="au-press mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--au-accent)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors motion-reduce:transition-none hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {copy.retryLabel}
            </button>
          </div>
        </div>
      </MotionFeedbackContainer>
    );
  }

  const coverage = data?.coverage;
  const queue = data?.queue;
  const queueItems = queue?.items ?? [];
  const coveragePct = (coverage?.total_published_interactions ?? 0) > 0
    ? Math.round(((coverage?.validated_interactions_count ?? 0) / (coverage?.total_published_interactions ?? 1)) * 100)
    : 0;
  const queueStateKey = `${severity}-${targetType}-${onlyUnvalidated ? "unvalidated" : "all"}-${search}-${offset}`;

  return (
    <div className="space-y-6">
      <div
        data-testid="vademecum-provenance-banner"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-slate-700"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            <strong className="text-slate-900">{catalogCopy.sourceLabel}:</strong>{" "}
            Goodman &amp; Gilman 14e · ANMAT / ANVISA
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            <strong className="text-slate-900">{catalogCopy.curatorLabel}:</strong>{" "}
            {catalogCopy.curatorValue}
          </span>
          {coverage?.last_activity_at ? (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                <strong className="text-slate-900">{catalogCopy.lastActivityLabel}:</strong>{" "}
                {formatValidationDate(coverage.last_activity_at, locale)}
              </span>
            </>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/vademecum/metodologia"
            className="font-semibold text-[#0284C7] hover:underline"
          >
            {catalogCopy.methodologyLink}
          </a>
          <a
            href="/doctors/faq?item=vademecum-catalogo"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#0284C7] hover:underline"
          >
            {catalogCopy.helpLink}
          </a>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-bg)] p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--au-text-muted)]">{copy.kpis.validatedTitle}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--au-text-primary)]">
            {coverage ? `${coverage.validated_interactions_count} / ${coverage.total_published_interactions}` : "—"}
          </p>
          <p className="mt-1 text-xs font-medium text-[var(--au-accent-text)]">
            {coverage ? `${coveragePct}${copy.kpis.publishedCoverageSuffix}` : ""}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-bg)] p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--au-text-muted)]">{copy.kpis.activeValidatorsTitle}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--au-text-primary)]">
            {coverage ? coverage.active_validators_count : "—"}
          </p>
          <p className="mt-1 text-xs text-[var(--au-text-muted)]">{copy.kpis.activeValidatorsSubtitle}</p>
        </div>
        <div className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-bg)] p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--au-text-muted)]">{copy.kpis.withDisagreementTitle}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--au-text-primary)]">
            {coverage ? coverage.interactions_with_disagreement_count : "—"}
          </p>
          <p className="mt-1 text-xs text-[var(--au-text-muted)]">{copy.kpis.withDisagreementSubtitle}</p>
        </div>
        <div className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-bg)] p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--au-text-muted)]">{copy.kpis.featuredPerInteractionTitle}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--au-text-primary)]">
            {coverage ? `Top ${coverage.featured_validators_limit}` : "—"}
          </p>
          <p className="mt-1 text-xs text-[var(--au-text-muted)]">{copy.kpis.featuredPerInteractionSubtitle}</p>
        </div>
      </div>

      {metricsData ? (
        <div className="rounded-2xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl">
              <h2 className="text-sm font-semibold text-[var(--au-text-primary)]">{copy.metrics.title}</h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--au-text-secondary)]">
                {copy.metrics.ruleDescription(
                  metricsData.policy.visibility_boost_max_points,
                  (metricsData.policy.dispatch_boost_cap * 100).toFixed(0),
                )}
              </p>
            </div>
            {metricsData.my_metrics ? (
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  metricsData.my_metrics.has_live_dispatch_presence
                    ? "border-[var(--au-info-border)] bg-[var(--au-bg)] text-[var(--au-accent-text)]"
                    : "border-[var(--au-disabled-border)] bg-[var(--au-disabled-surface)] text-[var(--au-text-secondary)]"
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
                <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)] p-3">
                  <p className="text-[11px] font-medium text-[var(--au-text-muted)]">
                    {copy.metrics.myVisibilityBoostTitle}
                  </p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--au-text-primary)]">
                    +{metricsData.my_metrics.visibility_boost.toFixed(2)} / +{metricsData.policy.visibility_boost_max_points}
                  </p>
                  <p className="text-[11px] text-[var(--au-text-muted)]">
                    {copy.metrics.myVisibilityBoostMeta(
                      metricsData.my_metrics.active_validations_count,
                      metricsData.my_metrics.critical_validations_count,
                    )}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)] p-3">
                  <p className="text-[11px] font-medium text-[var(--au-text-muted)]">
                    {copy.metrics.myDispatchBoostTitle}
                  </p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--au-text-primary)]">
                    +{(metricsData.my_metrics.dispatch_boost * 100).toFixed(1)}% / +{(metricsData.policy.dispatch_boost_cap * 100).toFixed(0)}%
                  </p>
                  <p className="text-[11px] text-[var(--au-text-muted)]">
                    {copy.metrics.avgDurationPrefix}{" "}
                    {metricsData.my_metrics.avg_review_duration_ms !== null
                      ? `${(metricsData.my_metrics.avg_review_duration_ms / 1000).toFixed(1)} s`
                      : "—"}
                  </p>
                </div>
              </>
            ) : null}
            <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)] p-3">
              <p className="text-[11px] font-medium text-[var(--au-text-muted)]">
                {copy.metrics.denseConsensusTitle}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--au-text-primary)]">
                {metricsData.telemetry.dense_consensus_interactions_count}
              </p>
              <p className="text-[11px] text-[var(--au-text-muted)]">
                {copy.metrics.globalAvgPrefix}{" "}
                {metricsData.telemetry.avg_review_duration_ms !== null
                  ? `${(metricsData.telemetry.avg_review_duration_ms / 1000).toFixed(1)} s`
                  : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)] p-3">
              <p className="text-[11px] font-medium text-[var(--au-text-muted)]">
                {copy.metrics.controlSignalsTitle}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--au-text-primary)]">
                {copy.metrics.controlSignalsValues(
                  metricsData.telemetry.open_abuse_signals_count,
                  metricsData.telemetry.peer_reverted_count,
                )}
              </p>
              <p className="text-[11px] text-[var(--au-text-muted)]">
                {metricsData.telemetry.peer_disputed_events_count} {copy.metrics.disputesRegisteredSuffix}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--au-accent)]" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={copy.filters.searchPlaceholder}
              className="min-h-[44px] w-full rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] py-2 pl-9 pr-3 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
            />
          </div>
          <select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setOffset(0);
            }}
            aria-label={copy.filters.severityAriaLabel}
            className="min-h-[44px] rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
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
            className="min-h-[44px] rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
          >
            <option value="">{copy.filters.allTypes}</option>
            <option value="drug">{copy.filters.typeDrugToDrug}</option>
            <option value="family">{copy.filters.typeDrugToFamily}</option>
          </select>
        </div>
        <label className="mt-3 inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-medium text-[var(--au-text-secondary)]">
          <input
            type="checkbox"
            checked={onlyUnvalidated}
            onChange={(e) => {
              setOnlyUnvalidated(e.target.checked);
              setOffset(0);
            }}
            className="h-4 w-4 rounded border-[var(--au-border-strong)] text-[var(--au-accent)] focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
          />
          {copy.filters.onlyUnvalidatedLabel}
        </label>
      </div>

      {serviceUnavailableMessage ? (
        <MotionFeedbackContainer
          role="status"
          ariaLive="polite"
          className="rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-4 py-3 text-sm text-[var(--au-text-primary)]"
        >
          <div
            data-testid="vademecum-validation-unavailable"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0 text-[var(--au-accent-text)]" />
              <span>{serviceUnavailableMessage}</span>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchQueue()}
              className="au-press inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--au-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors motion-reduce:transition-none hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {copy.retryLabel}
            </button>
          </div>
        </MotionFeedbackContainer>
      ) : null}

      {error ? (
        <MotionFeedbackContainer
          role="alert"
          ariaLive="assertive"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] px-4 py-3 text-sm text-[var(--au-danger-text)]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchQueue()}
            className="au-press inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--au-danger-text)] transition-colors motion-reduce:transition-none hover:bg-[var(--au-danger-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {copy.retryLabel}
          </button>
        </MotionFeedbackContainer>
      ) : null}

      <div className="space-y-3">
        {loading && !data ? (
          <MotionFeedbackContainer
            role="status"
            ariaLive="polite"
            ariaBusy
            className="flex items-center justify-center rounded-2xl border border-[var(--au-border)] bg-[var(--au-bg)] py-16 text-sm text-[var(--au-text-muted)]"
          >
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--au-accent)] motion-reduce:animate-none" />
            {copy.queue.loading}
          </MotionFeedbackContainer>
        ) : null}

        {queue?.items.length === 0 ? (
          <MotionFeedbackContainer
            role="status"
            ariaLive="polite"
            className="rounded-2xl border border-dashed border-[var(--au-border-strong)] bg-[var(--au-surface)] p-8 text-center text-sm text-[var(--au-text-muted)]"
          >
            <BookOpen className="mx-auto mb-2 h-6 w-6 text-[var(--au-accent)]" />
            {copy.queue.empty}
          </MotionFeedbackContainer>
        ) : null}

        {queueItems.length > 0 ? (
          <MotionStatePanel stateKey={queueStateKey} role="region" className="space-y-3">
            {queueItems.map((item) => {
              const badge = formatSeverityBadge(item.severity_tier, locale);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedInteractionId(item.id)}
                  className="au-interactive w-full rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-4 text-left shadow-sm hover:border-[var(--au-accent)] hover:bg-[var(--au-surface)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>
                          {badge.label}
                        </span>
                        <span className="text-xs font-medium text-[var(--au-text-muted)]">{item.id}</span>
                        {item.my_validation ? (
                          <span className="inline-flex items-center rounded-full border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-2 py-0.5 text-xs font-medium text-[var(--au-accent-text)]">
                            <CheckCircle2 className="mr-1 h-3 w-3 text-[var(--au-accent)]" />
                            {copy.queue.validatedByMeBadge}
                          </span>
                        ) : null}
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-[var(--au-text-primary)]">
                        {item.drug_a_name_es} + {targetDisplay(item, copy)}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-sm text-[var(--au-text-secondary)]">
                        {item.clinical_consequence}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-xs text-[var(--au-text-muted)]">
                      <p className="font-semibold tabular-nums text-[var(--au-text-primary)]">
                        {copy.queue.validationsCountLabel(item.total_validations)}
                      </p>
                      <p className="mt-0.5">
                        {copy.queue.featuredSlotsFreeLabel(item.featured_slots_remaining)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--au-border)] pt-2.5 text-[11px] text-[var(--au-text-muted)]">
                    <span>
                      {copy.queue.sourceFooter(item.source_chapter_id, item.source_pages)}
                    </span>
                    <span className="tabular-nums">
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
          </MotionStatePanel>
        ) : null}
      </div>

      {(queue?.total ?? 0) > PAGE_SIZE ? (
        <div className="flex items-center justify-between rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-4 py-3 text-sm text-[var(--au-text-secondary)] shadow-sm">
          <span className="tabular-nums">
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
              className="au-press min-h-[36px] rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3.5 py-1 text-xs font-medium text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none hover:border-[var(--au-accent)] hover:bg-[var(--au-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] disabled:bg-[var(--au-disabled-surface)] disabled:text-[var(--au-disabled-text)] disabled:opacity-60"
            >
              {copy.queue.previousPage}
            </button>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= (queue?.total ?? 0) || loading}
              onClick={() => setOffset(offset + PAGE_SIZE)}
              className="au-press min-h-[36px] rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3.5 py-1 text-xs font-medium text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none hover:border-[var(--au-accent)] hover:bg-[var(--au-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] disabled:bg-[var(--au-disabled-surface)] disabled:text-[var(--au-disabled-text)] disabled:opacity-60"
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
      locale={resolvedLocale}
    >
      <ErrorBoundary fallback={<SectionFallback message={copy.fallbackError} />}>
        <MotionProvider>
          <VademecumValidationContent locale={resolvedLocale} />
        </MotionProvider>
      </ErrorBoundary>
    </DoctorsPortalFrame>
  );
}
