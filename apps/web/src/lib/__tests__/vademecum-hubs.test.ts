import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as sitemap } from '../../pages/sitemap.xml';
import { fetchHubPage, fetchInteractionHubs } from '../vademecum-hubs';

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  range: vi.fn().mockReturnThis(),
  overrideTypes: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: () => db }));

const updated_at = '2026-12-13T05:00:00.000Z';
const pair = {
  id: 'INT-CH27-ETANOL-METOPROLOL',
  slug: 'etanol-y-metoprolol',
  drug_a_id: 'DRG-ETANOL',
  drug_a_name_es: 'Etanol',
  target_type: 'drug',
  target_drug_id: 'DRG-METOPROLOL',
  target_drug_name_es: 'Metoprolol',
  severity_tier: 'moderate_monitor',
  clinical_consequence: 'Texto de la ficha publicada',
} as const;
const family = {
  ...pair,
  id: 'INT-T181-A3-033',
  slug: 'etanol-y-familia',
  target_type: 'family',
  target_drug_id: null,
  target_family_id: 'FAM-ANTAGONISTAS-H1-PRIMERA-GEN',
  target_family_name_es: 'Familia de prueba',
} as const;
const metoprolol = {
  id: pair.target_drug_id,
  inn_es: pair.target_drug_name_es,
  monograph_status: 'validated_monograph',
  updated_at: '2026-12-01T00:00:00.000Z',
  as_source: [],
  as_target: [{ id: pair.id, updated_at }],
};
const ethanol = {
  id: pair.drug_a_id,
  inn_es: pair.drug_a_name_es,
  monograph_status: 'interaction_trigger',
  updated_at,
  as_source: [{ id: pair.id, updated_at }, { id: family.id, updated_at }],
  as_target: [],
};

describe('published ingredient hubs (#1366)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.overrideTypes.mockResolvedValue({ data: [metoprolol], count: 1 });
    db.rpc.mockResolvedValue({ data: { items: [pair, family], total: 2 } });
  });

  it('includes only published, validated relationships on either side in the sitemap', async () => {
    const unused = { ...metoprolol, id: 'DRG-UNUSED', as_target: [] };
    db.overrideTypes
      .mockResolvedValueOnce({ data: [ethanol, unused], count: 3 })
      .mockResolvedValueOnce({ data: [metoprolol], count: 3 });
    db.rpc.mockResolvedValueOnce({ data: { interactions: [{ slug: pair.slug, lastmod: updated_at }], doctors: [] } });
    const response = await sitemap({ site: new URL('https://www.autamedica.com') } as Parameters<typeof sitemap>[0]);
    const xml = await response.text();
    expect(db.from).toHaveBeenCalledWith('vademecum_active_ingredients');
    for (const prefix of ['', 'as_source.', 'as_target.']) {
      expect(db.eq).toHaveBeenCalledWith(`${prefix}publication_status`, 'approved_published');
      expect(db.eq).toHaveBeenCalledWith(`${prefix}validation_status`, 'validated');
    }
    expect(xml.match(/principios-activos\//g)).toHaveLength(2);
    expect(xml).toContain('/principios-activos/etanol</loc>');
    expect(xml).toContain('/principios-activos/metoprolol</loc>');
    expect(xml).toContain('/interacciones/etanol-y-metoprolol</loc>');
    expect(xml).not.toContain('/principios-activos/unused');
  });

  it('links both drug endpoints but never expands a family into individual drugs', async () => {
    db.overrideTypes.mockResolvedValue({ data: [ethanol, metoprolol], count: 2 });
    const both = await fetchInteractionHubs(null, pair);
    expect(db.in).toHaveBeenCalledWith('id', [ethanol.id, metoprolol.id]);
    expect(both?.map(hub => hub.id)).toEqual([ethanol.id, metoprolol.id]);
    const source = await fetchInteractionHubs(null, family);
    expect(db.in).toHaveBeenCalledWith('id', [ethanol.id]);
    expect(source?.map(hub => hub.id)).toEqual([ethanol.id]);
  });

  it('uses exact IDs, canonical RPC slugs and identical visible and structured lists', async () => {
    const page = await fetchHubPage(null, 'metoprolol');
    expect(db.in).toHaveBeenCalledWith('id', [metoprolol.id]);
    expect(db.rpc).toHaveBeenCalledWith('list_public_vademecum_interactions', expect.objectContaining({
      p_search: metoprolol.inn_es,
    }));
    expect(page?.canonical).toBe('https://www.autamedica.com/vademecum/principios-activos/metoprolol');
    expect(page?.lastmod).toBe(updated_at);
    expect(page?.schema.about).toEqual({ '@type': 'MedicalEntity', name: 'Metoprolol' });
    expect(page?.schema.url).toBe(page?.canonical);
    expect(page?.interactions).toHaveLength(1);
    expect(page?.interactions[0].consequence).toBe(pair.clinical_consequence);
    expect(page?.schema.mainEntity.itemListElement).toEqual([{
      '@type': 'ListItem', position: 1, name: 'Etanol + Metoprolol',
      url: 'https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol',
    }]);

    db.overrideTypes.mockResolvedValue({ data: [ethanol], count: 1 });
    const trigger = await fetchHubPage(null, 'etanol');
    expect(trigger?.schema.about).toEqual({ '@type': 'MedicalEntity', name: 'Etanol' });
    expect(trigger?.schema.mainEntity.numberOfItems).toBe(2);
    expect(trigger?.interactions[1].name).toBe('Etanol + Familia de prueba');
    expect(trigger?.title).not.toBe(page?.title);
    expect(trigger?.description).not.toBe(page?.description);
  });

  it('keeps the search on later RPC pages and ignores matches in free text', async () => {
    const mentions = Array.from({ length: 100 }, (_, index) => ({
      ...family, id: `mention-${index}`, clinical_consequence: metoprolol.inn_es,
    }));
    db.rpc
      .mockResolvedValueOnce({ data: { items: mentions, total: 101 } })
      .mockResolvedValueOnce({ data: { items: [pair], total: 101 } });
    const page = await fetchHubPage(null, 'metoprolol');
    expect(db.rpc).toHaveBeenLastCalledWith('list_public_vademecum_interactions', expect.objectContaining({
      p_search: metoprolol.inn_es, p_offset: 100,
    }));
    expect(page?.interactions.map(item => item.name)).toEqual(['Etanol + Metoprolol']);
  });

  it('distinguishes missing or empty hubs from temporary failures and incomplete results', async () => {
    expect(await fetchHubPage(null, '../metoprolol')).toBeUndefined();
    expect(db.from).not.toHaveBeenCalled();
    db.overrideTypes.mockResolvedValueOnce({ data: [], count: 0 });
    expect(await fetchHubPage(null, 'unknown')).toBeUndefined();
    db.overrideTypes.mockResolvedValueOnce({ data: [{ ...metoprolol, as_target: [] }], count: 1 });
    expect(await fetchHubPage(null, 'metoprolol')).toBeUndefined();
    expect(db.rpc).not.toHaveBeenCalled();
    db.rpc.mockResolvedValueOnce({ data: { items: [family], total: 1 } });
    expect(await fetchHubPage(null, 'metoprolol')).toBeNull();
    db.overrideTypes.mockResolvedValueOnce({ data: null, count: null });
    expect(await fetchHubPage(null, 'metoprolol')).toBeNull();
  });
});
