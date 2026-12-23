"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ExternalLink,
  HelpCircle,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { getI18n, type Locale } from "@/i18n/index";
import {
  DOCTOR_SECTION_HELP_MAP,
  formatHelpReviewDate,
  getContextualHelpArticles,
  searchDoctorHelpArticles,
  type DoctorHelpJurisdiction,
  type DoctorPortalSection,
} from "@/lib/doctors/help-catalog";

interface DoctorContextualHelpDrawerProps {
  open: boolean;
  onClose: () => void;
  section: DoctorPortalSection;
  locale: Locale;
  doctorCountry: DoctorHelpJurisdiction | null;
}

export function DoctorContextualHelpDrawer({
  open,
  onClose,
  section,
  locale,
  doctorCountry,
}: DoctorContextualHelpDrawerProps) {
  const copy = getI18n(locale).dict.doctorPortal.help;
  const [query, setQuery] = useState("");
  const sectionConfig = DOCTOR_SECTION_HELP_MAP[section] ?? DOCTOR_SECTION_HELP_MAP.dashboard;
  const [openArticleId, setOpenArticleId] = useState<string | null>(sectionConfig.defaultArticleId);

  useEffect(() => {
    if (!open) return;
    setOpenArticleId(sectionConfig.defaultArticleId);
    setQuery("");

    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [open, onClose, sectionConfig.defaultArticleId]);

  const articles = useMemo(() => {
    if (query.trim().length > 0) {
      return searchDoctorHelpArticles({
        query,
        jurisdiction: doctorCountry ?? "ALL",
      });
    }
    return getContextualHelpArticles(section, doctorCountry);
  }, [query, section, doctorCountry]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={copy.contextualTitle}
      data-testid="doctor-contextual-help-drawer"
    >
      <button
        type="button"
        aria-label={copy.closeDrawerAria}
        onClick={onClose}
        className="flex-1 cursor-default"
      />
      <aside className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white text-slate-900 shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0284C7]">
                <HelpCircle className="h-3.5 w-3.5" />
                {copy.contextualTitle}
              </span>
              {doctorCountry && (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                  {doctorCountry}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {copy.contextualSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.closeDrawerAria}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="border-b border-sky-100 bg-sky-50/60 px-5 py-2.5 text-[11px] font-medium text-slate-700 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#0284C7]" />
          <span>{copy.noDraftLostHint}</span>
        </div>

        <div className="border-b border-slate-200 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0EA5E9]" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.searchPlaceholder}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {articles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
              <BookOpen className="mx-auto mb-2 h-6 w-6 text-[#0EA5E9]" />
              <p className="text-xs font-semibold text-slate-700">{copy.emptyTitle}</p>
              <p className="mt-1 text-[11px] text-slate-500">{copy.emptyHint}</p>
            </div>
          ) : (
            articles.map((article) => {
              const isOpen = openArticleId === article.id;
              const countryNote =
                doctorCountry && article.jurisdictionNotes?.[doctorCountry]
                  ? article.jurisdictionNotes[doctorCountry]?.[locale]
                  : null;
              return (
                <article
                  key={article.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => setOpenArticleId(isOpen ? null : article.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-sky-50/40"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold leading-snug text-slate-900">
                        {article.question[locale]}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-[#0284C7]">
                          {article.jurisdictions.join(" · ")}
                        </span>
                        <span>
                          {copy.reviewedOn}: {formatHelpReviewDate(article.lastReviewedAt, locale)}
                        </span>
                        <span>v{article.productVersion}</span>
                      </div>
                    </div>
                    <ChevronDown
                      className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                        isOpen ? "rotate-180 text-[#0284C7]" : ""
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="space-y-3 border-t border-slate-100 px-4 pb-4 pt-3 text-xs text-slate-700">
                      <p className="leading-relaxed">{article.summary[locale]}</p>

                      {article.steps[locale].length > 0 && (
                        <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed text-slate-600">
                          {article.steps[locale].map((step, index) => (
                            <li key={`${article.id}-step-${index}`}>{step}</li>
                          ))}
                        </ol>
                      )}

                      {countryNote && (
                        <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] text-slate-800">
                          <strong className="text-[#0284C7]">{doctorCountry}:</strong> {countryNote}
                        </div>
                      )}

                      {article.errorCodes.length > 0 && (
                        <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                            {copy.errorCodesLabel}
                          </p>
                          <ul className="space-y-1">
                            {article.errorCodes.map((errItem) => (
                              <li key={errItem.code} className="text-[11px] leading-snug">
                                <code className="rounded bg-white px-1 py-0.5 text-[10px] font-semibold text-[#0284C7]">
                                  {errItem.code}
                                </code>{" "}
                                <span className="text-slate-700">{errItem[locale]}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                        <span className="text-slate-500">
                          {copy.ownerLabel}: {article.owner}
                        </span>
                        <a
                          href={`/doctors/faq?item=${encodeURIComponent(article.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:underline"
                        >
                          <span>{copy.openInNewTab}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        <footer className="border-t border-slate-200 bg-white px-5 py-3">
          <a
            href={sectionConfig.faqHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0284C7]"
          >
            <span>{copy.viewAllArticles}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </footer>
      </aside>
    </div>
  );
}
