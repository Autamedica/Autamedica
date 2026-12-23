/**
 * DoctorFAQPage.tsx - Centro de ayuda versionado del portal médico AutaMedica.
 * Sincronizado con el catálogo de ayuda PT/ES por país/jurisdicción y módulo.
 */
"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Search,
  HelpCircle,
  ChevronDown,
  Users,
  Pill,
  Video,
  Calendar,
  ShieldCheck,
  ExternalLink,
  Activity,
  CreditCard,
  ArrowRight,
  BookOpen,
  FileCheck,
  BadgeCheck,
} from "lucide-react";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { faqItems } from "./DoctorFAQData";
import {
  DOCTOR_HELP_ARTICLES,
  DOCTOR_HELP_CATALOG_META,
  formatHelpReviewDate,
  searchDoctorHelpArticles,
  type DoctorHelpCategory,
  type DoctorHelpJurisdiction,
} from "@/lib/doctors/help-catalog";
import { getI18n, resolveClientLocale, type Locale } from "@/i18n/index";

const VALID_CATEGORIES = new Set<DoctorHelpCategory>([
  "all",
  "patients",
  "prescriptions",
  "certificates",
  "vademecum",
  "calls",
  "agenda",
  "billing",
  "verification",
]);

const FAQ_RICH_ES_BY_ID = Object.fromEntries(faqItems.map((entry) => [entry.id, entry]));

export function DoctorFAQPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(() => resolveClientLocale(propLocale));
  const isPt = locale === "pt";
  const copy = getI18n(locale).dict.doctorPortal.help;
  const pageCopy = getI18n(locale).dict.doctorPortal.pages.faq;

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<DoctorHelpCategory>("all");
  const [jurisdictionFilter, setJurisdictionFilter] = useState<"ALL" | DoctorHelpJurisdiction>("ALL");
  const [openItem, setOpenItem] = useState<string | null>("atender-externo");

  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const cat = params.get("category") as DoctorHelpCategory | null;
    const q = params.get("q");
    const item = params.get("item");
    const country = params.get("country")?.toUpperCase();
    if (country === "AR" || country === "BR") {
      setJurisdictionFilter(country);
    }
    if (cat && VALID_CATEGORIES.has(cat)) {
      setActiveCategory(cat);
      const firstInCat = DOCTOR_HELP_ARTICLES.find((entry) => entry.category === cat);
      if (firstInCat) setOpenItem(firstInCat.id);
    }
    if (q) {
      setSearchQuery(q);
      setDebouncedSearchQuery(q);
    }
    if (item && DOCTOR_HELP_ARTICLES.some((entry) => entry.id === item)) {
      setOpenItem(item);
    }
  }, [propLocale]);

  const categories: Array<{ id: DoctorHelpCategory; label: string; icon: typeof HelpCircle }> = [
    { id: "all", label: copy.categories.all, icon: HelpCircle },
    { id: "patients", label: copy.categories.patients, icon: Users },
    { id: "prescriptions", label: copy.categories.prescriptions, icon: Pill },
    { id: "certificates", label: copy.categories.certificates, icon: FileCheck },
    { id: "vademecum", label: copy.categories.vademecum, icon: BookOpen },
    { id: "calls", label: copy.categories.calls, icon: Video },
    { id: "agenda", label: copy.categories.agenda, icon: Calendar },
    { id: "billing", label: copy.categories.billing, icon: CreditCard },
    { id: "verification", label: copy.categories.verification, icon: BadgeCheck },
  ];

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 200);

    return () => {
      clearTimeout(handler);
    };
  }, [searchQuery]);

  const filteredArticles = useMemo(
    () =>
      searchDoctorHelpArticles({
        query: debouncedSearchQuery,
        category: activeCategory,
        jurisdiction: jurisdictionFilter,
      }),
    [activeCategory, debouncedSearchQuery, jurisdictionFilter],
  );

  return (
    <DoctorsPortalFrame
      title={pageCopy.title}
      description={pageCopy.description}
      activeSection="faq"
      locale={locale}
      hideDefaultHeader
    >
      <div className="mx-auto max-w-4xl space-y-6 py-2 text-slate-900">
        {/* Header Banner (White + Sky branding) */}
        <div className="relative overflow-hidden rounded-2xl bg-[#0284C7] px-6 py-10 text-white shadow-sm sm:px-10">
          <div className="relative z-10 max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-bold text-white">
              <Activity className="h-3.5 w-3.5" strokeWidth={1.75} />
              {copy.badge}
            </span>
            <h1 className="text-2xl font-light leading-tight tracking-tight text-white sm:text-3xl">
              {copy.headingPrefix}{" "}
              <span className="font-semibold text-sky-100">{copy.headingHighlight}</span>?
            </h1>
            <p className="text-sm font-light leading-relaxed text-sky-50">
              {copy.subtitle}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-sky-100">
              <span>
                {copy.reviewedOn}:{" "}
                <strong className="font-semibold text-white">
                  {formatHelpReviewDate(DOCTOR_HELP_CATALOG_META.lastReviewedAt, locale)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {copy.ownerLabel}:{" "}
                <strong className="font-semibold text-white">
                  {DOCTOR_HELP_CATALOG_META.owner}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {copy.versionLabel}:{" "}
                <strong className="font-semibold text-white">
                  v{DOCTOR_HELP_CATALOG_META.version}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Search + Jurisdiction filter */}
        <div className="space-y-3">
          <div className="relative rounded-xl shadow-sm">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-[#0EA5E9]">
              <Search className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-20 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition-all focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 flex items-center pr-4 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-800"
              >
                {copy.clearSearch}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500">
                {copy.jurisdictionFilterLabel}:
              </span>
              {(["ALL", "AR", "BR"] as const).map((code) => {
                const active = jurisdictionFilter === code;
                const label =
                  code === "ALL"
                    ? copy.allJurisdictions
                    : code === "AR"
                      ? copy.jurisdictionAr
                      : copy.jurisdictionBr;
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setJurisdictionFilter(code)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#0284C7] bg-[#0EA5E9] text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:border-sky-300 hover:text-[#0284C7]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-2 pb-1">
          {categories.map((cat) => {
            const Icon = cat.icon;
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  setActiveCategory(cat.id);
                  setOpenItem(null);
                }}
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold shadow-sm transition-all ${
                  isActive
                    ? "border-[#0284C7] bg-[#0284C7] text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-sky-300 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.5} />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Articles Accordion */}
        <div className="space-y-3.5">
          {filteredArticles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-slate-500">
              <HelpCircle className="mx-auto mb-3 h-9 w-9 text-[#0EA5E9]" strokeWidth={1.5} />
              <p className="text-sm font-semibold text-slate-800">{copy.emptyTitle}</p>
              <p className="mt-1 text-xs text-slate-500">{copy.emptyHint}</p>
            </div>
          ) : (
            filteredArticles.map((article) => {
              const isOpen = openItem === article.id;
              const richEsItem = FAQ_RICH_ES_BY_ID[article.id];
              return (
                <div
                  key={article.id}
                  id={article.id}
                  className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition-all duration-200 ${
                    isOpen ? "border-sky-300 ring-2 ring-sky-50" : "border-slate-200 hover:border-sky-200"
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenItem(isOpen ? null : article.id)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-slate-900 transition-colors hover:bg-sky-50/40 sm:text-base"
                  >
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex items-center gap-2.5">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#0EA5E9]" />
                        <span>{article.question[locale]}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-2 pl-4.5 text-[11px] font-normal text-slate-500">
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-[#0284C7]">
                          {article.jurisdictions.join(" · ")}
                        </span>
                        <span>
                          {copy.reviewedOn}: {formatHelpReviewDate(article.lastReviewedAt, locale)}
                        </span>
                        <span>v{article.productVersion}</span>
                      </span>
                    </span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-[#0284C7]" : ""
                      }`}
                      strokeWidth={1.5}
                    />
                  </button>

                  {isOpen && (
                    <div className="space-y-4 border-t border-slate-100 bg-white px-5 pb-5 pt-4">
                      {!isPt && richEsItem ? (
                        richEsItem.answer
                      ) : (
                        <div className="space-y-4 text-sm leading-relaxed text-slate-600">
                          <p>{article.summary[locale]}</p>
                          {article.steps[locale].length > 0 && (
                            <ol className="list-decimal space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 pl-8 text-xs text-slate-700">
                              {article.steps[locale].map((step, index) => (
                                <li key={`${article.id}-step-${index}`}>{step}</li>
                              ))}
                            </ol>
                          )}
                          {article.jurisdictionNotes && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              {article.jurisdictionNotes.AR && (
                                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 text-xs text-slate-700">
                                  <p className="font-bold uppercase tracking-wide text-[#0284C7]">
                                    Argentina (AR)
                                  </p>
                                  <p className="mt-1 leading-relaxed">
                                    {article.jurisdictionNotes.AR[locale]}
                                  </p>
                                </div>
                              )}
                              {article.jurisdictionNotes.BR && (
                                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 text-xs text-slate-700">
                                  <p className="font-bold uppercase tracking-wide text-[#0284C7]">
                                    Brasil (BR)
                                  </p>
                                  <p className="mt-1 leading-relaxed">
                                    {article.jurisdictionNotes.BR[locale]}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {article.errorCodes.length > 0 && (
                        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                            {copy.errorCodesLabel}
                          </p>
                          <ul className="space-y-1.5">
                            {article.errorCodes.map((errItem) => (
                              <li key={errItem.code} className="text-xs leading-snug text-slate-700">
                                <code className="rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#0284C7]">
                                  {errItem.code}
                                </code>{" "}
                                {errItem[locale]}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                        <span className="text-[11px] text-slate-500">
                          {copy.ownerLabel}: {article.owner} · {copy.applicableTo}:{" "}
                          {article.jurisdictions.join(" / ")}
                        </span>
                        <a
                          href={article.relatedHref}
                          className="inline-flex items-center gap-1.5 font-semibold text-[#0284C7] hover:underline"
                        >
                          <span>{article.relatedLabel[locale]}</span>
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Legal Footer */}
        <div className="flex flex-col items-center gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0284C7]">
            <ShieldCheck className="h-6 w-6" strokeWidth={1.5} />
          </div>
          <div className="flex-1 space-y-1.5 text-center sm:text-left">
            <h4 className="text-sm font-bold uppercase tracking-wide text-slate-900">
              {copy.legalFooterTitle}
            </h4>
            <p className="text-xs font-light leading-relaxed text-slate-600">
              {copy.legalFooterBody}
            </p>
          </div>
          <div className="shrink-0">
            <a
              href="/doctors/perfil"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0EA5E9] px-4 py-2.5 text-xs font-bold text-white transition-all hover:bg-[#0284C7]"
            >
              <span>{copy.legalFooterCta}</span>
              <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
            </a>
          </div>
        </div>
      </div>
    </DoctorsPortalFrame>
  );
}
