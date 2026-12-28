import { logger } from '@autamedica/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  SITE_ORIGIN,
  fetchAllPublishedVademecumInteractions,
  type PublicVademecumApiListItem,
  type PublicVademecumDetail,
} from '@/lib/vademecum-public';

type RuntimeEnv = Record<string, unknown> | null | undefined;
type InteractionRef = { id: string; updated_at: string };
type InteractionEndpoints = Pick<PublicVademecumDetail['interaction'],
  'id' | 'drug_a_id' | 'target_type' | 'target_drug_id'>;

interface PublishedIngredient {
  id: string;
  inn_es: string;
  monograph_status: 'validated_monograph' | 'interaction_trigger';
  updated_at: string;
  as_source: InteractionRef[];
  as_target: InteractionRef[];
}

// The stable DRG id keeps URLs distinct even when two names normalize alike.
function buildIngredientHub(ingredient: PublishedIngredient) {
  const interactions = [...ingredient.as_source, ...ingredient.as_target];
  if (!interactions.length || !/^DRG-[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(ingredient.id)) return null;

  const slug = ingredient.id.slice(4).toLowerCase();
  const lastmod = interactions.reduce(
    (latest, row) => Math.max(latest, Date.parse(row.updated_at)),
    Date.parse(ingredient.updated_at),
  );
  return {
    id: ingredient.id,
    name: ingredient.inn_es,
    isTrigger: ingredient.monograph_status === 'interaction_trigger',
    href: `/vademecum/principios-activos/${slug}`,
    lastmod: new Date(lastmod).toISOString(),
    interactionIds: new Set(interactions.map(({ id }) => id)),
  };
}

type IngredientHub = NonNullable<ReturnType<typeof buildIngredientHub>>;

// Read just the two explicit FK relationships. A family is never expanded into
// ingredients, and a published ingredient without published pairs has no hub.
export async function fetchIngredientHubs(env: RuntimeEnv, ids?: string[]): Promise<IngredientHub[] | null> {
  if (ids?.length === 0) return [];
  try {
    const client: SupabaseClient = createAstroAdminClient(env);
    const hubs: IngredientHub[] = [];
    let offset = 0;
    let total: number;
    do {
      const query = client.from('vademecum_active_ingredients')
        .select(`
          id, inn_es, monograph_status, updated_at,
          as_source:vademecum_drug_interactions!drug_a_id(id, updated_at),
          as_target:vademecum_drug_interactions!target_drug_id(id, updated_at)
        `, { count: 'exact' })
        .eq('publication_status', 'approved_published')
        .eq('validation_status', 'validated')
        .in('monograph_status', ['validated_monograph', 'interaction_trigger'])
        .eq('as_source.publication_status', 'approved_published')
        .eq('as_source.validation_status', 'validated')
        .eq('as_target.publication_status', 'approved_published')
        .eq('as_target.validation_status', 'validated');
      const scoped = ids ? query.in('id', ids) : query;
      const { data, count, error } = await scoped
        .order('id')
        .range(offset, offset + 499)
        .overrideTypes<PublishedIngredient[], { merge: false }>();
      if (error) throw error;
      if (!data || count === null || (!data.length && offset < count)) return null;
      total = count;
      for (const row of data) {
        const hub = buildIngredientHub(row);
        if (hub) hubs.push(hub);
      }
      offset += data.length;
    } while (offset < total);
    return hubs;
  } catch (error) {
    logger.error('[vademecum-hubs] Could not read published ingredients', { error });
    return null;
  }
}

export async function fetchInteractionHubs(env: RuntimeEnv, interaction: InteractionEndpoints) {
  const ids = [interaction.drug_a_id];
  if (interaction.target_type === 'drug' && interaction.target_drug_id) ids.push(interaction.target_drug_id);
  const hubs = await fetchIngredientHubs(env, ids);
  return hubs?.filter(hub => hub.interactionIds.has(interaction.id)) ?? null;
}

function buildHubPage(hub: IngredientHub, items: PublicVademecumApiListItem[]) {
  // Public search also matches free text. Only include the published IDs from
  // the two relationships, preserving RPC severity order and canonical URLs.
  const remaining = new Set(hub.interactionIds);
  const matches = items.filter(item => {
    const isEndpoint = item.drug_a.id === hub.id || (item.target.type === 'drug' && item.target.id === hub.id);
    return isEndpoint && item.target.name_es && remaining.delete(item.id);
  });
  if (remaining.size) return null;
  const interactions = matches.map(item => ({
    name: `${item.drug_a.name_es} + ${item.target.name_es}`,
    url: item.url,
    severity: item.severity_tier,
    consequence: item.clinical_consequence,
  }));
  const canonical = `${SITE_ORIGIN}${hub.href}`;
  const heading = `Interacciones de ${hub.name}`;
  const title = `${heading} | Vademécum AutaMedica`;
  const description = `Consultá las interacciones publicadas de ${hub.name}, su gravedad y sus consecuencias clínicas. Accedé a cada ficha del vademécum de AutaMedica.`;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: title,
    description,
    url: canonical,
    inLanguage: 'es-AR',
    dateModified: hub.lastmod,
    about: { '@type': hub.isTrigger ? 'Thing' : 'Drug', name: hub.name },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: interactions.length,
      itemListElement: interactions.map(({ name, url }, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name,
        url,
      })),
    },
  };
  return { ...hub, heading, title, description, canonical, schema, interactions };
}

// An absent ingredient is a 404. Incomplete reads must not become cached 404s.
export async function fetchHubPage(env: RuntimeEnv, slug: string) {
  if (slug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return undefined;
  const hubs = await fetchIngredientHubs(env, [`DRG-${slug.toUpperCase()}`]);
  if (!hubs) return null;
  const [hub] = hubs;
  if (!hub) return undefined;
  const result = await fetchAllPublishedVademecumInteractions(env, { search: hub.name });
  return result ? buildHubPage(hub, result.items) : null;
}
