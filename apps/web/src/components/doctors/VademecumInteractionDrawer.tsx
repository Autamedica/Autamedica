"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { logger } from "@autamedica/shared";
import { motionDistance } from "@autamedica/ui";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flag,
  History,
  Loader2,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  MotionFeedbackContainer,
  MotionStatePanel,
  getMotionTransition,
  useEffectiveReducedMotion,
} from "@/components/ui/motion/MotionPrimitives";
import { ApiError, fetchApi } from "@/lib/api-client";
import {
  type VademecumUiLocale,
  type VademecumValidationCopy,
  formatHistoryActionLabel,
  formatSeverityBadge,
  formatValidationDate,
  formatValidationStatusLabel,
  formatVerdictLabel,
  getVademecumValidationCopy,
  resolveVademecumLocale,
  resolveVademecumValidationUiError,
} from "@/lib/doctors/lib/vademecum-validation-ui";
import type {
  PeerEventResult,
  PeerEventType,
  UpsertValidationResult,
  VademecumConsensusDetail,
  ValidationVerdict,
} from "@/lib/doctors/services/vademecum-validation.service";

interface VademecumInteractionDrawerProps {
  interactionId: string | null;
  locale?: VademecumUiLocale;
  onClose: () => void;
  onUpdated: () => void;
}

function formatTargetLabel(
  detail: VademecumConsensusDetail,
  copy: VademecumValidationCopy,
): string {
  const { interaction } = detail;
  if (interaction.target_type === "family") {
    return `${interaction.target_family_name_es ?? interaction.target_family_id ?? copy.queue.defaultFamilyName} ${copy.queue.familyTag}`;
  }
  return interaction.target_drug_name_es ?? interaction.target_drug_id ?? copy.queue.defaultDrugName;
}

export function VademecumInteractionDrawer({
  interactionId,
  locale,
  onClose,
  onUpdated,
}: VademecumInteractionDrawerProps) {
  const resolvedLocale = resolveVademecumLocale(locale);
  const copy = getVademecumValidationCopy(resolvedLocale);
  const reducedMotion = useEffectiveReducedMotion();

  const [detail, setDetail] = useState<VademecumConsensusDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openedAt, setOpenedAt] = useState<number>(Date.now());

  const [verdict, setVerdict] = useState<ValidationVerdict>("correct");
  const [nuanceComment, setNuanceComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [moderatingValidationId, setModeratingValidationId] = useState<string | null>(null);
  const [eventType, setEventType] = useState<PeerEventType>("peer_dispute");
  const [eventReason, setEventReason] = useState("");
  const [eventSubmitting, setEventSubmitting] = useState(false);

  const reportUnexpectedUiError = useCallback((err: unknown, action: string) => {
    const resolved = resolveVademecumValidationUiError(err, resolvedLocale);
    if (resolved.shouldReport && !(err instanceof ApiError)) {
      logger.error(`[VademecumInteractionDrawer] unexpected ${action} failure`, {
        kind: resolved.kind,
        technicalCode: resolved.technicalCode,
      });
    }
    setError(resolved.message);
  }, [resolvedLocale]);

  const loadDetail = useCallback(async (targetId: string) => {
    setLoading(true);
    setError(null);
    setSaveNotice(null);
    try {
      const data = await fetchApi<VademecumConsensusDetail>(
        `/api/doctors/vademecum/interactions/${encodeURIComponent(targetId)}`,
      );
      setDetail(data);
      setOpenedAt(Date.now());
      if (data.my_validation) {
        setVerdict(data.my_validation.verdict);
        setNuanceComment(data.my_validation.nuance_comment ?? "");
      } else {
        setVerdict("correct");
        setNuanceComment("");
      }
    } catch (err) {
      reportUnexpectedUiError(err, "loadDetail");
    } finally {
      setLoading(false);
    }
  }, [reportUnexpectedUiError]);

  useEffect(() => {
    if (!interactionId) {
      setDetail(null);
      setError(null);
      setModeratingValidationId(null);
      setEventReason("");
      return;
    }
    void loadDetail(interactionId);
  }, [interactionId, loadDetail]);

  if (!interactionId) return null;

  const myStatus = detail?.my_validation?.status;
  const myAbuseFlagActive = detail?.my_validation?.abuse_flag_active === true;
  const isLocked = Boolean(myStatus && myStatus !== "active") || myAbuseFlagActive;

  const handleSubmitValidation = async (event: FormEvent) => {
    event.preventDefault();
    if (!interactionId || submitting || isLocked) return;

    const reviewDurationMs = Math.min(3_600_000, Math.max(0, Date.now() - openedAt));
    setSubmitting(true);
    setError(null);
    setSaveNotice(null);

    try {
      const result = await fetchApi<UpsertValidationResult>(
        `/api/doctors/vademecum/interactions/${encodeURIComponent(interactionId)}`,
        {
          method: "POST",
          body: {
            verdict,
            nuanceComment: nuanceComment.trim() || null,
            reviewDurationMs,
          },
        },
      );
      setSaveNotice(
        result.abuse_flagged
          ? copy.drawer.abuseFlagSavedNotice
          : copy.drawer.validationSavedNotice,
      );
      await loadDetail(interactionId);
      onUpdated();
    } catch (err) {
      reportUnexpectedUiError(err, "submitValidation");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitPeerEvent = async (event: FormEvent) => {
    event.preventDefault();
    if (!moderatingValidationId || eventSubmitting) return;
    setEventSubmitting(true);
    setError(null);
    setSaveNotice(null);

    try {
      const result = await fetchApi<PeerEventResult>(
        `/api/doctors/vademecum/validations/${encodeURIComponent(moderatingValidationId)}/events`,
        {
          method: "POST",
          body: { eventType, reason: eventReason.trim() },
        },
      );
      setSaveNotice(
        result.state_changed
          ? copy.drawer.eventStateChangedNotice(
              formatValidationStatusLabel(result.status, resolvedLocale),
            )
          : copy.drawer.eventQuorumNotice(
              result.quorum_count,
              result.quorum_required || 1,
            ),
      );
      setModeratingValidationId(null);
      setEventReason("");
      await loadDetail(interactionId);
      onUpdated();
    } catch (err) {
      reportUnexpectedUiError(err, "submitPeerEvent");
    } finally {
      setEventSubmitting(false);
    }
  };

  const severityBadge = detail
    ? formatSeverityBadge(detail.interaction.severity_tier, resolvedLocale)
    : null;

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={getMotionTransition("feedback", reducedMotion)}
      data-motion-reduced={reducedMotion ? "true" : "false"}
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={copy.drawer.dialogAriaLabel}
    >
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, x: motionDistance.sheet }}
        animate={{ opacity: 1, x: 0 }}
        transition={getMotionTransition("stateSwap", reducedMotion)}
        className="flex h-full w-full max-w-2xl flex-col bg-[var(--au-bg)] text-[var(--au-text-primary)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--au-border)] px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--au-text-muted)]">
              {interactionId}
            </p>
            {detail ? (
              <h2 className="mt-1 text-lg font-semibold text-[var(--au-text-primary)]">
                {detail.interaction.drug_a_name_es} + {formatTargetLabel(detail, copy)}
              </h2>
            ) : (
              <h2 className="mt-1 text-lg font-semibold text-[var(--au-text-primary)]">
                {copy.drawer.defaultTitle}
              </h2>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.drawer.closeAriaLabel}
            className="au-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl p-2 text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--au-surface-hover)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {loading && !detail ? (
            <MotionFeedbackContainer
              role="status"
              ariaLive="polite"
              ariaBusy
              className="flex items-center justify-center py-16 text-sm text-[var(--au-text-muted)]"
            >
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--au-accent)] motion-reduce:animate-none" />
              {copy.drawer.loadingDetail}
            </MotionFeedbackContainer>
          ) : null}

          {error ? (
            <MotionFeedbackContainer
              role="alert"
              ariaLive="assertive"
              className="rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] px-4 py-3 text-sm text-[var(--au-danger-text)]"
            >
              {error}
            </MotionFeedbackContainer>
          ) : null}

          {saveNotice ? (
            <MotionFeedbackContainer
              role="status"
              ariaLive="polite"
              className="rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-4 py-3 text-sm font-medium text-[var(--au-accent-text)]"
            >
              {saveNotice}
            </MotionFeedbackContainer>
          ) : null}

          {detail ? (
            <MotionStatePanel stateKey={detail.interaction.id} className="space-y-6">
              <section className="space-y-3 rounded-2xl border border-[var(--au-border)] bg-[var(--au-surface)] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {severityBadge ? (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${severityBadge.className}`}
                    >
                      {severityBadge.label}
                    </span>
                  ) : null}
                  <span className="rounded-full border border-[var(--au-border)] bg-[var(--au-bg)] px-2.5 py-0.5 text-xs text-[var(--au-text-secondary)]">
                    {detail.interaction.target_type === "family"
                      ? copy.drawer.typeDrugToFamily
                      : copy.drawer.typeDrugToDrug}
                  </span>
                  <span className="rounded-full border border-[var(--au-border)] bg-[var(--au-bg)] px-2.5 py-0.5 text-xs text-[var(--au-text-secondary)]">
                    {detail.interaction.source_chapter_id} · {detail.interaction.source_pages}
                  </span>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase text-[var(--au-text-muted)]">
                    {copy.drawer.clinicalConsequenceLabel}
                  </p>
                  <p className="mt-0.5 text-sm text-[var(--au-text-primary)]">{detail.interaction.clinical_consequence}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-[var(--au-text-muted)]">
                    {copy.drawer.immediateActionLabel}
                  </p>
                  <p className="mt-0.5 text-sm text-[var(--au-text-primary)]">{detail.interaction.action_now}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase text-[var(--au-text-muted)]">
                      {copy.drawer.monitoringLabel}
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--au-text-secondary)]">{detail.interaction.monitoring_required}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase text-[var(--au-text-muted)]">
                      {copy.drawer.mechanismLabel}
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--au-text-secondary)]">{detail.interaction.mechanism}</p>
                  </div>
                </div>
                <p className="text-xs text-[var(--au-text-muted)]">
                  {copy.drawer.sourcePrefix} {detail.interaction.bibliographic_ref}
                </p>
              </section>

              <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)] p-3">
                  <p className="text-xs text-[var(--au-text-muted)]">{copy.drawer.consensusActiveLabel}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-[var(--au-text-primary)]">
                    {detail.consensus.total_validations}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] p-3">
                  <p className="text-xs font-medium text-[var(--au-accent-text)]">{copy.drawer.consensusCorrectLabel}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-[var(--au-text-primary)]">
                    {detail.consensus.correct_count}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] p-3">
                  <p className="text-xs text-[var(--au-text-secondary)]">{copy.drawer.consensusNuanceLabel}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-[var(--au-text-primary)]">
                    {detail.consensus.correct_with_nuance_count}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-3">
                  <p className="text-xs font-medium text-[var(--au-danger-text)]">{copy.drawer.consensusIncorrectLabel}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-[var(--au-text-primary)]">
                    {detail.consensus.incorrect_count}
                  </p>
                </div>
              </section>

              <form onSubmit={handleSubmitValidation} className="space-y-4 rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--au-text-primary)]">
                    {detail.my_validation
                      ? copy.drawer.updateValidationTitle
                      : copy.drawer.registerValidationTitle}
                  </h3>
                  <span className="text-xs text-[var(--au-text-muted)]">
                    {copy.drawer.featuredSummary(
                      detail.consensus.featured_validators_limit,
                      detail.consensus.featured_slots_remaining,
                    )}
                  </span>
                </div>

                {isLocked ? (
                  <div className="flex items-start gap-2 rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-3 py-2.5 text-xs text-[var(--au-text-primary)]">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--au-accent-text)]" />
                    <span>
                      {copy.drawer.lockedNoticePrefix}{" "}
                      <strong>{formatValidationStatusLabel(myStatus, resolvedLocale)}</strong>.{" "}
                      {copy.drawer.lockedNoticeSuffix}
                    </span>
                  </div>
                ) : null}

                <div className="grid gap-2 sm:grid-cols-3">
                  {copy.drawer.verdictOptions.map((option) => {
                    const selected = verdict === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        disabled={isLocked}
                        aria-pressed={selected}
                        onClick={() => setVerdict(option.value)}
                        className={`au-press min-h-[44px] rounded-xl border p-3 text-left transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                          selected
                            ? "border-[var(--au-accent)] bg-[var(--au-info-surface)] text-[var(--au-text-primary)] shadow-sm"
                            : "border-[var(--au-border-strong)] bg-[var(--au-bg)] text-[var(--au-text-secondary)] hover:border-[var(--au-accent)] hover:bg-[var(--au-surface)]"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        <p className="text-xs font-semibold text-[var(--au-text-primary)]">{option.label}</p>
                        <p className="mt-1 text-[11px] leading-snug text-[var(--au-text-muted)]">{option.description}</p>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label htmlFor="vademecum-nuance" className="block text-xs font-medium text-[var(--au-text-secondary)]">
                    {copy.drawer.nuanceLabel}
                  </label>
                  <textarea
                    id="vademecum-nuance"
                    rows={3}
                    maxLength={2000}
                    disabled={isLocked}
                    value={nuanceComment}
                    onChange={(e) => setNuanceComment(e.target.value)}
                    placeholder={copy.drawer.nuancePlaceholder}
                    className="mt-1 w-full rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20 disabled:bg-[var(--au-disabled-surface)] disabled:text-[var(--au-disabled-text)]"
                  />
                </div>

                <div
                  data-testid="vademecum-public-attribution-notice"
                  className="rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-3.5 py-2.5 text-sm leading-snug text-[var(--au-text-primary)]"
                >
                  <p>
                    {copy.drawer.publicAttributionNotice}{" "}
                    <a
                      href="/doctors/perfil"
                      className="font-semibold text-[var(--au-accent-text)] underline underline-offset-2 hover:text-[#0284C7]"
                    >
                      {copy.drawer.publicAttributionProfileLink}
                    </a>
                    .
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-[var(--au-text-muted)]">{copy.drawer.immediateRuleNote}</p>
                  <button
                    type="submit"
                    disabled={submitting || isLocked}
                    className="au-press inline-flex min-h-[44px] items-center rounded-xl bg-[var(--au-accent)] px-5 py-2 text-sm font-semibold text-white shadow-sm transition-colors motion-reduce:transition-none hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                    )}
                    {copy.drawer.saveButton}
                  </button>
                </div>
              </form>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-[var(--au-text-primary)]">
                  {copy.drawer.peerValidationsTitle(detail.all_peer_validations.length)}
                </h3>
                {detail.all_peer_validations.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--au-border-strong)] bg-[var(--au-surface)] p-4 text-xs text-[var(--au-text-muted)]">
                    {copy.drawer.noPeerValidations}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detail.all_peer_validations.map((peer) => (
                      <div key={peer.id} className="rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-medium text-[var(--au-text-primary)]">
                            {peer.doctor_name || copy.drawer.verifiedDoctorFallback}
                            {peer.specialty ? (
                              <span className="ml-2 text-xs font-normal text-[var(--au-text-muted)]">{peer.specialty}</span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full border border-[var(--au-border)] bg-[var(--au-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--au-text-secondary)]">
                              {formatVerdictLabel(peer.verdict, resolvedLocale)}
                            </span>
                            {peer.status !== "active" || peer.abuse_flag_active ? (
                              <span className="inline-flex items-center rounded-full border border-[var(--au-border-strong)] bg-[var(--au-disabled-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--au-text-secondary)]">
                                <AlertTriangle className="mr-1 h-3 w-3" />
                                {peer.abuse_flag_active
                                  ? copy.drawer.abuseSignalBadge
                                  : formatValidationStatusLabel(peer.status, resolvedLocale)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        {peer.nuance_comment ? (
                          <p className="mt-2 text-sm text-[var(--au-text-secondary)]">{peer.nuance_comment}</p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--au-text-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {copy.drawer.revisionPrefix} {peer.revision_number} ·{" "}
                            {formatValidationDate(peer.updated_at, resolvedLocale)}
                            {!peer.public_profile_enabled ? ` ${copy.drawer.consensusOnlyBadge}` : ""}
                          </span>
                          {!peer.is_mine ? (
                            <button
                              type="button"
                              onClick={() => {
                                setModeratingValidationId(peer.id);
                                setEventType(peer.status === "reverted_by_peer" ? "peer_restore" : "peer_revert");
                                setEventReason("");
                              }}
                              className="au-link inline-flex items-center rounded font-medium text-[var(--au-accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                            >
                              <Flag className="mr-1 h-3 w-3" />
                              {copy.drawer.disputeModerateButton}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {moderatingValidationId ? (
                  <MotionStatePanel
                    stateKey={moderatingValidationId}
                    className="rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] p-4"
                  >
                    <form onSubmit={handleSubmitPeerEvent} className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--au-accent-text)]">
                          {copy.drawer.moderationFormTitle}
                        </h4>
                        <button
                          type="button"
                          onClick={() => setModeratingValidationId(null)}
                          className="rounded text-xs text-[var(--au-text-muted)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                        >
                          {copy.drawer.cancelButton}
                        </button>
                      </div>
                      <select
                        value={eventType}
                        onChange={(e) => setEventType(e.target.value as PeerEventType)}
                        className="min-h-[44px] w-full rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
                      >
                        {copy.drawer.peerEventOptions
                          .filter((option) => !option.adminOnly || detail.is_admin)
                          .map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                      </select>
                      <textarea
                        rows={2}
                        minLength={10}
                        maxLength={2000}
                        required
                        value={eventReason}
                        onChange={(e) => setEventReason(e.target.value)}
                        placeholder={copy.drawer.moderationReasonPlaceholder}
                        className="w-full rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
                      />
                      <button
                        type="submit"
                        disabled={eventSubmitting || eventReason.trim().length < 10}
                        className="au-press inline-flex min-h-[36px] items-center rounded-xl bg-[var(--au-accent)] px-4 py-1.5 text-xs font-semibold text-white transition-colors motion-reduce:transition-none hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60"
                      >
                        {eventSubmitting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : null}
                        {copy.drawer.submitEventButton}
                      </button>
                    </form>
                  </MotionStatePanel>
                ) : null}
              </section>

              <section className="space-y-2">
                <h3 className="inline-flex items-center text-sm font-semibold text-[var(--au-text-primary)]">
                  <History className="mr-1.5 h-4 w-4 text-[var(--au-accent)]" />
                  {copy.drawer.historyTitle(detail.history.length)}
                </h3>
                {detail.history.length === 0 ? (
                  <p className="text-xs text-[var(--au-text-muted)]">{copy.drawer.noHistory}</p>
                ) : (
                  <ul className="divide-y divide-[var(--au-border)] rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)]">
                    {detail.history.slice(0, 15).map((entry) => (
                      <li key={entry.id} className="px-3 py-2 text-xs text-[var(--au-text-secondary)]">
                        <span className="font-semibold text-[var(--au-text-primary)]">
                          {formatHistoryActionLabel(entry.action, resolvedLocale)}
                        </span>
                        {" · "}
                        {entry.previous_verdict
                          ? `${formatVerdictLabel(entry.previous_verdict, resolvedLocale)} → `
                          : ""}
                        {formatVerdictLabel(entry.new_verdict, resolvedLocale)}
                        {` · ${copy.drawer.historyRevisionPrefix} ${entry.revision_number} · ${formatValidationDate(entry.created_at, resolvedLocale)}`}
                        {entry.reason ? <p className="mt-0.5 text-[var(--au-text-muted)]">{entry.reason}</p> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </MotionStatePanel>
          ) : null}
        </div>
      </motion.div>
    </motion.div>
  );
}
