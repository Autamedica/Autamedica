import type { AuthContext } from '../_shared/auth-helpers.ts';
import {
  DRUG_CATALOG, type DrugCatalogOption, normalizeDrugLabel, searchDrugMatches,
} from '../_shared/medication-search.ts';
import {
  type ActiveIngredientRow,
  APPROVED_PUBLICATION_STATUS,
  isApprovedValidatedIngredient,
  isPublishedInteractionSubstance,
  VALIDATED_MONOGRAPH_STATUS,
} from '../_shared/vademecum-clinical-contract.ts';

export const CATALOG_CODE_QUERY_RE = /^(?:DRG-[A-Z0-9_-]{2,80}|[A-Z][0-9]{2}[A-Z]{2}[0-9]{2})$/i;
const MAX_RESULTS = 100;

interface IngredientMatch {
  row: ActiveIngredientRow;
  matchedBrand?: string;
}

function asSearchOption(row: ActiveIngredientRow, known?: DrugCatalogOption): DrugCatalogOption {
  const brands = new Set(known?.brandNames?.map(normalizeDrugLabel));
  const synonyms = Array.isArray(row.synonyms) ? row.synonyms : [];
  const aliases = [row.inn_en, row.dcb_pt, known?.name, ...(known?.altNames ?? []), ...synonyms];
  return {
    medicationId: row.id,
    name: row.inn_es,
    altNames: aliases.filter((label): label is string =>
      typeof label === 'string' && !!label.trim() && !brands.has(normalizeDrugLabel(label))),
    brandNames: known?.brandNames,
    defaultDosage: '',
  };
}

// Only use a local alias with the same published ingredient. Never manufacture
// a clinical result, dosage or treatment alternative from a spelling match.
function sameIngredient(row: ActiveIngredientRow, known: DrugCatalogOption): boolean {
  const labels = [known.name, ...(known.altNames ?? [])];
  return labels.some((label) => normalizeDrugLabel(label) === normalizeDrugLabel(row.inn_es));
}

export async function searchClinicalCatalog(
  client: AuthContext['userClient'],
  query: string,
  includeInteractionTriggers: boolean,
): Promise<IngredientMatch[] | null> {
  const args = { search_query: query, max_results: MAX_RESULTS };
  const { data, error } = includeInteractionTriggers
    ? await client.rpc('search_vademecum_interaction_substances', args)
    : await client.rpc('search_vademecum_ingredients', { ...args, p_include_unapproved: false });
  if (error || !Array.isArray(data)) return null;

  const rows = new Map<string, ActiveIngredientRow>();
  const received = data as ActiveIngredientRow[];
  for (const row of received) {
    if (includeInteractionTriggers ? isPublishedInteractionSubstance(row) : isApprovedValidatedIngredient(row)) {
      rows.set(row.id, row);
    }
  }
  // Keep the explicit interaction-only and code lookups on their original RPC.
  if (includeInteractionTriggers || CATALOG_CODE_QUERY_RE.test(query)) {
    return Array.from(rows.values(), (row) => ({ row }));
  }

  const catalog = new Map<string, DrugCatalogOption>(DRUG_CATALOG.map((item) => [item.medicationId, item] as const));
  const seenIds = new Set(received.map((row) => row?.id));
  for (const row of rows.values()) {
    const known = catalog.get(row.id);
    if (known && !sameIngredient(row, known)) {
      rows.delete(row.id);
      continue;
    }
    catalog.set(row.id, asSearchOption(row, known));
  }
  const matches = searchDrugMatches(query, Array.from(catalog.values()), catalog.size);
  // A database trigram hit alone can match only the first word of a combination.
  if (!matches.length) return [];

  // Resolve all missing IDs in one RLS-scoped read. Even an exact brand must
  // pass the same publication and monograph checks as an ordinary RPC hit.
  const missing = matches.flatMap(({ option: { medicationId } }) =>
    medicationId && !seenIds.has(medicationId) ? [medicationId] : []);
  if (missing.length) {
    const result = await client.from('vademecum_active_ingredients')
      .select('*')
      .in('id', missing)
      .eq('publication_status', APPROVED_PUBLICATION_STATUS)
      .eq('monograph_status', VALIDATED_MONOGRAPH_STATUS);
    if (result.error || !Array.isArray(result.data)) return null;
    for (const row of result.data as ActiveIngredientRow[]) {
      if (!isApprovedValidatedIngredient(row) || !missing.includes(row.id)) continue;
      const known = catalog.get(row.id);
      if (known && sameIngredient(row, known)) rows.set(row.id, row);
    }
  }

  // Do not promote a partial match when the exact ingredient was withheld.
  if (matches.some(({ quality, option }) => quality === 'exact' && !rows.has(option.medicationId ?? ''))) return [];

  // Filter and de-duplicate by ID before the caller applies the page cursor.
  return matches.flatMap(({ option, matchedBrand }) => {
    const row = option.medicationId && rows.get(option.medicationId);
    return row ? [{ row, matchedBrand }] : [];
  }).slice(0, MAX_RESULTS);
}
