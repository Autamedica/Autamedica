import {
  DRUG_CATALOG,
  normalizeDrugLabel,
  normalizeDrugText,
  searchDrugMatches as searchCatalog,
  type DrugCatalogOption,
  type DrugSearchMatch,
  type DrugSearchMatchKind,
} from "../../../../../../supabase/functions/_shared/medication-search";

export {
  damerauLevenshtein,
  normalizeDrugText,
  type DrugCatalogOption,
  type DrugSearchMatch,
  type DrugSearchMatchKind,
} from "../../../../../../supabase/functions/_shared/medication-search";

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

export interface CountryDrugEntry {
  catalogId: string;
  medicationId?: string;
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

export const WEB_DRUG_CATALOG: DrugCatalogOption[] = DRUG_CATALOG;

export interface CountryDrugSearchMatch {
  entry: CountryDrugEntry;
  catalogMeta: VademecumCatalogMeta;
  matchKind: DrugSearchMatchKind;
  matchedBrand?: string;
  quality: DrugSearchMatch["quality"];
}

export interface CountryDrugSearchState {
  matches: CountryDrugSearchMatch[];
  blocked: boolean;
  exact: CountryDrugSearchMatch | null;
  canAddCustom: boolean;
}

export interface VademecumPrescriptionRef {
  catalog_item_id: string | null;
  country: VademecumCountry;
  catalog_version: string;
  catalog_source: string;
  effective_date: string;
  active_ingredient: string;
  presentation: string | null;
  commercial_name?: string | null;
  laboratory?: string | null;
  farmalink_cod_producto?: string | null;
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
  commercialName?: string;
  laboratory?: string;
  farmalinkCodProducto?: string;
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
      localBrands: ["Amoxidal"],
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
      altNames: ["amoxicilina/clavulanato", "amoxicilina clavulanato", "amoxi clavulanico"],
      localBrands: ["Optamox", "Optamox Duo", "Augmentin"],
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
      localBrands: ["Tafirol", "Geniol"],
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
      localBrands: ["Pantop", "Pantus"],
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
      localBrands: ["Clarityne", "Aerotina"],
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
      localBrands: ["Meticorten"],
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
      medicationId: base?.medicationId,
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

const COUNTRY_CATALOG_OPTIONS: Record<VademecumCountry, DrugCatalogOption[]> = {
  AR: COUNTRY_DRUG_CATALOGS.AR.map((entry) => ({
    medicationId: entry.medicationId,
    name: entry.activeIngredient,
    defaultDosage: entry.defaultDosage,
    altNames: entry.altNames,
    brandNames: entry.localBrands,
  })),
  BR: COUNTRY_DRUG_CATALOGS.BR.map((entry) => ({
    medicationId: entry.medicationId,
    name: entry.activeIngredient,
    defaultDosage: entry.defaultDosage,
    altNames: entry.altNames,
    brandNames: entry.localBrands,
  })),
};

const KNOWN_BRANDS = new Set(
  Object.values(COUNTRY_DRUG_CATALOGS)
    .flat()
    .flatMap((entry) => entry.localBrands)
    .map(normalizeDrugLabel),
);

export function selectionCountryDosage(match: CountryDrugSearchMatch): string {
  // A brand can represent several strengths. A spelling correction also
  // requires the prescriber to confirm the dose independently.
  return match.matchKind === "generic" && match.quality === "exact"
    ? match.entry.defaultDosage
    : "";
}

export function countryDrugSearchState(
  rawQuery: string,
  country: VademecumCountry,
  limit = 6,
  contraindications: readonly unknown[] = [],
): CountryDrugSearchState {
  const catalog = COUNTRY_DRUG_CATALOGS[country];
  const options = COUNTRY_CATALOG_OPTIONS[country];
  const catalogMeta = VADEMECUM_CATALOG_META[country];
  const entryByOption = new Map<DrugCatalogOption, CountryDrugEntry>(
    options.map((option, index) => [option, catalog[index]!]),
  );

  const query = normalizeDrugLabel(rawQuery);
  const queryWithoutStrength = normalizeDrugLabel(
    normalizeDrugText(rawQuery).replace(/\s+\d+(?:[.,/]\d+)*\s*(?:mg|mcg|µg|g|ml)$/u, ""),
  );
  const excluded = excludedDrugLabels(contraindications, options);
  const isExcluded = (label: string) =>
    excluded.some((ingredient) => containsLabel(label, ingredient));

  let hits = searchCatalog(rawQuery, options, options.length);
  // Don't interpret an exact brand from another country as a typo for a local drug.
  if (
    (KNOWN_BRANDS.has(query) || KNOWN_BRANDS.has(queryWithoutStrength)) &&
    hits.every(({ quality }) => quality === "fuzzy")
  ) {
    hits = [];
  }

  const allowed = hits.filter(
    ({ option }) => !isExcluded(normalizeDrugLabel(option.name)),
  );
  // Do not turn an excluded exact hit into another drug or a free-text entry.
  const blocked = isExcluded(query) || (hits.length > 0 && !allowed.length);
  const toCountryMatch = (match: DrugSearchMatch): CountryDrugSearchMatch => {
    const entry = entryByOption.get(match.option)!;
    return match.matchedBrand
      ? {
          entry,
          catalogMeta,
          matchKind: match.matchKind,
          matchedBrand: match.matchedBrand,
          quality: match.quality,
        }
      : {
          entry,
          catalogMeta,
          matchKind: match.matchKind,
          quality: match.quality,
        };
  };

  const matches = blocked
    ? []
    : allowed.slice(0, Math.max(0, limit)).map(toCountryMatch);
  const exact =
    hits.length === 1 && matches[0]?.quality === "exact" ? matches[0] : null;
  const canAddCustom =
    !blocked && !hits.length && query.length >= 2 && query.length <= 160;
  return { matches, blocked, exact, canAddCustom };
}

export function searchCountryDrugMatches(
  rawQuery: string,
  country: VademecumCountry,
  limit = 6,
  contraindications: readonly unknown[] = [],
): CountryDrugSearchMatch[] {
  return countryDrugSearchState(rawQuery, country, limit, contraindications).matches;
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

  const farmalinkCodProducto =
    country === "AR" && item.isCustomEntry !== true
      ? item.farmalinkCodProducto?.trim() || null
      : null;

  if (farmalinkCodProducto) {
    const presentation = item.presentation?.trim() || null;
    const commercialName = item.commercialName?.trim() || null;
    const laboratory = item.laboratory?.trim() || null;
    const displayParts = [item.name.trim(), commercialName, presentation].filter(Boolean);
    return {
      catalog_item_id: item.catalogItemId?.trim() || `farmalink:${farmalinkCodProducto}`,
      country: "AR",
      catalog_version: item.catalogVersion?.trim() || meta.version,
      catalog_source: "Farmalink AR",
      effective_date: meta.effectiveDate,
      active_ingredient: item.name.trim(),
      presentation,
      commercial_name: commercialName,
      laboratory,
      farmalink_cod_producto: farmalinkCodProducto,
      sale_condition: item.saleCondition ?? matchedEntry?.saleCondition ?? null,
      atc_code: item.atcCode ?? matchedEntry?.atcCode ?? null,
      display_text: displayParts.join(" · "),
      free_text_exception: false,
    };
  }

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
