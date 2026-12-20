export interface DrugCatalogOption {
  name: string;
  defaultDosage: string;
  altNames?: string[];
  brandNames?: string[];
}

export type DrugSearchMatchKind = "generic" | "brand";

export interface DrugSearchMatch {
  option: DrugCatalogOption;
  matchKind: DrugSearchMatchKind;
  matchedBrand?: string;
}

export interface DrugChipItem {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export const WEB_DRUG_CATALOG: DrugCatalogOption[] = [
  { name: "Amoxicilina", defaultDosage: "500 mg", altNames: ["amox"], brandNames: ["Amoxidal", "Optamox"] },
  { name: "Amoxicilina + Ácido Clavulánico", defaultDosage: "875/125 mg", altNames: ["amoxicilina clavulanato"], brandNames: ["Optamox Duo", "Augmentin"] },
  { name: "Ibuprofeno", defaultDosage: "400 mg", brandNames: ["Actron", "Ibupirac"] },
  { name: "Paracetamol", defaultDosage: "500 mg", altNames: ["acetaminofeno"], brandNames: ["Tafirol", "Tylenol"] },
  { name: "Dipirona", defaultDosage: "500 mg", altNames: ["metamizol"], brandNames: ["Novalgina"] },
  { name: "Omeprazol", defaultDosage: "20 mg", brandNames: ["Losec", "Ulcozol"] },
  { name: "Pantoprazol", defaultDosage: "40 mg", brandNames: ["Pantop", "Prazolem"] },
  { name: "Losartán", defaultDosage: "50 mg", altNames: ["losartana"], brandNames: ["Losacor", "Cozaar"] },
  { name: "Enalapril", defaultDosage: "10 mg", brandNames: ["Lotrial", "Renitec"] },
  { name: "Amlodipino", defaultDosage: "5 mg", altNames: ["anlodipino"], brandNames: ["Amloc", "Norvasc"] },
  { name: "Metformina", defaultDosage: "850 mg", brandNames: ["Glucophage", "Dbi"] },
  { name: "Levotiroxina", defaultDosage: "50 mcg", brandNames: ["T4 Montpellier", "Euthyrox"] },
  { name: "Atorvastatina", defaultDosage: "20 mg", brandNames: ["Lipitor", "Lipifen"] },
  { name: "Rosuvastatina", defaultDosage: "10 mg", brandNames: ["Crestor", "Rosuvas"] },
  { name: "Loratadina", defaultDosage: "10 mg", brandNames: ["Clarityne", "Lertamine"] },
  { name: "Cetirizina", defaultDosage: "10 mg", brandNames: ["Zyrtec", "Alernix"] },
  { name: "Azitromicina", defaultDosage: "500 mg", brandNames: ["Zitromax", "Azitral"] },
  { name: "Ciprofloxacino", defaultDosage: "500 mg", brandNames: ["Ciriax", "Cipro"] },
  { name: "Cefalexina", defaultDosage: "500 mg", brandNames: ["Keflex", "Septilisin"] },
  { name: "Salbutamol", defaultDosage: "100 mcg", brandNames: ["Ventolin"] },
  { name: "Diclofenaco", defaultDosage: "50 mg", altNames: ["diclofenac"], brandNames: ["Voltaren", "Dioxaflex"] },
  { name: "Naproxeno", defaultDosage: "500 mg", brandNames: ["Naprux", "Flanax"] },
  { name: "Prednisona", defaultDosage: "20 mg", brandNames: ["Deltisona", "Meticorten"] },
  { name: "Dexametasona", defaultDosage: "4 mg", brandNames: ["Decadron"] },
  { name: "Furosemida", defaultDosage: "40 mg", brandNames: ["Lasix"] },
  { name: "Hidroclorotiazida", defaultDosage: "25 mg", brandNames: ["Diurex"] },
  { name: "Clonazepam", defaultDosage: "0.5 mg", brandNames: ["Rivotril"] },
  { name: "Sertralina", defaultDosage: "50 mg", brandNames: ["Zoloft", "Atenix"] },
];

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

export function normalizeDrugText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function damerauLevenshtein(source: string, target: string, maxDist = 3): number {
  if (source === target) return 0;
  const m = source.length;
  const n = target.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (m === 0) return n;
  if (n === 0) return m;

  const cols = n + 1;
  const dp = new Int32Array((m + 1) * cols);
  for (let i = 0; i <= m; i++) dp[i * cols] = i;
  for (let j = 0; j <= n; j++) dp[j] = j;

  for (let i = 1; i <= m; i++) {
    let rowMin = Number.MAX_SAFE_INTEGER;
    for (let j = 1; j <= n; j++) {
      const cost = source[i - 1] === target[j - 1] ? 0 : 1;
      let val = Math.min(
        (dp[(i - 1) * cols + j] ?? 0) + 1,
        (dp[i * cols + (j - 1)] ?? 0) + 1,
        (dp[(i - 1) * cols + (j - 1)] ?? 0) + cost,
      );
      if (i > 1 && j > 1 && source[i - 1] === target[j - 2] && source[i - 2] === target[j - 1]) {
        val = Math.min(val, (dp[(i - 2) * cols + (j - 2)] ?? 0) + 1);
      }
      dp[i * cols + j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return dp[m * cols + n] ?? maxDist + 1;
}

function scoreSingleLabel(query: string, rawCandidate: string): number {
  const candidate = normalizeDrugText(rawCandidate);
  if (!query || !candidate) return Number.MAX_SAFE_INTEGER;
  if (candidate === query) return 0;
  if (candidate.startsWith(query)) return 1;

  const tokens = candidate.split(" ").filter(Boolean);
  if (tokens.some((token) => token.startsWith(query))) return 2;
  if (candidate.includes(query)) return 3;

  const primary = query.split(" ")[0] ?? query;
  const maxEdits = primary.length >= 6 ? 2 : primary.length >= 3 ? 1 : 0;
  if (maxEdits === 0) return Number.MAX_SAFE_INTEGER;

  let best = Number.MAX_SAFE_INTEGER;
  for (const token of tokens) {
    const fullDist = damerauLevenshtein(primary, token, maxEdits);
    if (fullDist <= maxEdits && fullDist < best) best = fullDist;
    if (token.length > primary.length) {
      const prefix = token.slice(0, Math.min(token.length, primary.length + 1));
      const prefDist = damerauLevenshtein(primary, prefix, maxEdits);
      if (prefDist <= maxEdits && prefDist < best) best = prefDist;
    }
  }
  return best <= maxEdits ? 10 + best : Number.MAX_SAFE_INTEGER;
}

const DIRECT_MATCH_MAX_SCORE = 3;

function compareAlphabetical(a: string, b: string): number {
  return a.localeCompare(b, "es", { sensitivity: "base" });
}

export function searchDrugMatches(
  rawQuery: string,
  catalog: DrugCatalogOption[] = WEB_DRUG_CATALOG,
  limit = 6,
): DrugSearchMatch[] {
  const query = normalizeDrugText(rawQuery);
  if (query.length < 2) return [];

  const scored: Array<{
    option: DrugCatalogOption;
    tier: number;
    score: number;
    matchKind: DrugSearchMatchKind;
    matchedBrand?: string;
  }> = [];

  for (const option of catalog) {
    const genericLabels = [option.name, ...(option.altNames ?? [])];
    const genericScore = Math.min(...genericLabels.map((label) => scoreSingleLabel(query, label)));

    let bestBrandScore = Number.MAX_SAFE_INTEGER;
    let bestBrandName: string | undefined;
    for (const brand of option.brandNames ?? []) {
      const score = scoreSingleLabel(query, brand);
      if (
        score < bestBrandScore ||
        (score === bestBrandScore &&
          score < Number.MAX_SAFE_INTEGER &&
          bestBrandName !== undefined &&
          compareAlphabetical(brand, bestBrandName) < 0)
      ) {
        bestBrandScore = score;
        bestBrandName = brand;
      }
    }

    if (genericScore <= DIRECT_MATCH_MAX_SCORE) {
      scored.push({ option, tier: 0, score: genericScore, matchKind: "generic" });
    } else if (bestBrandScore <= DIRECT_MATCH_MAX_SCORE) {
      scored.push({
        option,
        tier: 1,
        score: bestBrandScore,
        matchKind: "brand",
        matchedBrand: bestBrandName,
      });
    } else if (genericScore < Number.MAX_SAFE_INTEGER) {
      scored.push({ option, tier: 2, score: genericScore, matchKind: "generic" });
    } else if (bestBrandScore < Number.MAX_SAFE_INTEGER) {
      scored.push({
        option,
        tier: 3,
        score: bestBrandScore,
        matchKind: "brand",
        matchedBrand: bestBrandName,
      });
    }
  }

  return scored
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        a.score - b.score ||
        compareAlphabetical(a.option.name, b.option.name),
    )
    .slice(0, limit)
    .map(({ option, matchKind, matchedBrand }) =>
      matchedBrand ? { option, matchKind, matchedBrand } : { option, matchKind },
    );
}

export function searchDrugSuggestions(
  rawQuery: string,
  catalog: DrugCatalogOption[] = WEB_DRUG_CATALOG,
  limit = 6,
): DrugCatalogOption[] {
  return searchDrugMatches(rawQuery, catalog, limit).map((match) => match.option);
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
