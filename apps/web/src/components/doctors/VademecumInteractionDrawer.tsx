"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { logger } from "@autamedica/shared";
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
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={copy.drawer.dialogAriaLabel}
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {interactionId}
            </p>
            {detail ? (
              <h2 className="mt-1 text-lg font-semibold text-slate-900">
                {detail.interaction.drug_a_name_es} + {formatTargetLabel(detail, copy)}
              </h2>
            ) : (
              <h2 className="mt-1 text-lg font-semibold text-slate-900">
                {copy.drawer.defaultTitle}
              </h2>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.drawer.closeAriaLabel}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {loading && !detail ? (
            <div className="flex items-center justify-center py-16 text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0EA5E9]" />
              {copy.drawer.loadingDetail}
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          ) : null}

          {saveNotice ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-[#0284C7]">
              {saveNotice}
            </div>
          ) : null}

          {detail ? (
            <>
              <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {severityBadge ? (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${severityBadge.className}`}
                    >
                      {severityBadge.label}
                    </span>
                  ) : null}
                  <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs text-slate-600">
                    {detail.interaction.target_type === "family"
                      ? copy.drawer.typeDrugToFamily
                      : copy.drawer.typeDrugToDrug}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs text-slate-600">
                    {detail.interaction.source_chapter_id} · {detail.interaction.source_pages}
                  </span>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    {copy.drawer.clinicalConsequenceLabel}
                  </p>
                  <p className="mt-0.5 text-sm text-slate-800">{detail.interaction.clinical_consequence}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    {copy.drawer.immediateActionLabel}
                  </p>
                  <p className="mt-0.5 text-sm text-slate-800">{detail.interaction.action_now}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase text-slate-500">
                      {copy.drawer.monitoringLabel}
                    </p>
                    <p className="mt-0.5 text-sm text-slate-700">{detail.interaction.monitoring_required}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase text-slate-500">
                      {copy.drawer.mechanismLabel}
                    </p>
                    <p className="mt-0.5 text-sm text-slate-700">{detail.interaction.mechanism}</p>
                  </div>
                </div>
                <p className="text-xs text-slate-500">
                  {copy.drawer.sourcePrefix} {detail.interaction.bibliographic_ref}
                </p>
              </section>

              <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">{copy.drawer.consensusActiveLabel}</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900">
                    {detail.consensus.total_validations}
                  </p>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3">
                  <p className="text-xs text-[#0284C7]">{copy.drawer.consensusCorrectLabel}</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900">
                    {detail.consensus.correct_count}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-700">{copy.drawer.consensusNuanceLabel}</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900">
                    {detail.consensus.correct_with_nuance_count}
                  </p>
                </div>
                <div className="rounded-xl border border-red-200 bg-red-50/50 p-3">
                  <p className="text-xs text-red-700">{copy.drawer.consensusIncorrectLabel}</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900">
                    {detail.consensus.incorrect_count}
                  </p>
                </div>
              </section>

              <form onSubmit={handleSubmitValidation} className="space-y-4 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {detail.my_validation
                      ? copy.drawer.updateValidationTitle
                      : copy.drawer.registerValidationTitle}
                  </h3>
                  <span className="text-xs text-slate-500">
                    {copy.drawer.featuredSummary(
                      detail.consensus.featured_validators_limit,
                      detail.consensus.featured_slots_remaining,
                    )}
                  </span>
                </div>

                {isLocked ? (
                  <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-slate-900">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#0284C7]" />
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
                        onClick={() => setVerdict(option.value)}
                        className={`rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? "border-[#0EA5E9] bg-sky-50 text-slate-900"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        <p className="text-xs font-semibold">{option.label}</p>
                        <p className="mt-1 text-[11px] leading-snug text-slate-500">{option.description}</p>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label htmlFor="vademecum-nuance" className="block text-xs font-medium text-slate-700">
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
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-200 disabled:bg-slate-100"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">{copy.drawer.immediateRuleNote}</p>
                  <button
                    type="submit"
                    disabled={submitting || isLocked}
                    className="inline-flex items-center rounded-full bg-[#0EA5E9] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                    )}
                    {copy.drawer.saveButton}
                  </button>
                </div>
              </form>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  {copy.drawer.peerValidationsTitle(detail.all_peer_validations.length)}
                </h3>
                {detail.all_peer_validations.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500">
                    {copy.drawer.noPeerValidations}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detail.all_peer_validations.map((peer) => (
                      <div key={peer.id} className="rounded-xl border border-slate-200 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-medium text-slate-900">
                            {peer.doctor_name || copy.drawer.verifiedDoctorFallback}
                            {peer.specialty ? (
                              <span className="ml-2 text-xs font-normal text-slate-500">{peer.specialty}</span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                              {formatVerdictLabel(peer.verdict, resolvedLocale)}
                            </span>
                            {peer.status !== "active" || peer.abuse_flag_active ? (
                              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                <AlertTriangle className="mr-1 h-3 w-3" />
                                {peer.abuse_flag_active
                                  ? copy.drawer.abuseSignalBadge
                                  : formatValidationStatusLabel(peer.status, resolvedLocale)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        {peer.nuance_comment ? (
                          <p className="mt-2 text-sm text-slate-700">{peer.nuance_comment}</p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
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
                              className="inline-flex items-center font-medium text-[#0284C7] hover:underline"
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
                  <form onSubmit={handleSubmitPeerEvent} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#0284C7]">
                        {copy.drawer.moderationFormTitle}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setModeratingValidationId(null)}
                        className="text-xs text-slate-500 hover:text-slate-700"
                      >
                        {copy.drawer.cancelButton}
                      </button>
                    </div>
                    <select
                      value={eventType}
                      onChange={(e) => setEventType(e.target.value as PeerEventType)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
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
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={eventSubmitting || eventReason.trim().length < 10}
                      className="inline-flex items-center rounded-full bg-[#0EA5E9] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-60"
                    >
                      {eventSubmitting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                      {copy.drawer.submitEventButton}
                    </button>
                  </form>
                ) : null}
              </section>

              <section className="space-y-2">
                <h3 className="inline-flex items-center text-sm font-semibold text-slate-900">
                  <History className="mr-1.5 h-4 w-4 text-slate-500" />
                  {copy.drawer.historyTitle(detail.history.length)}
                </h3>
                {detail.history.length === 0 ? (
                  <p className="text-xs text-slate-500">{copy.drawer.noHistory}</p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {detail.history.slice(0, 15).map((entry) => (
                      <li key={entry.id} className="px-3 py-2 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">
                          {formatHistoryActionLabel(entry.action, resolvedLocale)}
                        </span>
                        {" · "}
                        {entry.previous_verdict
                          ? `${formatVerdictLabel(entry.previous_verdict, resolvedLocale)} → `
                          : ""}
                        {formatVerdictLabel(entry.new_verdict, resolvedLocale)}
                        {` · ${copy.drawer.historyRevisionPrefix} ${entry.revision_number} · ${formatValidationDate(entry.created_at, resolvedLocale)}`}
                        {entry.reason ? <p className="mt-0.5 text-slate-500">{entry.reason}</p> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
