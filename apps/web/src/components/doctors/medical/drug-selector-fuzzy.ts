import {
  DRUG_CATALOG,
  normalizeDrugLabel,
  normalizeDrugText,
  searchDrugMatches as searchCatalog,
  type DrugCatalogOption,
  type DrugSearchMatch,
} from "../../../../../../supabase/functions/_shared/medication-search";

export {
  damerauLevenshtein,
  normalizeDrugText,
  type DrugCatalogOption,
  type DrugSearchMatch,
  type DrugSearchMatchKind,
} from "../../../../../../supabase/functions/_shared/medication-search";

export const WEB_DRUG_CATALOG: DrugCatalogOption[] = DRUG_CATALOG;

export interface DrugChipItem {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export const DOSAGE_PRESETS = ["500 mg", "1 g", "10 mg", "20 mg", "50 mg", "1 comp"] as const;

export const FREQUENCY_PRESETS = {
  es: ["Cada 8 horas", "Cada 12 horas", "Cada 24 horas", "Cada 6 horas", "Con la cena"],
  pt: ["A cada 8 horas", "A cada 12 horas", "1x ao dia", "A cada 6 horas", "Após o jantar"],
} as const;

export const DURATION_PRESETS = {
  es: ["5 días", "7 días", "10 días", "14 días", "30 días"],
  pt: ["5 dias", "7 dias", "10 dias", "14 dias", "30 dias"],
} as const;

export const RECOMMENDATION_PRESETS = {
  es: ["Con comidas", "En ayunas", "Con abundante agua", "Antes de dormir", "Evitar alcohol"],
  pt: ["Com alimentos", "Em jejum", "Com bastante água", "Antes de dormir", "Evitar álcool"],
} as const;

// The patient record can contain free text or a structured Allergy. Use
// whole labels only: edit distance must never decide a clinical equivalence.
function exclusionLabels(records: readonly unknown[]): string[] {
  const values: readonly unknown[] = Array.isArray(records) ? records : [records];
  return values.map((record) => {
    const value = record && typeof record === "object" && "allergen" in record
      ? record.allergen
      : record;
    return typeof value === "string" ? normalizeDrugLabel(value) : "";
  }).filter(Boolean);
}

function containsLabel(text: string, label: string): boolean {
  return !!label && (" " + text + " ").includes(" " + label + " ");
}

function aliasesOf(option: DrugCatalogOption) {
  return [option.name, option.medicationId ?? "", ...(option.altNames ?? []), ...(option.brandNames ?? [])]
    .map(normalizeDrugLabel).filter(Boolean);
}

function excludedDrugLabels(records: readonly unknown[], catalog: readonly DrugCatalogOption[]) {
  const labels = exclusionLabels(records);
  if (!labels.length) return [];
  const ingredients = new Set(labels);
  const matchesRecord = (label: string) => labels.some((record) => containsLabel(record, label));
  for (const option of catalog) {
    const wholeDrug = aliasesOf(option).some(matchesRecord);
    // Only split explicit combinations. A multi-word ingredient is one label.
    for (const name of [option.name, ...(option.altNames ?? [])]) {
      for (const part of name.split(/[+/]/).map(normalizeDrugLabel)) {
        if (wholeDrug || matchesRecord(part)) {
          ingredients.add(part);
          ingredients.add(normalizeDrugLabel(option.name));
        }
      }
    }
  }
  // Exclude every brand containing a named ingredient, including combinations.
  // An allergy to just one component does not exclude the other one on its own.
  const components = Array.from(ingredients);
  const aliases = catalog.flatMap((option) =>
    components.some((part) => containsLabel(normalizeDrugLabel(option.name), part)) ? aliasesOf(option) : [],
  );
  return [...components, ...aliases];
}

export function drugSearchState(
  rawQuery: string,
  catalog: readonly DrugCatalogOption[] = WEB_DRUG_CATALOG,
  limit = 6,
  contraindications: readonly unknown[] = [],
) {
  const query = normalizeDrugLabel(rawQuery);
  const excluded = excludedDrugLabels(contraindications, catalog);
  const isExcluded = (label: string) => excluded.some((ingredient) => containsLabel(label, ingredient));
  const hits = searchCatalog(rawQuery, catalog, catalog.length);
  const allowed = hits.filter(({ option }) => !isExcluded(normalizeDrugLabel(option.name)));
  // Do not turn an excluded exact hit into another drug or a free-text entry.
  const blocked = isExcluded(query) || (hits.length > 0 && !allowed.length);
  const matches = blocked ? [] : allowed.slice(0, Math.max(0, limit));
  const exact = hits.length === 1 && matches[0]?.quality === "exact" ? matches[0] : null;
  const canAddCustom = !blocked && !hits.length && query.length >= 2 && query.length <= 160;
  return { matches, blocked, exact, canAddCustom };
}

export function selectionDosage(match: DrugSearchMatch): string {
  // A brand can represent several strengths. A spelling correction also
  // requires the prescriber to confirm the dose independently.
  return match.matchKind === "generic" && match.quality === "exact" ? match.option.defaultDosage : "";
}

export function searchDrugMatches(
  rawQuery: string,
  catalog: readonly DrugCatalogOption[] = WEB_DRUG_CATALOG,
  limit = 6,
  contraindications: readonly unknown[] = [],
) {
  return drugSearchState(rawQuery, catalog, limit, contraindications).matches;
}

export function searchDrugSuggestions(
  rawQuery: string,
  catalog: readonly DrugCatalogOption[] = WEB_DRUG_CATALOG,
  limit = 6,
  contraindications: readonly unknown[] = [],
): DrugCatalogOption[] {
  return searchDrugMatches(rawQuery, catalog, limit, contraindications).map((match) => match.option);
}

export function hasRecommendation(currentInstructions: string, chip: string): boolean {
  const target = normalizeDrugText(chip);
  if (!target || !currentInstructions.trim()) return false;
  return currentInstructions
    .split(/\s*[·;\n]\s*/)
    .some((part) => normalizeDrugText(part) === target);
}

export function toggleRecommendation(currentInstructions: string, chip: string): string {
  const clean = chip.trim();
  if (!clean) return currentInstructions;
  const target = normalizeDrugText(clean);
  const parts = currentInstructions
    .split(/\s*[·;\n]\s*/)
    .map((part) => part.trim())
    .filter(Boolean);

  const idx = parts.findIndex((part) => normalizeDrugText(part) === target);
  if (idx >= 0) {
    parts.splice(idx, 1);
  } else {
    parts.push(clean);
  }
  return parts.join(" · ");
}

export function formatPosologySummary(item: {
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}): string {
  return [item.dosage, item.frequency, item.duration, item.instructions]
    .map((v) => v.trim())
    .filter(Boolean)
    .join(" · ");
}
