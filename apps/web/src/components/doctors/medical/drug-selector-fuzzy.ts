export type VademecumCountry = "AR" | "BR";

export type VademecumSaleCondition =
  | "otc"
  | "rx_simple"
  | "rx_archived"
  | "controlled_psychotropic"
  | "controlled_special";

export interface VademecumCatalogMeta {
  country: VademecumCountry;
  version: string;
  effectiveDate: string;
  source: string;
  curator: string;
}

export interface DrugCatalogOption {
  name: string;
  defaultDosage: string;
  altNames?: string[];
  brandNames?: string[];
}

export interface CountryDrugEntry {
  catalogId: string;
  country: VademecumCountry;
  baseName: string;
  activeIngredient: string;
  altNames: string[];
  localBrands: string[];
  defaultDosage: string;
  presentations: string[];
  saleCondition: VademecumSaleCondition;
  isControlled: boolean;
  atcCode: string;
}

export type DrugSearchMatchKind = "generic" | "brand";

export interface DrugSearchMatch {
  option: DrugCatalogOption;
  matchKind: DrugSearchMatchKind;
  matchedBrand?: string;
}

export interface CountryDrugSearchMatch {
  entry: CountryDrugEntry;
  catalogMeta: VademecumCatalogMeta;
  matchKind: DrugSearchMatchKind;
  matchedBrand?: string;
}

export interface VademecumPrescriptionRef {
  catalog_item_id: string | null;
  country: VademecumCountry;
  catalog_version: string;
  catalog_source: string;
  effective_date: string;
  active_ingredient: string;
  presentation: string | null;
  sale_condition: VademecumSaleCondition | null;
  atc_code: string | null;
  display_text: string;
  free_text_exception: boolean;
}

export interface DrugChipItem {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  catalogItemId?: string;
  catalogCountry?: VademecumCountry;
  catalogVersion?: string;
  saleCondition?: VademecumSaleCondition;
  presentation?: string;
  atcCode?: string;
  isCustomEntry?: boolean;
}

export const VADEMECUM_CATALOG_META: Record<VademecumCountry, VademecumCatalogMeta> = {
  AR: {
    country: "AR",
    version: "2026.12-AR",
    effectiveDate: "2026-12-01",
    source: "ANMAT / VNM · Goodman & Gilman 14e",
    curator: "Eduardo Marques",
  },
  BR: {
    country: "BR",
    version: "2026.12-BR",
    effectiveDate: "2026-12-01",
    source: "ANVISA / DCB · Goodman & Gilman 14e",
    curator: "Eduardo Marques",
  },
};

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

interface CountryDrugOverride {
  baseName: string;
  atcCode: string;
  ar: {
    activeIngredient: string;
    altNames?: string[];
    localBrands: string[];
    presentations: string[];
    saleCondition: VademecumSaleCondition;
  };
  br: {
    activeIngredient: string;
    altNames?: string[];
    localBrands: string[];
    presentations: string[];
    saleCondition: VademecumSaleCondition;
  };
}

const COUNTRY_DRUG_DEFINITIONS: CountryDrugOverride[] = [
  {
    baseName: "Amoxicilina",
    atcCode: "J01CA04",
    ar: {
      activeIngredient: "Amoxicilina",
      altNames: ["amox"],
      localBrands: ["Amoxidal", "Optamox"],
      presentations: ["500 mg comp. × 16", "500 mg comp. × 21", "875 mg comp. × 14"],
      saleCondition: "rx_archived",
    },
    br: {
      activeIngredient: "Amoxicilina",
      altNames: ["amox"],
      localBrands: ["Amoxil", "Velamox"],
      presentations: ["500 mg cáps. × 15", "500 mg cáps. × 21", "500 mg cáps. × 30"],
      saleCondition: "rx_archived",
    },
  },
  {
    baseName: "Amoxicilina + Ácido Clavulánico",
    atcCode: "J01CR02",
    ar: {
      activeIngredient: "Amoxicilina + Ácido Clavulánico",
      altNames: ["amoxicilina clavulanato", "amoxi clavulanico"],
      localBrands: ["Optamox Duo"],
      presentations: ["875/125 mg comp. × 14", "500/125 mg comp. × 16"],
      saleCondition: "rx_archived",
    },
    br: {
      activeIngredient: "Amoxicilina + Clavulanato de Potássio",
      altNames: ["amoxicilina clavulanato", "amoxicilina acido clavulanico"],
      localBrands: ["Clavulin", "Sigma-Clav"],
      presentations: ["875 + 125 mg comp. rev. × 14", "500 + 125 mg comp. rev. × 18"],
      saleCondition: "rx_archived",
    },
  },
  {
    baseName: "Ibuprofeno",
    atcCode: "M01AE01",
    ar: {
      activeIngredient: "Ibuprofeno",
      localBrands: ["Actron", "Ibupirac"],
      presentations: ["400 mg cáps. blandas × 10", "600 mg comp. × 20"],
      saleCondition: "otc",
    },
    br: {
      activeIngredient: "Ibuprofeno",
      localBrands: ["Advil", "Alivium"],
      presentations: ["400 mg cáps. líquida × 10", "600 mg comp. rev. × 20"],
      saleCondition: "otc",
    },
  },
  {
    baseName: "Paracetamol",
    atcCode: "N02BE01",
    ar: {
      activeIngredient: "Paracetamol",
      altNames: ["acetaminofeno", "acetaminofen"],
      localBrands: ["Tafirol"],
      presentations: ["500 mg comp. × 20", "1 g comp. × 16"],
      saleCondition: "otc",
    },
    br: {
      activeIngredient: "Paracetamol",
      altNames: ["acetaminofeno"],
      localBrands: ["Tylenol", "Dôrico"],
      presentations: ["500 mg comp. rev. × 20", "750 mg comp. rev. × 20"],
      saleCondition: "otc",
    },
  },
  {
    baseName: "Dipirona",
    atcCode: "N02BB02",
    ar: {
      activeIngredient: "Dipirona",
      altNames: ["metamizol", "dipirona sodica"],
      localBrands: ["Novalgina"],
      presentations: ["500 mg comp. × 10", "500 mg/mL gotas × 20 mL"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Dipirona Monoidratada",
      altNames: ["dipirona", "metamizol"],
      localBrands: ["Novalgina", "Anador"],
      presentations: ["500 mg comp. × 10", "1 g comp. × 10", "500 mg/mL gotas × 20 mL"],
      saleCondition: "otc",
    },
  },
  {
    baseName: "Omeprazol",
    atcCode: "A02BC01",
    ar: {
      activeIngredient: "Omeprazol",
      localBrands: ["Ulcozol", "Losec"],
      presentations: ["20 mg cáps. × 28", "40 mg cáps. × 14"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Omeprazol",
      localBrands: ["Losec", "Peprazol"],
      presentations: ["20 mg cáps. × 28", "40 mg cáps. × 14"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Pantoprazol",
    atcCode: "A02BC02",
    ar: {
      activeIngredient: "Pantoprazol",
      localBrands: ["Pantop", "Prazolem"],
      presentations: ["40 mg comp. gastrorresistentes × 28", "20 mg comp. × 28"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Pantoprazol Sódico",
      altNames: ["pantoprazol"],
      localBrands: ["Pantozol", "Tecta"],
      presentations: ["40 mg comp. rev. × 28", "20 mg comp. rev. × 28"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Losartán",
    atcCode: "C09CA01",
    ar: {
      activeIngredient: "Losartán",
      altNames: ["losartana", "losartan potasico"],
      localBrands: ["Losacor"],
      presentations: ["50 mg comp. × 30", "100 mg comp. × 30"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Losartana Potássica",
      altNames: ["losartan", "losartana"],
      localBrands: ["Cozaar", "Aradois"],
      presentations: ["50 mg comp. rev. × 30", "100 mg comp. rev. × 30"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Enalapril",
    atcCode: "C09AA02",
    ar: {
      activeIngredient: "Enalapril",
      altNames: ["maleato de enalapril"],
      localBrands: ["Lotrial"],
      presentations: ["10 mg comp. × 30", "20 mg comp. × 30"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Maleato de Enalapril",
      altNames: ["enalapril"],
      localBrands: ["Renitec", "Eupressin"],
      presentations: ["10 mg comp. × 30", "20 mg comp. × 30"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Amlodipino",
    atcCode: "C08CA01",
    ar: {
      activeIngredient: "Amlodipino",
      altNames: ["anlodipino", "amlodipina"],
      localBrands: ["Amloc"],
      presentations: ["5 mg comp. × 30", "10 mg comp. × 30"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Besilato de Anlodipino",
      altNames: ["amlodipino", "anlodipino"],
      localBrands: ["Norvasc", "Pressat"],
      presentations: ["5 mg comp. × 30", "10 mg comp. × 30"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Metformina",
    atcCode: "A10BA02",
    ar: {
      activeIngredient: "Metformina",
      altNames: ["clorhidrato de metformina"],
      localBrands: ["Dbi", "Glucophage"],
      presentations: ["500 mg comp. × 30", "850 mg comp. × 30", "1000 mg comp. XR × 30"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Cloridrato de Metformina",
      altNames: ["metformina"],
      localBrands: ["Glifage", "Glucoformin"],
      presentations: ["500 mg comp. XR × 30", "850 mg comp. rev. × 30"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Levotiroxina",
    atcCode: "H03AA01",
    ar: {
      activeIngredient: "Levotiroxina",
      altNames: ["levotiroxina sodica", "t4"],
      localBrands: ["T4 Montpellier"],
      presentations: ["50 mcg comp. × 50", "75 mcg comp. × 50", "100 mcg comp. × 50"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Levotiroxina Sódica",
      altNames: ["levotiroxina", "t4"],
      localBrands: ["Puran T4", "Euthyrox"],
      presentations: ["50 mcg comp. × 30", "75 mcg comp. × 30", "100 mcg comp. × 30"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Atorvastatina",
    atcCode: "C10AA05",
    ar: {
      activeIngredient: "Atorvastatina",
      localBrands: ["Lipifen", "Lipitor"],
      presentations: ["10 mg comp. × 30", "20 mg comp. × 30", "40 mg comp. × 30"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Atorvastatina Cálcica",
      altNames: ["atorvastatina"],
      localBrands: ["Lipitor", "Citalor"],
      presentations: ["10 mg comp. rev. × 30", "20 mg comp. rev. × 30", "40 mg comp. rev. × 30"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Rosuvastatina",
    atcCode: "C10AA07",
    ar: {
      activeIngredient: "Rosuvastatina",
      localBrands: ["Rosuvas", "Crestor"],
      presentations: ["10 mg comp. × 30", "20 mg comp. × 30"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Rosuvastatina Cálcica",
      altNames: ["rosuvastatina"],
      localBrands: ["Crestor", "Rosucor"],
      presentations: ["10 mg comp. rev. × 30", "20 mg comp. rev. × 30"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Loratadina",
    atcCode: "R06AX13",
    ar: {
      activeIngredient: "Loratadina",
      localBrands: ["Clarityne", "Lertamine"],
      presentations: ["10 mg comp. × 10", "10 mg comp. × 30"],
      saleCondition: "otc",
    },
    br: {
      activeIngredient: "Loratadina",
      localBrands: ["Claritin", "Lergitec"],
      presentations: ["10 mg comp. × 12", "1 mg/mL xarope × 100 mL"],
      saleCondition: "otc",
    },
  },
  {
    baseName: "Cetirizina",
    atcCode: "R06AE07",
    ar: {
      activeIngredient: "Cetirizina",
      localBrands: ["Alernix", "Zyrtec"],
      presentations: ["10 mg comp. × 10", "10 mg comp. × 30"],
      saleCondition: "otc",
    },
    br: {
      activeIngredient: "Dicloridrato de Cetirizina",
      altNames: ["cetirizina"],
      localBrands: ["Zyrtec", "Zetir"],
      presentations: ["10 mg comp. rev. × 12", "1 mg/mL sol. oral × 120 mL"],
      saleCondition: "otc",
    },
  },
  {
    baseName: "Azitromicina",
    atcCode: "J01FA10",
    ar: {
      activeIngredient: "Azitromicina",
      localBrands: ["Azitral", "Zitromax"],
      presentations: ["500 mg comp. × 3", "500 mg comp. × 5"],
      saleCondition: "rx_archived",
    },
    br: {
      activeIngredient: "Azitromicina Di-Hidratada",
      altNames: ["azitromicina"],
      localBrands: ["Zitromax", "Astro"],
      presentations: ["500 mg comp. rev. × 3", "500 mg comp. rev. × 5"],
      saleCondition: "rx_archived",
    },
  },
  {
    baseName: "Ciprofloxacino",
    atcCode: "J01MA02",
    ar: {
      activeIngredient: "Ciprofloxacino",
      altNames: ["ciprofloxacina"],
      localBrands: ["Ciriax"],
      presentations: ["500 mg comp. × 10", "500 mg comp. × 20"],
      saleCondition: "rx_archived",
    },
    br: {
      activeIngredient: "Cloridrato de Ciprofloxacino",
      altNames: ["ciprofloxacino", "ciprofloxacina"],
      localBrands: ["Cipro", "Ciprobiot"],
      presentations: ["500 mg comp. rev. × 14", "500 mg comp. rev. × 6"],
      saleCondition: "rx_archived",
    },
  },
  {
    baseName: "Cefalexina",
    atcCode: "J01DB01",
    ar: {
      activeIngredient: "Cefalexina",
      localBrands: ["Septilisin", "Keflex"],
      presentations: ["500 mg comp. × 16", "500 mg comp. × 24"],
      saleCondition: "rx_archived",
    },
    br: {
      activeIngredient: "Cefalexina",
      localBrands: ["Keflex", "Cefaben"],
      presentations: ["500 mg comp. rev. × 10", "500 mg cáps. × 20"],
      saleCondition: "rx_archived",
    },
  },
  {
    baseName: "Salbutamol",
    atcCode: "R03AC02",
    ar: {
      activeIngredient: "Salbutamol",
      localBrands: ["Ventolin"],
      presentations: ["100 mcg/dosis aerosol × 200 dosis"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Sulfato de Salbutamol",
      altNames: ["salbutamol"],
      localBrands: ["Aerolin"],
      presentations: ["100 mcg/dose spray oral × 200 doses"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Diclofenaco",
    atcCode: "M01AB05",
    ar: {
      activeIngredient: "Diclofenaco",
      altNames: ["diclofenac", "diclofenac sodico"],
      localBrands: ["Dioxaflex", "Voltaren"],
      presentations: ["50 mg comp. × 15", "75 mg comp. AP × 15"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Diclofenaco Sódico",
      altNames: ["diclofenaco", "diclofenac"],
      localBrands: ["Voltaren", "Cataflam"],
      presentations: ["50 mg comp. rev. × 20", "100 mg comp. lib. prol. × 10"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Naproxeno",
    atcCode: "M01AE02",
    ar: {
      activeIngredient: "Naproxeno",
      localBrands: ["Naprux"],
      presentations: ["500 mg comp. × 10", "500 mg comp. × 20"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Naproxeno Sódico",
      altNames: ["naproxeno"],
      localBrands: ["Flanax", "Naprosyn"],
      presentations: ["550 mg comp. rev. × 10", "500 mg comp. × 20"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Prednisona",
    atcCode: "H02AB07",
    ar: {
      activeIngredient: "Prednisona",
      altNames: ["meprednisona"],
      localBrands: ["Deltisona"],
      presentations: ["8 mg comp. × 20", "20 mg comp. × 20"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Prednisona",
      localBrands: ["Meticorten"],
      presentations: ["5 mg comp. × 20", "20 mg comp. × 10"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Dexametasona",
    atcCode: "H02AB02",
    ar: {
      activeIngredient: "Dexametasona",
      localBrands: ["Decadron"],
      presentations: ["4 mg comp. × 20", "4 mg/mL amp. iny."],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Dexametasona",
      localBrands: ["Decadron"],
      presentations: ["4 mg comp. × 10", "0,1 mg/mL elixir × 120 mL"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Furosemida",
    atcCode: "C03CA01",
    ar: {
      activeIngredient: "Furosemida",
      localBrands: ["Lasix"],
      presentations: ["40 mg comp. × 25", "40 mg comp. × 50"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Furosemida",
      localBrands: ["Lasix"],
      presentations: ["40 mg comp. × 20"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Hidroclorotiazida",
    atcCode: "C03AA03",
    ar: {
      activeIngredient: "Hidroclorotiazida",
      localBrands: ["Diurex"],
      presentations: ["25 mg comp. × 30", "50 mg comp. × 30"],
      saleCondition: "rx_simple",
    },
    br: {
      activeIngredient: "Hidroclorotiazida",
      localBrands: ["Clorana", "Drenol"],
      presentations: ["25 mg comp. × 30", "50 mg comp. × 20"],
      saleCondition: "rx_simple",
    },
  },
  {
    baseName: "Clonazepam",
    atcCode: "N03AE01",
    ar: {
      activeIngredient: "Clonazepam",
      localBrands: ["Rivotril"],
      presentations: ["0.5 mg comp. × 30", "2 mg comp. × 30", "2.5 mg/mL gotas × 20 mL"],
      saleCondition: "controlled_psychotropic",
    },
    br: {
      activeIngredient: "Clonazepam",
      localBrands: ["Rivotril"],
      presentations: ["0,5 mg comp. × 30", "2 mg comp. × 30", "2,5 mg/mL gotas × 20 mL"],
      saleCondition: "controlled_psychotropic",
    },
  },
  {
    baseName: "Sertralina",
    atcCode: "N06AB06",
    ar: {
      activeIngredient: "Sertralina",
      localBrands: ["Atenix", "Zoloft"],
      presentations: ["50 mg comp. × 30", "100 mg comp. × 30"],
      saleCondition: "rx_archived",
    },
    br: {
      activeIngredient: "Cloridrato de Sertralina",
      altNames: ["sertralina"],
      localBrands: ["Zoloft", "Assert"],
      presentations: ["50 mg comp. rev. × 30", "100 mg comp. rev. × 30"],
      saleCondition: "controlled_special",
    },
  },
];

function slugifyCatalogKey(name: string): string {
  return normalizeDrugText(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toUpperCase();
}

function isControlledSaleCondition(condition: VademecumSaleCondition): boolean {
  return condition === "controlled_psychotropic" || condition === "controlled_special";
}

function buildCountryCatalog(country: VademecumCountry): CountryDrugEntry[] {
  const baseByName = new Map(WEB_DRUG_CATALOG.map((item) => [item.name, item]));
  const key = country === "BR" ? "br" : "ar";

  return COUNTRY_DRUG_DEFINITIONS.map((def) => {
    const base = baseByName.get(def.baseName);
    const localized = def[key];
    const altSet = new Set<string>([
      def.baseName,
      ...(base?.altNames ?? []),
      ...(localized.altNames ?? []),
    ]);
    altSet.delete(localized.activeIngredient);

    return {
      catalogId: `VDM-${country}-${slugifyCatalogKey(def.baseName)}`,
      country,
      baseName: def.baseName,
      activeIngredient: localized.activeIngredient,
      altNames: Array.from(altSet),
      localBrands: localized.localBrands,
      defaultDosage: base?.defaultDosage ?? "",
      presentations: localized.presentations,
      saleCondition: localized.saleCondition,
      isControlled: isControlledSaleCondition(localized.saleCondition),
      atcCode: def.atcCode,
    };
  });
}

export const COUNTRY_DRUG_CATALOGS: Record<VademecumCountry, CountryDrugEntry[]> = {
  AR: buildCountryCatalog("AR"),
  BR: buildCountryCatalog("BR"),
};

const KNOWN_BRANDS = new Set(
  Object.values(COUNTRY_DRUG_CATALOGS)
    .flat()
    .flatMap((entry) => entry.localBrands)
    .map(normalizeDrugText),
);

export function searchCountryDrugMatches(
  rawQuery: string,
  country: VademecumCountry,
  limit = 6,
): CountryDrugSearchMatch[] {
  const query = normalizeDrugText(rawQuery);
  if (query.length < 2) return [];

  const catalog = COUNTRY_DRUG_CATALOGS[country];
  const catalogMeta = VADEMECUM_CATALOG_META[country];
  const scored: Array<{
    entry: CountryDrugEntry;
    tier: number;
    score: number;
    matchKind: DrugSearchMatchKind;
    matchedBrand?: string;
  }> = [];

  for (const entry of catalog) {
    const genericLabels = [entry.activeIngredient, ...entry.altNames];
    const genericScore = Math.min(...genericLabels.map((label) => scoreSingleLabel(query, label)));

    let bestBrandScore = Number.MAX_SAFE_INTEGER;
    let bestBrandName: string | undefined;
    for (const brand of entry.localBrands) {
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
      scored.push({ entry, tier: 0, score: genericScore, matchKind: "generic" });
    } else if (bestBrandScore <= DIRECT_MATCH_MAX_SCORE) {
      scored.push({
        entry,
        tier: 1,
        score: bestBrandScore,
        matchKind: "brand",
        matchedBrand: bestBrandName,
      });
    } else if (genericScore < Number.MAX_SAFE_INTEGER) {
      scored.push({ entry, tier: 2, score: genericScore, matchKind: "generic" });
    } else if (bestBrandScore < Number.MAX_SAFE_INTEGER) {
      scored.push({
        entry,
        tier: 3,
        score: bestBrandScore,
        matchKind: "brand",
        matchedBrand: bestBrandName,
      });
    }
  }

  // Don't interpret an exact brand from another country as a typo for a local drug.
  if (KNOWN_BRANDS.has(query) && scored.every(({ score }) => score > DIRECT_MATCH_MAX_SCORE)) {
    return [];
  }

  return scored
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        a.score - b.score ||
        compareAlphabetical(a.entry.activeIngredient, b.entry.activeIngredient),
    )
    .slice(0, limit)
    .map(({ entry, matchKind, matchedBrand }) =>
      matchedBrand
        ? { entry, catalogMeta, matchKind, matchedBrand }
        : { entry, catalogMeta, matchKind },
    );
}

export function findCountryDrugById(
  country: VademecumCountry,
  catalogId: string | undefined,
): CountryDrugEntry | undefined {
  if (!catalogId) return undefined;
  return COUNTRY_DRUG_CATALOGS[country].find((entry) => entry.catalogId === catalogId);
}

export function formatSaleConditionLabel(
  condition: VademecumSaleCondition,
  country: VademecumCountry,
  locale: "es" | "pt",
): string {
  if (country === "BR") {
    if (locale === "pt") {
      switch (condition) {
        case "otc":
          return "MIP / venda conforme apresentação";
        case "rx_simple":
          return "Venda sob prescrição médica";
        case "rx_archived":
          return "Antimicrobiano · retenção de receita (RDC 471/2021)";
        case "controlled_psychotropic":
          return "Controlado Lista B1 · Notificação de Receita B";
        case "controlled_special":
          return "Controlado Lista C1 · Receita Controle Especial (2 vias)";
      }
    }
    switch (condition) {
      case "otc":
        return "Venta libre / según presentación (BR)";
      case "rx_simple":
        return "Venta bajo prescripción médica (BR)";
      case "rx_archived":
        return "Antimicrobiano · retención de receta (RDC 471/2021)";
      case "controlled_psychotropic":
        return "Controlado Lista B1 · Notificación de Receta B (BR)";
      case "controlled_special":
        return "Controlado Lista C1 · Receta Control Especial 2 vías (BR)";
    }
  }

  if (locale === "pt") {
    switch (condition) {
      case "otc":
        return "Venda livre / conforme apresentação (AR)";
      case "rx_simple":
        return "Venda sob receita (AR)";
      case "rx_archived":
        return "Receita arquivada · antimicrobiano / especial (AR)";
      case "controlled_psychotropic":
        return "Psicotrópico Lista IV · Receita arquivada (validade 10 dias)";
      case "controlled_special":
        return "Controle especial · Receita arquivada (AR)";
    }
  }

  switch (condition) {
    case "otc":
      return "Venta libre / bajo receta según presentación";
    case "rx_simple":
      return "Venta bajo receta";
    case "rx_archived":
      return "Venta bajo receta archivada (Ley 27.680 / ANMAT)";
    case "controlled_psychotropic":
      return "Psicotrópico Lista IV · Receta archivada (validez 10 días)";
    case "controlled_special":
      return "Control especial · Receta archivada";
  }
}

export function buildVademecumReference(
  item: DrugChipItem | undefined,
  country: VademecumCountry,
): VademecumPrescriptionRef | undefined {
  if (!item?.name.trim()) return undefined;
  const meta = VADEMECUM_CATALOG_META[country];
  const matchedEntry =
    findCountryDrugById(country, item.catalogItemId) ??
    COUNTRY_DRUG_CATALOGS[country].find(
      (entry) =>
        normalizeDrugText(entry.activeIngredient) === normalizeDrugText(item.name) ||
        normalizeDrugText(entry.baseName) === normalizeDrugText(item.name),
    );

  const isFreeText = item.isCustomEntry === true || !matchedEntry;
  const presentation = item.presentation?.trim() || item.dosage.trim() || null;
  const displayParts = [item.name.trim(), presentation].filter(Boolean);

  return {
    catalog_item_id: isFreeText ? null : matchedEntry.catalogId,
    country,
    catalog_version: item.catalogVersion ?? meta.version,
    catalog_source: meta.source,
    effective_date: meta.effectiveDate,
    active_ingredient: isFreeText ? item.name.trim() : matchedEntry.activeIngredient,
    presentation,
    sale_condition: isFreeText ? null : (item.saleCondition ?? matchedEntry.saleCondition),
    atc_code: isFreeText ? null : (item.atcCode ?? matchedEntry.atcCode),
    display_text: displayParts.join(" · "),
    free_text_exception: isFreeText,
  };
}
