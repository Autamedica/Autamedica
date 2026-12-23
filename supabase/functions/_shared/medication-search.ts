// Shared by the web selector and the AR search endpoint. These are spelling
// and brand aliases only. Clinical data must come from the approved row by ID.
export interface DrugCatalogOption {
  medicationId?: string;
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
  quality: "exact" | "partial" | "fuzzy";
}

export const DRUG_CATALOG = [
  { medicationId: "DRG-AMOXICILINA", name: "Amoxicilina", defaultDosage: "500 mg", altNames: ["amox"], brandNames: ["Amoxidal"] },
  // Both forms contain clavulanate: https://roemmers.com.ar/producto/optamox/
  { medicationId: "DRG-AMOXICILINA-CLAVULANATO", name: "Amoxicilina + Ácido Clavulánico", defaultDosage: "875/125 mg", altNames: ["amoxicilina/clavulanato"], brandNames: ["Optamox", "Optamox Duo", "Augmentin"] },
  { medicationId: "DRG-IBUPROFENO", name: "Ibuprofeno", defaultDosage: "400 mg", brandNames: ["Actron", "Ibupirac"] },
  { medicationId: "DRG-PARACETAMOL", name: "Paracetamol", defaultDosage: "500 mg", altNames: ["acetaminofeno"], brandNames: ["Tafirol", "Tylenol", "Geniol"] },
  { medicationId: "DRG-DIPIRONA", name: "Dipirona", defaultDosage: "500 mg", altNames: ["metamizol", "Dipirona (metamizol)"], brandNames: ["Novalgina"] },
  { medicationId: "DRG-OMEPRAZOL", name: "Omeprazol", defaultDosage: "20 mg", brandNames: ["Losec", "Ulcozol"] },
  { medicationId: "DRG-PANTOPRAZOL", name: "Pantoprazol", defaultDosage: "40 mg", brandNames: ["Pantop", "Pantus"] },
  { medicationId: "DRG-LOSARTAN", name: "Losartán", defaultDosage: "50 mg", altNames: ["losartana"], brandNames: ["Losacor", "Cozaar"] },
  { medicationId: "DRG-ENALAPRIL", name: "Enalapril", defaultDosage: "10 mg", brandNames: ["Lotrial", "Renitec"] },
  { medicationId: "DRG-AMLODIPINO", name: "Amlodipino", defaultDosage: "5 mg", altNames: ["anlodipino"], brandNames: ["Amloc", "Norvasc"] },
  { medicationId: "DRG-METFORMINA", name: "Metformina", defaultDosage: "850 mg", brandNames: ["Glucophage", "Dbi"] },
  { medicationId: "DRG-LEVOTIROXINA", name: "Levotiroxina", defaultDosage: "50 mcg", brandNames: ["T4 Montpellier", "Euthyrox"] },
  { medicationId: "DRG-ATORVASTATINA", name: "Atorvastatina", defaultDosage: "20 mg", brandNames: ["Lipitor", "Lipifen"] },
  { medicationId: "DRG-ROSUVASTATINA", name: "Rosuvastatina", defaultDosage: "10 mg", brandNames: ["Crestor", "Rosuvas"] },
  { medicationId: "DRG-LORATADINA", name: "Loratadina", defaultDosage: "10 mg", brandNames: ["Clarityne", "Aerotina"] },
  { medicationId: "DRG-CETIRIZINA", name: "Cetirizina", defaultDosage: "10 mg", brandNames: ["Zyrtec", "Alernix"] },
  { medicationId: "DRG-AZITROMICINA", name: "Azitromicina", defaultDosage: "500 mg", brandNames: ["Zitromax", "Azitral"] },
  { medicationId: "DRG-CIPROFLOXACINA", name: "Ciprofloxacino", altNames: ["ciprofloxacina"], defaultDosage: "500 mg", brandNames: ["Ciriax", "Cipro"] },
  { medicationId: "DRG-CEFALEXINA", name: "Cefalexina", defaultDosage: "500 mg", brandNames: ["Keflex", "Septilisin"] },
  { medicationId: "DRG-SALBUTAMOL", name: "Salbutamol", defaultDosage: "100 mcg", brandNames: ["Ventolin"] },
  { medicationId: "DRG-DICLOFENACO", name: "Diclofenaco", defaultDosage: "50 mg", altNames: ["diclofenac"], brandNames: ["Voltaren", "Dioxaflex"] },
  { medicationId: "DRG-NAPROXENO", name: "Naproxeno", defaultDosage: "500 mg", brandNames: ["Naprux", "Flanax"] },
  { medicationId: "DRG-PREDNISONA", name: "Prednisona", defaultDosage: "20 mg", brandNames: ["Meticorten"] },
  { medicationId: "DRG-DEXAMETASONA", name: "Dexametasona", defaultDosage: "4 mg", brandNames: ["Decadron"] },
  { medicationId: "DRG-FUROSEMIDA", name: "Furosemida", defaultDosage: "40 mg", brandNames: ["Lasix"] },
  { medicationId: "DRG-HIDROCLOROTIAZIDA", name: "Hidroclorotiazida", defaultDosage: "25 mg", brandNames: ["Diurex"] },
  { medicationId: "DRG-CLONAZEPAM", name: "Clonazepam", defaultDosage: "0.5 mg", brandNames: ["Rivotril"] },
  { medicationId: "DRG-SERTRALINA", name: "Sertralina", defaultDosage: "50 mg", brandNames: ["Zoloft", "Atenix"] },
] satisfies DrugCatalogOption[];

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

export function normalizeDrugLabel(label: string): string {
  return normalizeDrugText(label.replace(/[^\p{L}\p{M}\p{N}]+/gu, " "));
}

const FUZZY = 10;

function tokenDistance(term: string, token: string, multiWord: boolean): number {
  if (token.startsWith(term)) return 0;
  // Two-character queries and numbers (e.g. T4) require a literal match.
  if (term.length < (multiWord ? 3 : 4) || /\d/.test(term + token)) return Infinity;
  const maxEdits = term.length >= 8 ? 2 : 1;
  let best = Infinity;
  // A missing or extra letter can move the end of the typed prefix.
  const end = Math.min(term.length + maxEdits, token.length);
  for (let length = Math.max(3, term.length - maxEdits); length <= end; length++) {
    const distance = damerauLevenshtein(term, token.slice(0, length), maxEdits);
    if (distance <= maxEdits) best = Math.min(best, distance);
  }
  return best;
}

function scoreLabel(query: string, label: string): number {
  const candidate = normalizeDrugLabel(label);
  if (candidate === query) return 0;
  if (candidate.startsWith(query)) return 1;
  if (candidate.includes(" " + query)) return 2;
  if (candidate.includes(query)) return 3;

  const terms = query.split(" ");
  const tokens = candidate.split(" ");
  if (terms.length > tokens.length) return Infinity;

  // Every word must match a different token, in order. In particular, a query
  // for a combination must never fall back to its first ingredient alone.
  let start = 0;
  let edits = 0;
  for (const term of terms) {
    let best = Infinity;
    let next = start;
    for (let index = start; index < tokens.length; index++) {
      const distance = tokenDistance(term, tokens[index] ?? "", terms.length > 1);
      if (distance < best) {
        best = distance;
        next = index + 1;
      }
      if (best === 0) break;
    }
    edits += best;
    if (edits > 2) return Infinity;
    start = next;
  }
  if (!edits) return 2;
  // Prefer a complete spelling correction over a similar prefix.
  return FUZZY + edits * 2 + Number(candidate.length > query.length + edits);
}

function alphabetical(a: string, b: string): number {
  return a.localeCompare(b, "es", { sensitivity: "base" });
}

export function searchDrugMatches(
  rawQuery: string,
  catalog: readonly DrugCatalogOption[] = DRUG_CATALOG,
  limit = 6,
): DrugSearchMatch[] {
  const input = normalizeDrugText(rawQuery);
  if (input.length > 160 || limit <= 0) return [];
  // A typed strength is not part of a name and must never be inferred from a brand.
  const name = input.replace(/\s+\d+(?:[.,/]\d+)*\s*(?:mg|mcg|µg|g|ml)$/u, "");
  const query = normalizeDrugLabel(name);
  if (query.length < 2) return [];

  const matches: Array<DrugSearchMatch & { score: number }> = [];
  for (const option of catalog) {
    const genericScore = Math.min(
      ...[option.name, ...(option.altNames ?? [])].map((label) => scoreLabel(query, label)),
    );
    let brandScore = Infinity;
    let matchedBrand: string | undefined;
    for (const brand of option.brandNames ?? []) {
      const score = scoreLabel(query, brand);
      if (score < brandScore || (score === brandScore && matchedBrand && alphabetical(brand, matchedBrand) < 0)) {
        brandScore = score;
        matchedBrand = brand;
      }
    }

    // Literal generic hits win over brands. A fuzzy guess never hides a literal brand.
    const byBrand = (brandScore === 0 || genericScore >= FUZZY) && brandScore < genericScore;
    const score = byBrand ? brandScore : genericScore;
    if (!Number.isFinite(score)) continue;
    matches.push({
      option,
      score,
      quality: score === 0 && name === input ? "exact" : score < FUZZY ? "partial" : "fuzzy",
      ...(byBrand ? { matchKind: "brand", matchedBrand } : { matchKind: "generic" }),
    });
  }

  // Don't pad a list of literal matches with unrelated, weaker suggestions.
  const best = Math.min(...matches.map(({ score }) => score));
  return matches
    .filter(({ score }) => score < FUZZY || score === best)
    .sort((a, b) =>
      Number(a.matchKind === "brand") - Number(b.matchKind === "brand") ||
      a.score - b.score ||
      alphabetical(a.option.name, b.option.name) ||
      alphabetical(a.matchedBrand ?? "", b.matchedBrand ?? ""),
    )
    .slice(0, limit)
    .map(({ score: _score, ...match }) => match);
}
