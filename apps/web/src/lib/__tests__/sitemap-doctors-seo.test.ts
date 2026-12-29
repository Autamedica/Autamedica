import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as sitemap } from '../../pages/sitemap.xml';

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
vi.mock('@autamedica/shared', () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('sitemap.xml clean physician profile URLs (#1368)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.overrideTypes.mockResolvedValue({ data: [], count: 0 });
  });

  it('emits clean doctor URLs without UUIDs using persisted public_profile_slug and collision-safe fallback', async () => {
    const id1 = '550e8400-e29b-41d4-a716-446655440011';
    const id2 = '550e8400-e29b-41d4-a716-446655440022';
    const id3 = '550e8400-e29b-41d4-a716-446655440033';

    db.rpc.mockResolvedValueOnce({
      data: {
        interactions: [{ slug: 'etanol-y-metoprolol', lastmod: '2026-12-28T00:00:00.000Z' }],
        doctors: [
          {
            id: id1,
            public_profile_slug: 'matheus-castro-neves',
            care_country: 'BR',
            first_name: 'Matheus',
            last_name: 'Castro Neves',
            lastmod: '2026-12-28T10:00:00.000Z',
          },
          {
            id: id2,
            care_country: 'AR',
            first_name: 'Juan',
            last_name: 'Pérez',
            lastmod: '2026-12-28T11:00:00.000Z',
          },
          {
            id: id3,
            care_country: 'AR',
            first_name: 'Juan',
            last_name: 'Pérez',
            lastmod: '2026-12-28T12:00:00.000Z',
          },
        ],
      },
      error: null,
    });

    const response = await sitemap({
      site: new URL('https://www.autamedica.com'),
    } as Parameters<typeof sitemap>[0]);
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('application/xml');
    expect(xml).toContain('<loc>https://www.autamedica.com/br/medicos/matheus-castro-neves</loc>');
    expect(xml).toContain('<loc>https://www.autamedica.com/ar/medicos/juan-perez</loc>');
    expect(xml).toContain('<loc>https://www.autamedica.com/ar/medicos/juan-perez-2</loc>');
    expect(xml).toContain('<lastmod>2026-12-28T10:00:00.000Z</lastmod>');

    expect(xml).not.toContain(id1);
    expect(xml).not.toContain(id2);
    expect(xml).not.toContain(id3);
  });

  it('deduplicates doctor URLs if an identical persisted slug appears twice', async () => {
    db.rpc.mockResolvedValueOnce({
      data: {
        interactions: [],
        doctors: [
          {
            id: '550e8400-e29b-41d4-a716-446655440044',
            public_profile_slug: 'ana-silva',
            care_country: 'BR',
            first_name: 'Ana',
            last_name: 'Silva',
            lastmod: '2026-12-28T09:00:00.000Z',
          },
          {
            id: '550e8400-e29b-41d4-a716-446655440044',
            public_profile_slug: 'ana-silva',
            care_country: 'BR',
            first_name: 'Ana',
            last_name: 'Silva',
            lastmod: '2026-12-28T09:00:00.000Z',
          },
        ],
      },
      error: null,
    });

    const response = await sitemap({
      site: new URL('https://www.autamedica.com'),
    } as Parameters<typeof sitemap>[0]);
    const xml = await response.text();

    expect(xml.match(/\/br\/medicos\/ana-silva<\/loc>/g)).toHaveLength(1);
  });
});
