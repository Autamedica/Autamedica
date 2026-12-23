"use client";

import { useId, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { motionDistance } from "@autamedica/ui";
import { Check, Plus, Search, X } from "lucide-react";
import {
  MotionStatePanel,
  getMotionTransition,
  useEffectiveReducedMotion,
} from "@/components/ui/motion/MotionPrimitives";
import {
  DOSAGE_PRESETS,
  DURATION_PRESETS,
  FREQUENCY_PRESETS,
  RECOMMENDATION_PRESETS,
  formatPosologySummary,
  hasRecommendation,
  drugSearchState,
  selectionDosage,
  toggleRecommendation,
  type DrugSearchMatch,
  type DrugChipItem,
} from "./drug-selector-fuzzy";

interface DrugSelectorBuilderProps {
  items: DrugChipItem[];
  onChange: (items: DrugChipItem[]) => void;
  locale?: "es" | "pt";
  allowMultiple?: boolean;
  contraindications?: readonly unknown[] | null;
  loadingHistory?: boolean;
}

const COPY = {
  es: {
    searchLabel: "Fármaco",
    searchPlaceholder: "Buscar por principio activo o marca (ej: amoxicilina, tafirol…)",
    clearSearchAria: "Limpiar búsqueda",
    genericBadge: "Principio activo",
    brandPrefix: "Marca",
    chooseMatch: "Elegí el principio activo de la lista.",
    approximate: "Coincidencia aproximada",
    blocked: "Revisá las alergias y contraindicaciones registradas.",
    checkingHistory: "Consultando antecedentes…",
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
    chooseMatch: "Selecione o princípio ativo na lista.",
    approximate: "Correspondência aproximada",
    blocked: "Verifique as alergias e contraindicações registradas.",
    checkingHistory: "Consultando histórico…",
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
  contraindications,
  loadingHistory = false,
}: DrugSelectorBuilderProps) {
  const copy = COPY[locale];
  const inputId = useId();
  const reducedMotion = useEffectiveReducedMotion();
  const [query, setQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null);

  const { matches: suggestions, exact, blocked, canAddCustom } = useMemo(
    () => drugSearchState(query, undefined, 6, contraindications ?? []),
    [query, contraindications],
  );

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
        dosage: defaultDosage,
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

  const handleSelectOption = (match: DrugSearchMatch) => {
    upsertDrugChip(match.option.name, selectionDosage(match));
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
    <div className="space-y-3 rounded-2xl border border-[var(--au-border)] bg-[var(--au-bg)] p-4 shadow-sm">
      {/* Multi-drug chips */}
      {namedChips.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--au-accent-text)]">
            {copy.selectedTitle} ({namedChips.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {namedChips.map((chip) => {
              const isSelected = chip.id === effectiveActiveItem?.id;
              return (
                <div
                  key={chip.id}
                  className={`au-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors motion-reduce:transition-none ${
                    isSelected
                      ? "border-[var(--au-accent)] bg-[var(--au-accent)] text-white shadow-sm"
                      : "border-[var(--au-info-border)] bg-[var(--au-info-surface)] text-[var(--au-accent-text)] hover:border-[var(--au-accent)] hover:bg-[var(--au-surface-hover)]"
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setActiveId(chip.id)}
                    className="max-w-[180px] truncate rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                  >
                    {chip.name}
                    {chip.dosage ? ` · ${chip.dosage}` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveChip(chip.id)}
                    aria-label={`Remover ${chip.name}`}
                    className={`rounded-full p-0.5 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      isSelected ? "hover:bg-white/20" : "hover:bg-[var(--au-surface-hover)]"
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
        <label htmlFor={inputId} className="mb-1.5 block text-xs font-semibold text-[var(--au-text-secondary)]">
          {copy.searchLabel} <span className="text-[var(--au-danger-text)]">*</span>
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--au-accent)]" />
            <input
              id={inputId}
              type="text"
              autoComplete="off"
              spellCheck={false}
              maxLength={160}
              disabled={loadingHistory}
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
                if (e.key === "Escape") setDropdownOpen(false);
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (exact) handleSelectOption(exact);
                  else setDropdownOpen(true);
                }
              }}
              placeholder={copy.searchPlaceholder}
              className="min-h-[44px] w-full rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] pl-9 pr-8 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setDropdownOpen(false);
                }}
                aria-label={copy.clearSearchAria}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--au-surface-hover)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {!loadingHistory && (canAddCustom || exact) && (
            <button
              type="button"
              onClick={() => exact ? handleSelectOption(exact) : upsertDrugChip(query)}
              className="au-press inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-[var(--au-accent)] px-3.5 text-xs font-semibold text-white shadow-sm transition-colors motion-reduce:transition-none hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
            >
              <Plus className="h-4 w-4" />
              {copy.addCustom}
            </button>
          )}
        </div>

        {loadingHistory ? (
          <p role="status" className="mt-2 text-xs text-sky-700">{copy.checkingHistory}</p>
        ) : dropdownOpen && blocked ? (
          <p role="alert" className="mt-2 text-xs text-[var(--au-danger-text)]">{copy.blocked}</p>
        ) : dropdownOpen && suggestions.length > 0 && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: -motionDistance.subtle }}
            animate={{ opacity: 1, y: 0 }}
            transition={getMotionTransition("micro", reducedMotion)}
            data-motion-reduced={reducedMotion ? "true" : "false"}
            className="mt-1.5 overflow-hidden rounded-xl border border-[var(--au-info-border)] bg-[var(--au-bg)] shadow-[var(--shadow-glow)]"
          >
            {!exact && (
              <p role="status" className="bg-sky-50 px-3 py-2 text-xs text-sky-700">{copy.chooseMatch}</p>
            )}
            {suggestions.map((match) => (
              <button
                key={match.option.name}
                type="button"
                onClick={() => handleSelectOption(match)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 border-b border-[var(--au-border)] px-3 py-2.5 text-left text-sm transition-colors motion-reduce:transition-none last:border-b-0 hover:bg-[var(--au-surface-hover)] focus-visible:bg-[var(--au-surface-hover)] focus-visible:outline-none"
              >
                <span className="min-w-0">
                  <span className="block break-words font-semibold text-[var(--au-text-primary)]">
                    {match.option.name}
                  </span>
                  <span
                    className={`block truncate text-[11px] font-medium ${
                      match.matchKind === "brand"
                        ? "text-[var(--au-text-muted)]"
                        : "text-[var(--au-accent-text)]"
                    }`}
                  >
                    {match.matchKind === "brand" && match.matchedBrand
                      ? `${copy.brandPrefix}: ${match.matchedBrand}`
                      : copy.genericBadge}
                    {match.quality === "fuzzy" && ` · ${copy.approximate}`}
                  </span>
                </span>
                {selectionDosage(match) && (
                  <span className="shrink-0 rounded-full border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--au-accent-text)]">
                    {selectionDosage(match)}
                  </span>
                )}
              </button>
            ))}
          </motion.div>
        )}
      </div>

      {/* Posology builder for active drug */}
      {effectiveActiveItem && (
        <MotionStatePanel
          stateKey={effectiveActiveItem.id}
          className="space-y-3 border-t border-[var(--au-border)] pt-3"
        >
          {posologyPreview && (
            <div className="rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-3 py-2 text-xs text-[var(--au-text-primary)]">
              <span className="font-semibold text-[var(--au-accent-text)]">{copy.summary}: </span>
              {effectiveActiveItem.name ? `${effectiveActiveItem.name} — ` : ""}
              {posologyPreview}
            </div>
          )}

          {/* Dose */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--au-text-secondary)]">{copy.dosage}</label>
            <input
              type="text"
              value={effectiveActiveItem.dosage}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => updateActiveField("dosage", e.target.value)}
              placeholder={copy.dosagePlaceholder}
              className="min-h-[44px] w-full rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
            />
            <div className="flex flex-wrap gap-1.5">
              {DOSAGE_PRESETS.map((preset) => {
                const selected = effectiveActiveItem.dosage.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateActiveField("dosage", preset)}
                    className={`au-press inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      selected
                        ? "border-[var(--au-accent)] bg-[var(--au-info-surface)] text-[var(--au-accent-text)]"
                        : "border-[var(--au-border-strong)] bg-[var(--au-bg)] text-[var(--au-text-secondary)] hover:border-[var(--au-accent)] hover:bg-[var(--au-surface)]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-[var(--au-accent)]" />}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Frequency */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--au-text-secondary)]">{copy.frequency}</label>
            <input
              type="text"
              value={effectiveActiveItem.frequency}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => updateActiveField("frequency", e.target.value)}
              placeholder={copy.frequencyPlaceholder}
              className="min-h-[44px] w-full rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
            />
            <div className="flex flex-wrap gap-1.5">
              {FREQUENCY_PRESETS[locale].map((preset) => {
                const selected = effectiveActiveItem.frequency.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateActiveField("frequency", preset)}
                    className={`au-press inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      selected
                        ? "border-[var(--au-accent)] bg-[var(--au-info-surface)] text-[var(--au-accent-text)]"
                        : "border-[var(--au-border-strong)] bg-[var(--au-bg)] text-[var(--au-text-secondary)] hover:border-[var(--au-accent)] hover:bg-[var(--au-surface)]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-[var(--au-accent)]" />}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duration */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--au-text-secondary)]">{copy.duration}</label>
            <input
              type="text"
              value={effectiveActiveItem.duration}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => updateActiveField("duration", e.target.value)}
              placeholder={copy.durationPlaceholder}
              className="min-h-[44px] w-full rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
            />
            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS[locale].map((preset) => {
                const selected = effectiveActiveItem.duration.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateActiveField("duration", preset)}
                    className={`au-press inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      selected
                        ? "border-[var(--au-accent)] bg-[var(--au-info-surface)] text-[var(--au-accent-text)]"
                        : "border-[var(--au-border-strong)] bg-[var(--au-bg)] text-[var(--au-text-secondary)] hover:border-[var(--au-accent)] hover:bg-[var(--au-surface)]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-[var(--au-accent)]" />}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recommendations */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--au-text-secondary)]">{copy.recommendations}</label>
            <textarea
              value={effectiveActiveItem.instructions}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => updateActiveField("instructions", e.target.value)}
              placeholder={copy.recommendationsPlaceholder}
              rows={2}
              className="w-full resize-none rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-3 py-2 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/20"
            />
            <div className="flex flex-wrap gap-1.5">
              {RECOMMENDATION_PRESETS[locale].map((chip) => {
                const selected = hasRecommendation(effectiveActiveItem.instructions, chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      updateActiveField(
                        "instructions",
                        toggleRecommendation(effectiveActiveItem.instructions, chip),
                      )
                    }
                    className={`au-press inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      selected
                        ? "border-[var(--au-accent)] bg-[var(--au-info-surface)] text-[var(--au-accent-text)]"
                        : "border-[var(--au-border-strong)] bg-[var(--au-bg)] text-[var(--au-text-secondary)] hover:border-[var(--au-accent)] hover:bg-[var(--au-surface)]"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 text-[var(--au-accent)]" />}
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>
        </MotionStatePanel>
      )}
    </div>
  );
}
