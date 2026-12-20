/**
 * DoctorFAQPage.tsx - Centro de ayuda del portal médico AutaMedica.
 * Preguntas frecuentes sobre pacientes, recetas, videollamadas y agenda.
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
} from "lucide-react";
import { faqItems, faqMetaById } from "./DoctorFAQData";
import { resolveClientLocale, type Locale } from "@/i18n/index";

type FAQCategory = "all" | "patients" | "prescriptions" | "calls" | "agenda" | "billing";
const VALID_CATEGORIES = new Set<FAQCategory>(["all", "patients", "prescriptions", "calls", "agenda", "billing"]);

export function DoctorFAQPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? "es");
  const isPt = locale === "pt";
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<FAQCategory>("all");
  const [openItem, setOpenItem] = useState<string | null>("atender-externo");

  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const cat = params.get("category") as FAQCategory | null;
    const q = params.get("q");
    const item = params.get("item");
    if (cat && VALID_CATEGORIES.has(cat)) {
      setActiveCategory(cat);
      const firstInCat = faqItems.find((entry) => entry.category === cat);
      if (firstInCat) setOpenItem(firstInCat.id);
    }
    if (q) {
      setSearchQuery(q);
      setDebouncedSearchQuery(q);
    }
    if (item && faqItems.some((entry) => entry.id === item)) {
      setOpenItem(item);
    }
  }, [propLocale]);

  const categories: Array<{ id: FAQCategory; label: string; icon: typeof HelpCircle }> = [
    { id: "all", label: isPt ? "Todos os guias" : "Todas las guías", icon: HelpCircle },
    { id: "patients", label: "Pacientes", icon: Users },
    { id: "prescriptions", label: isPt ? "Receitas" : "Recetas", icon: Pill },
    { id: "calls", label: "Consultas", icon: Video },
    { id: "agenda", label: "Agenda", icon: Calendar },
    { id: "billing", label: isPt ? "Financeiro e Planos" : "Cobros y Planes", icon: CreditCard },
  ];

  // Debounce de la consulta de búsqueda
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);

    return () => {
      clearTimeout(handler);
    };
  }, [searchQuery]);

  // Filtrado de preguntas frecuentes con sinónimos PT y ES
  const filteredFaqs = useMemo(() => {
    const needle = debouncedSearchQuery.trim().toLowerCase();
    return faqItems.filter((item) => {
      const meta = faqMetaById[item.id];
      const matchesCategory = activeCategory === "all" || item.category === activeCategory;
      const matchesSearch =
        needle === "" ||
        item.question.toLowerCase().includes(needle) ||
        (meta?.questionPt.toLowerCase().includes(needle) ?? false) ||
        item.tags.some((tag) => tag.toLowerCase().includes(needle)) ||
        (meta?.tagsPt.some((tag) => tag.toLowerCase().includes(needle)) ?? false);
      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, debouncedSearchQuery]);

  return (
    <div className="min-h-screen bg-am-bg py-8 px-4 sm:px-6 lg:px-8 text-am-text-primary">
      <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in duration-500">
        
        {/* Banner de cabecera */}
        <div className="relative overflow-hidden rounded-xl bg-[#0284C7] px-6 py-12 shadow-xl sm:px-12 text-white">
          <div className="relative z-10 max-w-2xl space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-am-doctor-500/10 px-3 py-1 text-xs font-bold text-am-doctor-400 border border-am-doctor-500/20">
              <Activity className="h-3.5 w-3.5" strokeWidth={1.5} />
              {isPt ? "Processos do Consultório" : "Procesos del Consultorio"}
            </span>
            <h1 className="text-2xl sm:text-3xl font-light tracking-tight text-white leading-tight">
              {isPt ? (
                <>Como podemos ajudar hoje, <span className="font-semibold text-am-doctor-400">Doutor(a)</span>?</>
              ) : (
                <>¿Cómo te ayudamos hoy, <span className="font-semibold text-am-doctor-400">Doctor/a</span>?</>
              )}
            </h1>
            <p className="text-sm text-am-surface-300 leading-relaxed font-light">
              {isPt
                ? "Respostas claras sobre o uso do Consultório Virtual, emissão de receitas digitais, proteção de dados dos pacientes e preenchimento de prontuários."
                : "Respuestas claras sobre el uso del Consultorio Virtual, la emisión de recetas oficiales, la protección de datos de tus pacientes y el funcionamiento del autocompletado de historias clínicas."}
            </p>
          </div>
        </div>

        {/* Barra de búsqueda */}
        <div className="relative shadow-sm rounded-xl">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-am-text-tertiary">
            <Search className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isPt
                ? "Digite sua dúvida (ex. paciente externo, vademécum, SOAP, bloquear agenda...)"
                : "Escribí tu consulta (ej. paciente externo, vademecum, SOAP, bloquear agenda...)"
            }
            className="w-full rounded-xl border border-am-border bg-white py-4 pl-12 pr-4 text-sm text-am-text-primary placeholder:text-am-text-tertiary focus:outline-none focus:ring-2 focus:ring-am-doctor-500/20 focus:border-am-doctor-500 shadow-sm transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute inset-y-0 right-0 flex items-center pr-4 text-xs font-semibold text-am-text-tertiary hover:text-am-text-secondary transition-colors"
            >
              {isPt ? "Limpar" : "Limpiar"}
            </button>
          )}
        </div>

        {/* Pestañas de navegación por categorías */}
        <div className="flex flex-wrap gap-2 pb-2 overflow-x-auto scrollbar-none">
          {categories.map((cat) => {
            const Icon = cat.icon;
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setActiveCategory(cat.id);
                  setOpenItem(null);
                }}
                className={`flex items-center gap-2 rounded-xl py-3 px-4 text-xs font-bold transition-all shadow-sm ${
                  isActive
                    ? "bg-sky-600 text-white border border-sky-700 shadow-inner"
                    : "bg-white border border-am-border text-am-text-secondary hover:border-am-border-hover hover:text-am-text-primary"
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.5} />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Listado de guías / acordeones colapsables */}
        <div className="space-y-4">
          {filteredFaqs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-am-border bg-white p-12 text-center text-am-text-tertiary">
              <HelpCircle className="h-10 w-10 mx-auto text-am-text-tertiary mb-3" strokeWidth={1.5} />
              <p className="text-sm font-semibold">
                {isPt
                  ? "Não encontramos guias correspondentes à sua busca."
                  : "No encontramos guías que coincidan con tu búsqueda."}
              </p>
              <p className="text-xs text-am-text-tertiary mt-1">
                {isPt
                  ? 'Tente buscar termos mais gerais como "receita" ou "SOAP".'
                  : 'Intentá buscar con otros términos generales como "receta" o "SOAP".'}
              </p>
            </div>
          ) : (
            filteredFaqs.map((item) => {
              const isOpen = openItem === item.id;
              const meta = faqMetaById[item.id];
              const displayQuestion = isPt && meta?.questionPt ? meta.questionPt : item.question;
              return (
                <div
                  key={item.id}
                  id={item.id}
                  className={`rounded-xl border transition-all duration-200 overflow-hidden bg-white shadow-sm ${
                    isOpen ? "border-am-border ring-2 ring-am-surface-100" : "border-am-border hover:border-am-border-hover hover:shadow"
                  }`}
                >
                  <button
                    onClick={() => setOpenItem(isOpen ? null : item.id)}
                    className="w-full text-left px-6 py-5 flex items-center justify-between gap-4 font-semibold text-am-text-primary text-sm sm:text-base transition-colors hover:bg-am-surface-hover"
                  >
                    <span className="flex items-center gap-3">
                      <span className={`flex h-2 w-2 rounded-full shrink-0 ${
                        item.category === "patients" ? "bg-am-patient-400" :
                        item.category === "prescriptions" ? "bg-am-success" :
                        item.category === "calls" ? "bg-am-doctor-500" :
                        item.category === "agenda" ? "bg-am-warning" : "bg-am-primary-400"
                      }`} />
                      {displayQuestion}
                    </span>
                    <ChevronDown
                      className={`h-5 w-5 text-am-text-tertiary transition-transform duration-200 shrink-0 ${
                        isOpen ? "rotate-180 text-am-doctor-500" : ""
                      }`}
                      strokeWidth={1.5}
                    />
                  </button>
                  
                  {isOpen && (
                    <div className="px-6 pb-6 pt-3 border-t border-am-border bg-white animate-in slide-in-from-top-4 duration-300 space-y-4">
                      {isPt && meta?.summaryPt ? (
                        <p className="text-sm leading-relaxed text-am-surface-600">{meta.summaryPt}</p>
                      ) : (
                        item.answer
                      )}
                      {meta?.relatedHref && (
                        <div className="pt-2 border-t border-am-border/60">
                          <a
                            href={meta.relatedHref}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline"
                          >
                            <span>{meta.relatedLabel[locale]}</span>
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer informativo */}
        <div className="rounded-xl border border-am-border bg-white p-6 flex flex-col sm:flex-row items-center gap-6 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-am-doctor-50 text-am-doctor-600 shrink-0">
            <ShieldCheck className="h-6 w-6" strokeWidth={1.5} />
          </div>
          <div className="flex-1 space-y-1.5 text-center sm:text-left">
            <h4 className="text-sm font-bold text-am-text-primary uppercase tracking-wide">
              {isPt ? "Validação legal permanente" : "Validación legal permanente"}
            </h4>
            <p className="text-xs text-am-text-secondary leading-relaxed font-light">
              {isPt
                ? "A AutaMedica realiza validação contínua do registro profissional conforme a jurisdição (na Argentina: SSS / REFEPS e Lei Nacional de Receita Digital N° 27.553; no Brasil: CRM / CFM conforme regras vigentes)."
                : "AutaMedica realiza una validación continua contra la base de prestadores de la Superintendencia de Servicios de Salud (SSS) y del Registro Federal de Profesionales de la Salud (REFEPS). Todas tus emisiones cumplen plenamente con la Ley Nacional de Receta Digital N° 27.553."}
            </p>
          </div>
          <div className="shrink-0">
            <a
              href="/doctors/perfil"
              className="inline-flex items-center gap-1.5 rounded-full bg-am-surface-900 px-4 py-3 text-xs font-bold text-white transition-all hover:bg-am-surface-700"
            >
              <span>{isPt ? "Ver meu registro" : "Ver mi Matrícula"}</span>
              <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
            </a>
          </div>
        </div>

      </div>
    </div>
  );
}
