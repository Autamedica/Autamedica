"use client";

import { useMemo, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import {
  DOSAGE_PRESETS,
  DURATION_PRESETS,
  FREQUENCY_PRESETS,
  RECOMMENDATION_PRESETS,
  formatPosologySummary,
  hasRecommendation,
  searchDrugMatches,
  toggleRecommendation,
  type DrugCatalogOption,
  type DrugChipItem,
} from "./drug-selector-fuzzy";

interface DrugSelectorBuilderProps {
  items: DrugChipItem[];
  onChange: (items: DrugChipItem[]) => void;
  locale?: "es" | "pt";
  allowMultiple?: boolean;
}

const COPY = {
  es: {
    searchLabel: "Fármaco",
    searchPlaceholder: "Buscar por principio activo o marca (ej: amoxicilina, tafirol…)",
    clearSearchAria: "Limpiar búsqueda",
    genericBadge: "Principio activo",
    brandPrefix: "Marca",
    addCustom: "Agregar",
    selectedTitle: "Fármacos",
    dosage: "Dosis",
    dosagePlaceholder: "Ej: 500 mg",
    frequency: "Frecuencia",
    frequencyPlaceholder: "Ej: Cada 8 horas",
    duration: "Duración",
    durationPlaceholder: "Ej: 7 días",
    recommendations: "Recomendaciones",
    recommendationsPlaceholder: "Ej: Con comidas, con abundante agua…",
    summary: "Esquema",
  },
  pt: {
    searchLabel: "Fármaco",
    searchPlaceholder: "Buscar por princípio ativo ou marca (ex: amoxicilina, tylenol…)",
    clearSearchAria: "Limpar busca",
    genericBadge: "Princípio ativo",
    brandPrefix: "Marca",
    addCustom: "Adicionar",
    selectedTitle: "Fármacos",
    dosage: "Dose",
    dosagePlaceholder: "Ex: 500 mg",
    frequency: "Frequência",
    frequencyPlaceholder: "Ex: A cada 8 horas",
    duration: "Duração",
    durationPlaceholder: "Ex: 7 dias",
    recommendations: "Recomendações",
    recommendationsPlaceholder: "Ex: Com alimentos, com bastante água…",
    summary: "Posologia",
  },
} as const;

function makeChipId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `drug-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function scrollFieldIntoView(el: HTMLElement | null) {
  if (!el || typeof el.scrollIntoView !== "function") return;
  el.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

export function DrugSelectorBuilder({
  items,
  onChange,
  locale = "es",
  allowMultiple = true,
}: DrugSelectorBuilderProps) {
  const copy = COPY[locale];
  const [query, setQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null);

  const suggestions = useMemo(() => searchDrugMatches(query, undefined, 6), [query]);

  const effectiveActiveItem =
    items.find((item) => item.id === activeId) ?? items[0] ?? null;

  const upsertDrugChip = (name: string, defaultDosage = "") => {
    const cleanName = name.trim();
    if (!cleanName) return;

    const existing = items.find(
      (item) => item.name.trim().toLowerCase() === cleanName.toLowerCase(),
    );
    if (existing) {
      setActiveId(existing.id);
      setQuery("");
      setDropdownOpen(false);
      return;
    }

    const firstItem = items[0];
    if (items.length === 1 && firstItem && !firstItem.name.trim()) {
      const updated: DrugChipItem = {
        ...firstItem,
        name: cleanName,
        dosage: firstItem.dosage || defaultDosage,
      };
      onChange([updated]);
      setActiveId(updated.id);
    } else if (!allowMultiple) {
      const updated: DrugChipItem = {
        id: firstItem?.id ?? makeChipId(),
        name: cleanName,
        dosage: defaultDosage || firstItem?.dosage || "",
        frequency: firstItem?.frequency ?? "",
        duration: firstItem?.duration ?? "",
        instructions: firstItem?.instructions ?? "",
      };
      onChange([updated]);
      setActiveId(updated.id);
    } else {
      const created: DrugChipItem = {
        id: makeChipId(),
        name: cleanName,
        dosage: defaultDosage,
        frequency: "",
        duration: "",
        instructions: "",
      };
      onChange([...items, created]);
      setActiveId(created.id);
    }
    setQuery("");
    setDropdownOpen(false);
  };

  const handleSelectOption = (option: DrugCatalogOption) => {
    upsertDrugChip(option.name, option.defaultDosage);
  };

  const handleRemoveChip = (id: string) => {
    const remaining = items.filter((item) => item.id !== id);
    const firstRemaining = remaining[0];
    if (!firstRemaining) {
      const blank: DrugChipItem = {
        id: makeChipId(),
        name: "",
        dosage: "",
        frequency: "",
        duration: "",
        instructions: "",
      };
      onChange([blank]);
      setActiveId(blank.id);
      return;
    }
    onChange(remaining);
    if (activeId === id) {
      setActiveId(firstRemaining.id);
    }
  };

  const updateActiveField = (field: keyof Omit<DrugChipItem, "id">, value: string) => {
    if (!effectiveActiveItem) return;
    onChange(
      items.map((item) =>
        item.id === effectiveActiveItem.id ? { ...item, [field]: value } : item,
      ),
    );
  };

  const namedChips = items.filter((item) => item.name.trim().length > 0);
  const posologyPreview = effectiveActiveItem ? formatPosologySummary(effectiveActiveItem) : "";

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      {/* Multi-drug chips */}
      {namedChips.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0369A1]">
            {copy.selectedTitle} ({namedChips.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {namedChips.map((chip) => {
              const isSelected = chip.id === effectiveActiveItem?.id;
              return (
                <div
                  key={chip.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    isSelected
                      ? "border-[#0EA5E9] bg-[#0EA5E9] text-white"
                      : "border-sky-200 bg-sky-50 text-[#0369A1] hover:border-[#0EA5E9]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(chip.id)}
                    className="max-w-[180px] truncate text-left"
                  >
                    {chip.name}
                    {chip.dosage ? ` · ${chip.dosage}` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveChip(chip.id)}
                    aria-label={`Remover ${chip.name}`}
                    className={`rounded-full p-0.5 transition ${
                      isSelected ? "hover:bg-white/20" : "hover:bg-sky-100"
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Live fuzzy autocomplete input */}
      <div className="relative">
        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
          {copy.searchLabel} <span className="text-red-500">*</span>
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0EA5E9]" />
            <input
              type="text"
              value={query}
              onFocus={(e) => {
                setDropdownOpen(true);
                scrollFieldIntoView(e.currentTarget);
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query.trim()) {
                  e.preventDefault();
                  const topSuggestion = suggestions[0];
                  if (topSuggestion) {
                    handleSelectOption(topSuggestion.option);
                  } else {
                    upsertDrugChip(query);
                  }
                }
              }}
              placeholder={copy.searchPlaceholder}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setDropdownOpen(false);
                }}
                aria-label={copy.clearSearchAria}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {query.trim().length >= 2 && (
            <button
              type="button"
              onClick={() => upsertDrugChip(query)}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-[#0EA5E9] px-3.5 text-xs font-semibold text-white transition hover:bg-[#0284C7]"
            >
              <Plus className="h-4 w-4" />
              {copy.addCustom}
            </button>
          )}
        </div>

        {dropdownOpen && suggestions.length > 0 && (
          <div className="mt-1.5 overflow-hidden rounded-xl border border-sky-200 bg-white shadow-sm">
            {suggestions.map((match) => (
              <button
                key={match.option.name}
                type="button"
                onClick={() => handleSelectOption(match.option)}
                className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 text-left text-sm transition last:border-b-0 hover:bg-sky-50"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-slate-900">
                    {match.option.name}
                  </span>
                  <span
                    className={`block truncate text-[11px] font-medium ${
                      match.matchKind === "brand" ? "text-slate-500" : "text-[#0284C7]"
                    }`}
                  >
                    {match.matchKind === "brand" && match.matchedBrand
                      ? `${copy.brandPrefix}: ${match.matchedBrand}`
                      : copy.genericBadge}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-[#0369A1]">
                  {match.option.defaultDosage}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Posology builder for active drug */}
      {effectiveActiveItem && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          {posologyPreview && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs text-slate-800">
              <span className="font-semibold text-[#0369A1]">{copy.summary}: </span>
              {effectiveActiveItem.name ? `${effectiveActiveItem.name} — ` : ""}
              {posologyPreview}
            </div>
          )}

          {/* Dose */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">{copy.dosage}</label>
            <input
              type="text"
              value={effectiveActiveItem.dosage}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => updateActiveField("dosage", e.target.value)}
              placeholder={copy.dosagePlaceholder}
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
            <div className="flex flex-wrap gap-1.5">
              {DOSAGE_PRESETS.map((preset) => {
                const selected = effectiveActiveItem.dosage.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => updateActiveField("dosage", preset)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? "border-[#0EA5E9] bg-sky-50 text-[#0369A1]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-[#0EA5E9]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-[#0EA5E9]" />}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Frequency */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">{copy.frequency}</label>
            <input
              type="text"
              value={effectiveActiveItem.frequency}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => updateActiveField("frequency", e.target.value)}
              placeholder={copy.frequencyPlaceholder}
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
            <div className="flex flex-wrap gap-1.5">
              {FREQUENCY_PRESETS[locale].map((preset) => {
                const selected = effectiveActiveItem.frequency.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => updateActiveField("frequency", preset)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? "border-[#0EA5E9] bg-sky-50 text-[#0369A1]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-[#0EA5E9]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-[#0EA5E9]" />}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duration */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">{copy.duration}</label>
            <input
              type="text"
              value={effectiveActiveItem.duration}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => updateActiveField("duration", e.target.value)}
              placeholder={copy.durationPlaceholder}
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS[locale].map((preset) => {
                const selected = effectiveActiveItem.duration.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => updateActiveField("duration", preset)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? "border-[#0EA5E9] bg-sky-50 text-[#0369A1]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-[#0EA5E9]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-[#0EA5E9]" />}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recommendations */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">{copy.recommendations}</label>
            <textarea
              value={effectiveActiveItem.instructions}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => updateActiveField("instructions", e.target.value)}
              placeholder={copy.recommendationsPlaceholder}
              rows={2}
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
            <div className="flex flex-wrap gap-1.5">
              {RECOMMENDATION_PRESETS[locale].map((chip) => {
                const selected = hasRecommendation(effectiveActiveItem.instructions, chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      updateActiveField(
                        "instructions",
                        toggleRecommendation(effectiveActiveItem.instructions, chip),
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? "border-[#0EA5E9] bg-sky-50 text-[#0369A1]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-[#0EA5E9]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-[#0EA5E9]" />}
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
