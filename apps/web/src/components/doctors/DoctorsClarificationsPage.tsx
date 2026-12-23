"use client";

import { useEffect, useState } from "react";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import {
  CLARIFICATION_CATEGORY_LABEL,
  useClarifications,
  type DoctorClarification,
} from "@/hooks/doctors/useClarifications";
import { getI18n, resolveClientLocale, type Locale } from "@/i18n/index";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  FileQuestion,
  Pill,
  RefreshCw,
  Send,
  X,
} from "lucide-react";

const CATEGORY_LABEL_PT: Record<string, string> = {
  dosage: "Dúvida de dose",
  presentation: "Apresentação / forma farmacêutica",
  duration: "Duração do tratamento",
  interaction: "Possível interação",
  substitution: "Substituição / genérico",
  other: "Consulta de farmácia",
};

function formatShortDate(value: string | null | undefined, locale: Locale): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat(locale === "pt" ? "pt-BR" : "es-AR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function categoryLabel(category: string | null, locale: Locale, fallback: string): string {
  if (!category) return fallback;
  if (locale === "pt") {
    return CATEGORY_LABEL_PT[category] ?? CLARIFICATION_CATEGORY_LABEL[category] ?? fallback;
  }
  return CLARIFICATION_CATEGORY_LABEL[category] ?? fallback;
}

export function DoctorsClarificationsPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(() => resolveClientLocale(propLocale));
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const copy = getI18n(locale).dict.doctorPortal.pages.clarifications;

  const { clarifications, loading, error, refresh, respond } = useClarifications();
  const [responding, setResponding] = useState<DoctorClarification | null>(null);
  const [responseText, setResponseText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [justRespondedId, setJustRespondedId] = useState<string | null>(null);

  const openRespond = (clarification: DoctorClarification) => {
    setResponding(clarification);
    setResponseText("");
    setSubmitError(null);
  };

  const submitResponse = async () => {
    if (!responding || responseText.trim().length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await respond(responding.prescription_id, responding.id, responseText.trim());
      setJustRespondedId(responding.id);
      setResponding(null);
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : copy.sendErrorFallback;
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DoctorsPortalFrame
      title={copy.title}
      description={copy.description}
      activeSection="consultations"
      locale={locale}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-medium text-neutral-900">
              <FileQuestion className="h-5 w-5 text-[#0EA5E9]" strokeWidth={1.5} />
              {copy.waitingHeading}
              {clarifications.length > 0 && (
                <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-[#0284C7]">
                  {clarifications.length}
                </span>
              )}
            </h2>
            <p className="mt-1 text-[13px] text-slate-500">{copy.waitingSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:border-sky-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {copy.refresh}
          </button>
        </div>

        {error ? (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        ) : loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-xl border border-slate-200/60 bg-slate-100" />
            ))}
          </div>
        ) : clarifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white py-20">
            <CheckCircle2 className="mb-3 h-10 w-10 text-sky-300" strokeWidth={1.25} />
            <p className="text-sm font-medium text-slate-700">{copy.emptyTitle}</p>
            <p className="mt-1 text-[13px] text-slate-500">{copy.emptySubtitle}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {clarifications.map((clarification) => {
              const responded = justRespondedId === clarification.id;
              return (
                <div
                  key={clarification.id}
                  className={`rounded-xl border bg-white p-5 ${
                    responded ? "border-sky-300 bg-sky-50/40" : "border-slate-200"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-[#0284C7]">
                          {categoryLabel(clarification.question_category, locale, copy.defaultCategory)}
                        </span>
                        {clarification.pharmacy_name && (
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-slate-500">
                            <Building2 className="h-3.5 w-3.5" />
                            {clarification.pharmacy_name}
                          </span>
                        )}
                      </div>

                      <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Pill className="h-4 w-4 shrink-0 text-[#0EA5E9]" strokeWidth={1.5} />
                        {clarification.medication}
                      </p>

                      <p className="text-[13px] leading-relaxed text-slate-600">
                        {clarification.question}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                        <span>
                          {copy.requestedOn}{" "}
                          {formatShortDate(clarification.requested_at, locale) ?? copy.unknownDate}
                        </span>
                        {clarification.expires_at && (
                          <span>
                            {copy.expiresOn} {formatShortDate(clarification.expires_at, locale)}
                          </span>
                        )}
                        <span className="uppercase tracking-wide">
                          {copy.prescriptionPrefix}
                          {clarification.prescription_id.slice(0, 8)}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {responded ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1.5 text-[12px] font-semibold text-[#0284C7]">
                          <CheckCircle2 className="h-4 w-4" />
                          {copy.sentBadge}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openRespond(clarification)}
                          className="inline-flex items-center gap-2 rounded-full bg-[#0EA5E9] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#0284C7]"
                        >
                          {copy.respondCta}
                          <Send className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {responding && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{copy.modalTitle}</h3>
                  <p className="mt-1 text-[13px] text-slate-500">
                    {responding.medication} · {responding.pharmacy_name ?? copy.pharmacyFallback}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setResponding(null)}
                  className="rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                  aria-label={copy.closeAria}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0284C7]">
                  {categoryLabel(responding.question_category, locale, copy.defaultCategory)}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">{responding.question}</p>
              </div>

              <label htmlFor="clarify-response" className="mt-4 block text-[12px] font-semibold text-slate-700">
                {copy.responseLabel}
              </label>
              <textarea
                id="clarify-response"
                rows={4}
                value={responseText}
                onChange={(event) => setResponseText(event.target.value)}
                placeholder={copy.responsePlaceholder}
                className="mt-2 w-full resize-none rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-[#0EA5E9] focus:ring-2 focus:ring-sky-100"
              />

              {submitError && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {submitError}
                </div>
              )}

              <div className="mt-5 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setResponding(null)}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:border-slate-300"
                >
                  {copy.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => void submitResponse()}
                  disabled={submitting || responseText.trim().length === 0}
                  className="inline-flex items-center gap-2 rounded-full bg-[#0EA5E9] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? copy.sending : copy.sendResponse}
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DoctorsPortalFrame>
  );
}
