"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { motionDistance } from "@autamedica/ui";
import { AlertCircle, BookOpen, Check, Loader2, Plus, Search, ShieldAlert, X } from "lucide-react";

interface FarmalinkArPresentationOption {
  codProducto: string;
  principioActivo: string;
  marca: string | null;
  presentacion: string;
  laboratorio: string | null;
  catalogVersion: string;
  pvpReferencia?: number | null;
}

/**
 * Reference PVP label for AR presentations. Only a finite positive price is
 * shown (list price, no coverage); anything else renders nothing.
 */
export function formatPvpReferencia(value: number | null | undefined): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const formatted = new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
  }).format(value);
  return `PVP referencia ${formatted} · precio de lista sin cobertura`;
}
import {
  MotionStatePanel,
  getMotionTransition,
  useEffectiveReducedMotion,
} from "@/components/ui/motion/MotionPrimitives";
import { getI18n, type Locale } from "@/i18n/index";
import {
  DOSAGE_PRESETS,
  DURATION_PRESETS,
  FREQUENCY_PRESETS,
  RECOMMENDATION_PRESETS,
  VADEMECUM_CATALOG_META,
  countryDrugSearchState,
  findCountryDrugById,
  formatPosologySummary,
  formatSaleConditionLabel,
  hasRecommendation,
  selectionCountryDosage,
  toggleRecommendation,
  type CountryDrugEntry,
  type CountryDrugSearchMatch,
  type DrugChipItem,
  type VademecumCountry,
  type VademecumSaleCondition,
} from "./drug-selector-fuzzy";

interface DrugSelectorBuilderProps {
  items: DrugChipItem[];
  onChange: (items: DrugChipItem[]) => void;
  locale?: Locale;
  country?: VademecumCountry;
  allowMultiple?: boolean;
  contraindications?: readonly unknown[] | null;
  loadingHistory?: boolean;
}

function makeChipId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `drug-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function scrollFieldIntoView(el: HTMLElement | null) {
  if (!el || typeof el.scrollIntoView !== "function") return;
  el.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function isControlledCondition(condition?: VademecumSaleCondition): boolean {
  return condition === "controlled_psychotropic" || condition === "controlled_special";
}

function saleConditionBadgeClasses(condition?: VademecumSaleCondition): string {
  if (isControlledCondition(condition)) {
    return "border-red-200 bg-red-50 text-red-700";
  }
  if (condition === "rx_archived") {
    return "border-sky-300 bg-sky-50 text-[#0284C7]";
  }
  return "border-slate-200 bg-slate-50 text-slate-700";
}

export function DrugSelectorBuilder({
  items,
  onChange,
  locale = "es",
  country = "AR",
  allowMultiple = true,
  contraindications,
  loadingHistory = false,
}: DrugSelectorBuilderProps) {
  const copy = getI18n(locale).dict.doctorPortal.vademecum;
  const catalogMeta = VADEMECUM_CATALOG_META[country];
  const inputId = useId();
  const reducedMotion = useEffectiveReducedMotion();
  const [query, setQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null);
  const [arPresentations, setArPresentations] = useState<FarmalinkArPresentationOption[]>([]);
  const [arPresentationsLoading, setArPresentationsLoading] = useState(false);
  const [arPickerOptions, setArPickerOptions] = useState<FarmalinkArPresentationOption[]>([]);
  const [arPickerLoading, setArPickerLoading] = useState(false);
  const [arPickerRequestedFor, setArPickerRequestedFor] = useState<string | null>(null);

  const { matches: suggestions, exact, blocked, canAddCustom } = useMemo(
    () => countryDrugSearchState(query, country, 6, contraindications ?? []),
    [query, country, contraindications],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (
      country !== "AR"
      || loadingHistory
      || blocked
      || trimmed.length < 2
      || typeof fetch !== "function"
    ) {
      setArPresentations([]);
      setArPresentationsLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setArPresentationsLoading(true);
      void fetch(
        `/api/doctors/prescriptions/ar-presentations?q=${encodeURIComponent(trimmed)}&limit=10`,
        {
          credentials: "include",
          signal: controller.signal,
        },
      )
        .then(async (response) => {
          if (!response.ok) return [];
          const json = (await response.json().catch(() => null)) as
            | { success?: boolean; data?: { items?: FarmalinkArPresentationOption[] } }
            | null;
          return json?.success && Array.isArray(json.data?.items) ? json.data.items : [];
        })
        .then((results) => {
          if (!controller.signal.aborted) {
            setArPresentations(results);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setArPresentations([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setArPresentationsLoading(false);
          }
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, country, loadingHistory, blocked]);

  const effectiveActiveItem =
    items.find((item) => item.id === activeId) ?? items[0] ?? null;

  const activeCatalogEntry = useMemo(
    () => findCountryDrugById(country, effectiveActiveItem?.catalogItemId),
    [country, effectiveActiveItem?.catalogItemId],
  );

  const upsertDrugChip = (
    name: string,
    options?: {
      defaultDosage?: string;
      entry?: CountryDrugEntry;
      isCustomEntry?: boolean;
    },
  ) => {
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

    const entry = options?.entry;
    const defaultDosage = options?.defaultDosage ?? "";
    const isCustomEntry = options?.isCustomEntry ?? !entry;
    const catalogFields: Partial<DrugChipItem> = entry
      ? {
          catalogItemId: entry.catalogId,
          catalogCountry: entry.country,
          catalogVersion: catalogMeta.version,
          saleCondition: entry.saleCondition,
          presentation: defaultDosage ? entry.presentations[0] : undefined,
          atcCode: entry.atcCode,
          isCustomEntry: false,
        }
      : {
          catalogItemId: undefined,
          catalogCountry: country,
          catalogVersion: catalogMeta.version,
          saleCondition: undefined,
          presentation: undefined,
          atcCode: undefined,
          isCustomEntry,
        };

    const firstItem = items[0];
    if (items.length === 1 && firstItem && !firstItem.name.trim()) {
      const updated: DrugChipItem = {
        ...firstItem,
        ...catalogFields,
        name: cleanName,
        dosage: firstItem.dosage || defaultDosage,
      };
      onChange([updated]);
      setActiveId(updated.id);
    } else if (!allowMultiple) {
      const updated: DrugChipItem = {
        id: firstItem?.id ?? makeChipId(),
        ...catalogFields,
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
        ...catalogFields,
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

  const handleSelectMatch = (match: CountryDrugSearchMatch) => {
    upsertDrugChip(match.entry.activeIngredient, {
      defaultDosage: selectionCountryDosage(match),
      entry: match.entry,
      isCustomEntry: false,
    });
  };

  const handleSelectArPresentation = (option: FarmalinkArPresentationOption, targetItemId?: string) => {
    const cleanName = option.principioActivo.trim();
    if (!cleanName) return;

    const arFields: Partial<DrugChipItem> = {
      name: cleanName,
      catalogItemId: `farmalink:${option.codProducto}`,
      catalogCountry: "AR",
      catalogVersion: option.catalogVersion,
      presentation: option.presentacion,
      commercialName: option.marca ?? undefined,
      laboratory: option.laboratorio ?? undefined,
      farmalinkCodProducto: option.codProducto,
      isCustomEntry: false,
    };

    if (targetItemId) {
      onChange(
        items.map((item) =>
          item.id === targetItemId
            ? {
                ...item,
                ...arFields,
                dosage: item.dosage || option.presentacion,
              }
            : item,
        ),
      );
      setActiveId(targetItemId);
      setArPickerOptions([]);
      setArPickerRequestedFor(null);
      return;
    }

    const firstItem = items[0];
    if (items.length === 1 && firstItem && !firstItem.name.trim()) {
      const updated: DrugChipItem = {
        ...firstItem,
        ...arFields,
        dosage: firstItem.dosage || option.presentacion,
      };
      onChange([updated]);
      setActiveId(updated.id);
    } else if (!allowMultiple) {
      const updated: DrugChipItem = {
        id: firstItem?.id ?? makeChipId(),
        name: cleanName,
        dosage: option.presentacion,
        frequency: firstItem?.frequency ?? "",
        duration: firstItem?.duration ?? "",
        instructions: firstItem?.instructions ?? "",
        ...arFields,
      };
      onChange([updated]);
      setActiveId(updated.id);
    } else {
      const created: DrugChipItem = {
        id: makeChipId(),
        name: cleanName,
        dosage: option.presentacion,
        frequency: "",
        duration: "",
        instructions: "",
        ...arFields,
      };
      onChange([...items, created]);
      setActiveId(created.id);
    }
    setQuery("");
    setDropdownOpen(false);
    setArPresentations([]);
  };

  const handleSearchArPresentationsForActive = async () => {
    const searchTerm = effectiveActiveItem?.name.trim() ?? "";
    if (country !== "AR" || searchTerm.length < 2 || typeof fetch !== "function") return;
    setArPickerLoading(true);
    setArPickerRequestedFor(effectiveActiveItem?.id ?? null);
    try {
      const response = await fetch(
        `/api/doctors/prescriptions/ar-presentations?q=${encodeURIComponent(searchTerm)}&limit=15`,
        { credentials: "include" },
      );
      if (!response.ok) {
        setArPickerOptions([]);
        return;
      }
      const json = (await response.json().catch(() => null)) as
        | { success?: boolean; data?: { items?: FarmalinkArPresentationOption[] } }
        | null;
      setArPickerOptions(json?.success && Array.isArray(json.data?.items) ? json.data.items : []);
    } catch {
      setArPickerOptions([]);
    } finally {
      setArPickerLoading(false);
    }
  };

  const handleClearArPresentation = () => {
    if (!effectiveActiveItem) return;
    onChange(
      items.map((item) =>
        item.id === effectiveActiveItem.id
          ? {
              ...item,
              farmalinkCodProducto: undefined,
              commercialName: undefined,
              laboratory: undefined,
              catalogItemId: item.catalogItemId?.startsWith("farmalink:")
                ? undefined
                : item.catalogItemId,
            }
          : item,
      ),
    );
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
      items.map((item) => {
        if (item.id !== effectiveActiveItem.id) return item;
        if (field === "presentation" && item.farmalinkCodProducto && value !== item.presentation) {
          return {
            ...item,
            [field]: value,
            farmalinkCodProducto: undefined,
            catalogItemId: item.catalogItemId?.startsWith("farmalink:")
              ? undefined
              : item.catalogItemId,
          };
        }
        return { ...item, [field]: value };
      }),
    );
  };

  const namedChips = items.filter((item) => item.name.trim().length > 0);
  const posologyPreview = effectiveActiveItem ? formatPosologySummary(effectiveActiveItem) : "";
  const searchPlaceholder =
    country === "BR" ? copy.searchPlaceholderBr : copy.searchPlaceholderAr;
  const countryCatalogBadge =
    country === "BR" ? copy.catalogBadgeBr : copy.catalogBadgeAr;

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--au-border)] bg-[var(--au-bg)] p-4 shadow-sm">
      {/* Country catalog provenance strip */}
      <div
        data-testid="vademecum-catalog-meta"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] text-slate-700"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#0284C7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <BookOpen className="h-3 w-3" />
            {countryCatalogBadge}
          </span>
          <span className="font-medium text-slate-800">{catalogMeta.source}</span>
          <span aria-hidden="true" className="text-slate-400">·</span>
          <span>
            {copy.versionLabel}: <strong>{catalogMeta.version}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-400">·</span>
          <span>
            {copy.effectiveDateLabel}: {catalogMeta.effectiveDate}
          </span>
        </div>
        <span className="text-[10px] text-slate-500">{copy.jurisdictionLockNote}</span>
      </div>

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
                    className="max-w-[200px] truncate rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                  >
                    {chip.name}
                    {chip.dosage ? ` · ${chip.dosage}` : ""}
                  </button>
                  {chip.isCustomEntry && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        isSelected ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {copy.freeTextBadge}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveChip(chip.id)}
                    aria-label={`${copy.removeDrugPrefix} ${chip.name}`}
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

      {/* Live country-scoped fuzzy autocomplete input */}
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
                  if (exact) handleSelectMatch(exact);
                  else setDropdownOpen(true);
                }
              }}
              placeholder={searchPlaceholder}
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
              onClick={() =>
                exact
                  ? handleSelectMatch(exact)
                  : upsertDrugChip(query, { isCustomEntry: true })
              }
              className={
                exact
                  ? "au-press inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-[var(--au-accent)] px-3.5 text-xs font-semibold text-white shadow-sm transition-colors motion-reduce:transition-none hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
                  : "au-press inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-sky-300 bg-white px-3.5 text-xs font-semibold text-[#0284C7] shadow-sm transition-colors motion-reduce:transition-none hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
              }
            >
              <Plus className="h-4 w-4" />
              {exact ? copy.addButton : copy.freeTextAddButton}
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
              <p role="status" className="bg-sky-50 px-3 py-2 text-xs text-sky-700">
                {copy.chooseMatch}
              </p>
            )}
            {suggestions.map((match) => {
              const saleLabel = formatSaleConditionLabel(
                match.entry.saleCondition,
                match.entry.country,
                locale,
              );
              const suggestedDosage = selectionCountryDosage(match);
              return (
                <button
                  key={match.entry.catalogId}
                  type="button"
                  onClick={() => handleSelectMatch(match)}
                  className="flex min-h-[52px] w-full flex-col gap-1 border-b border-[var(--au-border)] px-3 py-2.5 text-left text-sm transition-colors motion-reduce:transition-none last:border-b-0 hover:bg-[var(--au-surface-hover)] focus-visible:bg-[var(--au-surface-hover)] focus-visible:outline-none"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="break-words font-semibold text-[var(--au-text-primary)]">
                          {match.entry.activeIngredient}
                        </span>
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-[#0284C7]">
                          {match.entry.country}
                        </span>
                        {match.entry.isControlled && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                            <ShieldAlert className="h-3 w-3" />
                            {copy.controlledBadge}
                          </span>
                        )}
                      </span>
                      <span
                        className={`mt-0.5 block truncate text-[11px] font-medium ${
                          match.matchKind === "brand"
                            ? "text-[var(--au-text-secondary)]"
                            : "text-[var(--au-accent-text)]"
                        }`}
                      >
                        {match.matchKind === "brand" && match.matchedBrand
                          ? `${copy.brandPrefix} (${match.entry.country}): ${match.matchedBrand}`
                          : copy.genericBadge}
                        {match.quality === "fuzzy" && ` · ${copy.approximate}`}
                        {match.entry.presentations[0] ? ` · ${match.entry.presentations[0]}` : ""}
                      </span>
                    </span>
                    {suggestedDosage && (
                      <span className="shrink-0 rounded-full border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--au-accent-text)]">
                        {suggestedDosage}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${saleConditionBadgeClasses(match.entry.saleCondition)}`}
                    >
                      {saleLabel}
                    </span>
                    <span className="text-slate-400">ATC {match.entry.atcCode}</span>
                  </div>
                </button>
              );
            })}
          </motion.div>
        )}

        {!loadingHistory && !blocked && dropdownOpen && country === "AR" && (arPresentationsLoading || arPresentations.length > 0) && (
          <div
            data-testid="farmalink-ar-presentations-dropdown"
            className="mt-1.5 overflow-hidden rounded-xl border border-sky-200 bg-white shadow-sm"
          >
            <div className="flex items-center justify-between bg-sky-50 px-3 py-1.5 text-[11px] font-semibold text-[#0284C7]">
              <span>Presentaciones AR oficiales (Farmalink)</span>
              {arPresentationsLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0EA5E9]" />}
            </div>
            {arPresentations.map((option) => (
              <button
                key={option.codProducto}
                type="button"
                onClick={() => handleSelectArPresentation(option)}
                className="flex min-h-[48px] w-full items-center justify-between gap-2 border-t border-sky-100 px-3 py-2 text-left text-xs transition-colors hover:bg-sky-50/70 focus-visible:bg-sky-50 focus-visible:outline-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">
                    {option.principioActivo}
                    {option.marca ? ` · ${option.marca}` : ""}
                  </span>
                  <span className="block truncate text-[11px] text-slate-600">
                    {option.presentacion}
                    {option.laboratorio ? ` · ${option.laboratorio}` : ""}
                  </span>
                  {formatPvpReferencia(option.pvpReferencia) && (
                    <span className="block truncate text-[11px] font-medium text-[#0284C7]">
                      {formatPvpReferencia(option.pvpReferencia)}
                    </span>
                  )}
                </span>
                <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-[#0284C7]">
                  Cód. {option.codProducto}
                </span>
              </button>
            ))}
          </div>
        )}

        {!loadingHistory && !blocked && dropdownOpen && query.trim().length >= 2 && suggestions.length === 0 && !arPresentationsLoading && arPresentations.length === 0 && (
          <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
            {copy.noCatalogMatches}
          </div>
        )}
      </div>

      {/* Posology builder for active drug */}
      {effectiveActiveItem && (
        <MotionStatePanel
          stateKey={effectiveActiveItem.id}
          className="space-y-3 border-t border-[var(--au-border)] pt-3"
        >
          {/* Free-text exception warning */}
          {effectiveActiveItem.isCustomEntry && effectiveActiveItem.name.trim() && (
            <div
              role="status"
              data-testid="vademecum-freetext-exception"
              className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-slate-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#0284C7]" />
              <span>{copy.freeTextWarning}</span>
            </div>
          )}

          {/* Controlled sale condition banner */}
          {effectiveActiveItem.saleCondition && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${saleConditionBadgeClasses(effectiveActiveItem.saleCondition)}`}
              >
                {isControlledCondition(effectiveActiveItem.saleCondition) && (
                  <ShieldAlert className="h-3.5 w-3.5" />
                )}
                {formatSaleConditionLabel(
                  effectiveActiveItem.saleCondition,
                  effectiveActiveItem.catalogCountry ?? country,
                  locale,
                )}
              </span>
              {effectiveActiveItem.catalogItemId && (
                <span className="text-[11px] text-slate-500">
                  {effectiveActiveItem.catalogItemId}
                  {effectiveActiveItem.atcCode ? ` · ATC ${effectiveActiveItem.atcCode}` : ""}
                </span>
              )}
            </div>
          )}

          {isControlledCondition(effectiveActiveItem.saleCondition) && (
            <div
              role="status"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {copy.controlledWarning}
            </div>
          )}

          {posologyPreview && (
            <div className="rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-3 py-2 text-xs text-[var(--au-text-primary)]">
              <span className="font-semibold text-[var(--au-accent-text)]">{copy.summary}: </span>
              {effectiveActiveItem.name ? `${effectiveActiveItem.name} — ` : ""}
              {posologyPreview}
            </div>
          )}

          {/* Server-side Farmalink AR presentation binding for active drug */}
          {country === "AR" && effectiveActiveItem.name.trim().length >= 2 && (
            <div
              data-testid="farmalink-ar-presentation-panel"
              className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3 text-xs"
            >
              {effectiveActiveItem.farmalinkCodProducto ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0284C7] px-2 py-0.5 text-[10px] font-bold text-white">
                      Farmalink AR · Cód. {effectiveActiveItem.farmalinkCodProducto}
                    </span>
                    <p className="mt-1 font-medium text-slate-800">
                      {effectiveActiveItem.presentation}
                      {effectiveActiveItem.commercialName ? ` · ${effectiveActiveItem.commercialName}` : ""}
                      {effectiveActiveItem.laboratory ? ` (${effectiveActiveItem.laboratory})` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearArPresentation}
                    className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] transition hover:bg-sky-50"
                  >
                    Cambiar presentación
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-700">
                      Seleccioná una presentación oficial AR (Farmalink) para emitir con código válido.
                    </span>
                    <button
                      type="button"
                      disabled={arPickerLoading}
                      onClick={() => void handleSearchArPresentationsForActive()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#0284C7] disabled:opacity-60"
                    >
                      {arPickerLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Search className="h-3.5 w-3.5" />
                      )}
                      Buscar presentación AR
                    </button>
                  </div>
                  {arPickerRequestedFor === effectiveActiveItem.id && !arPickerLoading && arPickerOptions.length === 0 && (
                    <p className="text-[11px] text-slate-600">
                      Sin presentaciones AR coincidentes en el catálogo servidor.
                    </p>
                  )}
                  {arPickerRequestedFor === effectiveActiveItem.id && arPickerOptions.length > 0 && (
                    <div className="max-h-48 overflow-y-auto rounded-lg border border-sky-200 bg-white">
                      {arPickerOptions.map((option) => (
                        <button
                          key={option.codProducto}
                          type="button"
                          onClick={() => handleSelectArPresentation(option, effectiveActiveItem.id)}
                          className="flex w-full items-center justify-between gap-2 border-b border-sky-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-sky-50"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-slate-900">
                              {option.principioActivo}
                              {option.marca ? ` · ${option.marca}` : ""}
                            </span>
                            <span className="block truncate text-[11px] text-slate-600">
                              {option.presentacion}
                              {option.laboratorio ? ` · ${option.laboratorio}` : ""}
                            </span>
                            {formatPvpReferencia(option.pvpReferencia) && (
                              <span className="block truncate text-[11px] font-medium text-[#0284C7]">
                                {formatPvpReferencia(option.pvpReferencia)}
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-[#0284C7]">
                            Cód. {option.codProducto}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Local presentations selector when matched in country catalog */}
          {activeCatalogEntry && activeCatalogEntry.presentations.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--au-text-secondary)]">
                {copy.presentationsTitle} ({activeCatalogEntry.country})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activeCatalogEntry.presentations.map((pres) => {
                  const selected = effectiveActiveItem.presentation === pres;
                  return (
                    <button
                      key={pres}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateActiveField("presentation", pres)}
                      className={`au-press inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                        selected
                          ? "border-[var(--au-accent)] bg-[var(--au-info-surface)] text-[var(--au-accent-text)]"
                          : "border-[var(--au-border-strong)] bg-[var(--au-bg)] text-[var(--au-text-secondary)] hover:border-[var(--au-accent)] hover:bg-[var(--au-surface)]"
                      }`}
                    >
                      {selected && <Check className="h-3 w-3 text-[var(--au-accent)]" />}
                      {pres}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Dose */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--au-text-secondary)]">
              {copy.dosage}
            </label>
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
                const selected =
                  effectiveActiveItem.dosage.trim().toLowerCase() === preset.toLowerCase();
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
            <label className="block text-xs font-semibold text-[var(--au-text-secondary)]">
              {copy.frequency}
            </label>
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
                const selected =
                  effectiveActiveItem.frequency.trim().toLowerCase() === preset.toLowerCase();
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
            <label className="block text-xs font-semibold text-[var(--au-text-secondary)]">
              {copy.duration}
            </label>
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
                const selected =
                  effectiveActiveItem.duration.trim().toLowerCase() === preset.toLowerCase();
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
            <label className="block text-xs font-semibold text-[var(--au-text-secondary)]">
              {copy.recommendations}
            </label>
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
