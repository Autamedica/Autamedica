import type { APIRoute } from 'astro';
import { CANONICAL_PUBLIC_ORIGIN } from '@/lib/seo-indexation';
import { fetchChapterHubs, fetchIngredientHubs } from '@/lib/vademecum-hubs';
import {
  fetchPublicVademecumSitemapEntries,
  resolveCleanDoctorSlugs,
} from '@/lib/vademecum-public';
import {
  buildSitemapXmlDocument,
  buildVademecumDynamicSitemapEntries,
  buildVademecumHubHreflangAlternates,
  type SitemapUrlEntry,
} from '@/lib/vademecum-pt-br';

export const prerender = false;

export const SITEMAP_SECTIONS = ['pages', 'blog', 'vademecum', 'medicos'] as const;
export type SitemapSection = (typeof SITEMAP_SECTIONS)[number];
type StaticSitemapSection = 'pages' | 'blog' | 'vademecum';

export function isSitemapSection(value: string): value is SitemapSection {
  return (SITEMAP_SECTIONS as readonly string[]).includes(value);
}

const VADEMECUM_INDEX_ALTERNATES = buildVademecumHubHreflangAlternates('index');
const VADEMECUM_METHODOLOGY_ALTERNATES = buildVademecumHubHreflangAlternates('methodology');
const VADEMECUM_DATA_ALTERNATES = buildVademecumHubHreflangAlternates('data');

const BASELINE_STATIC_LASTMOD = '2026-11-26T17:47:53.000Z';

type StaticRouteDefinition = {
  path: string;
  section?: StaticSitemapSection;
  priority: string;
  changefreq: string;
  lastmod?: string;
  alternates?: Array<{ lang: string; href: string }>;
};

type SitemapRoute = {
  path: string;
  section: StaticSitemapSection;
  priority: string;
  changefreq: string;
  lastmod: string;
  alternates?: Array<{ lang: string; href: string }>;
};

function resolveStaticSitemapSection(routePath: string): StaticSitemapSection {
  if (
    routePath === '/vademecum' ||
    routePath.startsWith('/vademecum/') ||
    routePath === '/br/vademecum' ||
    routePath.startsWith('/br/vademecum/')
  ) {
    return 'vademecum';
  }
  if (
    routePath === '/blog' ||
    routePath.startsWith('/blog/') ||
    routePath === '/ar/blog' ||
    routePath.startsWith('/ar/blog/') ||
    routePath === '/br/blog' ||
    routePath.startsWith('/br/blog/')
  ) {
    return 'blog';
  }
  return 'pages';
}

const ROUTE_DEFINITIONS: StaticRouteDefinition[] = [
  // Core & Vademecum hubs
  { path: '/', section: 'pages', priority: '1.0', changefreq: 'daily', lastmod: '2026-12-23T14:43:54.000Z' },
  { path: '/vademecum', section: 'vademecum', priority: '0.90', changefreq: 'daily', lastmod: '2026-12-29T00:22:22.000Z', alternates: VADEMECUM_INDEX_ALTERNATES },
  { path: '/vademecum/capitulos', section: 'vademecum', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-29T05:45:00.000Z' },
  { path: '/vademecum/metodologia', section: 'vademecum', priority: '0.80', changefreq: 'weekly', lastmod: '2026-12-29T00:22:22.000Z', alternates: VADEMECUM_METHODOLOGY_ALTERNATES },
  { path: '/vademecum/datos', section: 'vademecum', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-29T00:22:22.000Z', alternates: VADEMECUM_DATA_ALTERNATES },
  { path: '/vademecum/embeber', section: 'vademecum', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-28T23:00:54.000Z' },
  { path: '/br/vademecum', section: 'vademecum', priority: '0.90', changefreq: 'daily', lastmod: '2026-12-29T00:22:22.000Z', alternates: VADEMECUM_INDEX_ALTERNATES },
  { path: '/br/vademecum/metodologia', section: 'vademecum', priority: '0.80', changefreq: 'weekly', lastmod: '2026-12-29T00:22:22.000Z', alternates: VADEMECUM_METHODOLOGY_ALTERNATES },
  { path: '/br/vademecum/dados', section: 'vademecum', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-29T00:22:22.000Z', alternates: VADEMECUM_DATA_ALTERNATES },
  { path: '/nosotros', section: 'pages', priority: '0.9', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/patients', section: 'pages', priority: '0.9', changefreq: 'weekly', lastmod: '2026-12-22T17:56:29.000Z' },
  { path: '/doctors', section: 'pages', priority: '0.9', changefreq: 'weekly', lastmod: '2026-12-03T04:35:19.000Z' },
  { path: '/companies', section: 'pages', priority: '0.8', changefreq: 'weekly', lastmod: '2026-12-03T04:35:19.000Z' },
  { path: '/platform', section: 'pages', priority: '0.7', changefreq: 'weekly', lastmod: '2026-12-03T04:35:19.000Z' },
  { path: '/brasileiro-na-argentina', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },

  // Landings regionales de receta electrónica — Argentina y Brasil
  { path: '/ar/medicos/receta-electronica', section: 'pages', priority: '0.95', changefreq: 'weekly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/ar/pacientes/receta-digital', section: 'pages', priority: '0.9', changefreq: 'weekly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/br/medicos/prescricao-eletronica', section: 'pages', priority: '0.95', changefreq: 'weekly', lastmod: '2026-12-29T00:22:22.000Z' },
  { path: '/br/pacientes/receita-digital', section: 'pages', priority: '0.9', changefreq: 'weekly', lastmod: '2026-12-29T00:22:22.000Z' },

  // SEO Landing Pages
  { path: '/telemedicina-argentina', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/consulta-medica-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-13T23:17:32.000Z' },
  { path: '/videoconsulta-medica', section: 'pages', priority: '0.90', changefreq: 'daily', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/guardia-medica-online', section: 'pages', priority: '0.90', changefreq: 'daily', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/consulta-medica-en-farmacia', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/especialidades', section: 'pages', priority: '0.8', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/medico-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/turno-medico-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/psicologo-online', section: 'pages', priority: '0.8', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/psiquiatra-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/cardiologo-online', section: 'pages', priority: '0.8', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/dermatologo-online', section: 'pages', priority: '0.8', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/pediatra-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/gastroenterologo-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/neurologo-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/medico-clinico-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/receta-medica-online', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/receta-electronica', section: 'pages', priority: '0.8', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/dolor-de-pecho', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/fiebre-en-adultos', section: 'pages', priority: '0.8', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/dolor-de-garganta', section: 'pages', priority: '0.90', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/tos-persistente', section: 'pages', priority: '0.90', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/dolor-de-cabeza', section: 'pages', priority: '0.90', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/dolor-de-estomago', section: 'pages', priority: '0.90', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/ansiedad-sintomas-cuando-consultar', section: 'pages', priority: '0.8', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/dolor-de-espalda', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/hipertension-control', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/diabetes-control', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/depresion-sintomas', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },

  // Cluster Certificados Médicos
  { path: '/certificados-medicos', section: 'pages', priority: '0.90', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/certificado-medico-online', section: 'pages', priority: '0.90', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/justificativo-medico', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/constancia-atencion-medica', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/certificado-medico-laboral', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/certificado-medico-reposo', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/certificado-medico-escolar', section: 'pages', priority: '0.80', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/certificado-aptitud-fisica', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },

  // Canales On-Demand & Recetas
  { path: '/receta-digital', section: 'pages', priority: '0.90', changefreq: 'daily', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/guardia-medica-en-farmacia', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/consulta-medica-express', section: 'pages', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/medico-de-guardia-online', section: 'pages', priority: '0.90', changefreq: 'daily', lastmod: '2026-12-05T22:45:38.000Z' },

  // Legal and regulatory
  { path: '/ley-27553-telemedicina', section: 'pages', priority: '0.80', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },

  // Blog
  { path: '/blog', section: 'blog', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/blog/vacuna-antigripal-h3n2-2026', section: 'blog', priority: '0.80', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/telemedicina-cardiologia', section: 'blog', priority: '0.75', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/guia-consulta-medica-online', section: 'blog', priority: '0.75', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/acceso-especialistas-provincias', section: 'blog', priority: '0.75', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/telemedicina-revolucion-salud', section: 'blog', priority: '0.75', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/5-senales-alerta-cardiaca', section: 'blog', priority: '0.7', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/ansiedad-cronica-herramientas', section: 'blog', priority: '0.7', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/dermatologia-acne-adulto', section: 'blog', priority: '0.7', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/historia-clinica-digital', priority: '0.7', changefreq: 'monthly' },
  { path: '/blog/certificado-medico-digital-validez', section: 'blog', priority: '0.8', changefreq: 'monthly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/blog/empleador-rechaza-certificado-medico-telemedicina-validez', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/certificados-medicos-truchos-telegram-peligros-legales', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/constancia-atencion-guardia-vs-certificado-reposo-diferencia', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/receta-clonazepam-psicofarmacos-urgente-argentina', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/blog/licencia-psiquiatrica-burnout-diagnostico-reservado-trabajo', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/por-que-farmacias-rechazan-recetas-whatsapp-pdf-decreto-63', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-12-05T22:45:38.000Z' },
  { path: '/blog/calculadora-dosis-pediatrica-paracetamol-ibuprofeno-peso', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },

  // Clúster regional de recetas electrónicas — AR & BR
  { path: '/ar/blog/guia-receta-electronica-argentina', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/ar/blog/renapdis-plataformas-receta-electronica', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/ar/blog/cuir-clave-unica-identificacion-receta', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/ar/blog/receta-electronica-validar-farmacia', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/ar/blog/software-receta-electronica-profesionales', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/ar/blog', section: 'blog', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/gripe-a-sintomas-cuando-consultar', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/glucemia-alta-hiperglucemia-sintomas', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/prostata-sintomas-cuando-consultar', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/gastritis-sintomas-causas-senales-alerta', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/mpox-viruela-simica-sintomas-prevencion-argentina', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/acv-sintomas-como-actuar', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/enfermedad-renal-cronica-deteccion-riesgo', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/infeccion-urinaria-sintomas-cuando-consultar', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/conjuntivitis-sintomas-cuidados', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/ar/blog/apendicitis-sintomas-dolor-abdominal', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/prescricao-eletronica-no-brasil', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/br/blog/assinatura-digital-receita-medica', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/br/blog/sncr-integracao-prescricao-eletronica', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/br/blog/receita-controle-especial-digital', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/br/blog/software-prescricao-eletronica-medicos', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T08:32:33.000Z' },
  { path: '/br/blog', section: 'blog', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-29T00:22:22.000Z' },
  { path: '/br/blog/sintomas-infarto-como-agir', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/diabetes-sintomas-diagnostico', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/pancreatite-sintomas-dor-abdominal', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/conjuntivite-sintomas-cuidados', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/lupus-sintomas-diagnostico', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/virose-sintomas-hidratacao', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/labirintite-tontura-sinais-alerta', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/apendicite-sintomas-dor-lado-direito', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/covid-sintomas-gravidade-prevencao', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },
  { path: '/br/blog/caxumba-sintomas-vacina-prevencao', section: 'blog', priority: '0.78', changefreq: 'monthly', lastmod: '2026-12-01T19:45:43.000Z' },

  // SEO FAQ Articles (People Also Ask - Google)
  { path: '/blog/que-hizo-el-protomedicato', section: 'blog', priority: '0.75', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/que-es-r1-r2-r3-r4-en-medicina', section: 'blog', priority: '0.75', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/que-dice-la-ley-26529', section: 'blog', priority: '0.80', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/blog/cuales-son-los-3-tipos-de-telemedicina', section: 'blog', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-26T17:47:53.000Z' },

  { path: '/privacidad', section: 'pages', priority: '0.4', changefreq: 'yearly', lastmod: '2026-11-26T17:47:53.000Z' },
  { path: '/terms', section: 'pages', priority: '0.4', changefreq: 'yearly', lastmod: '2026-11-26T17:47:53.000Z' },
];

export const ROUTES: SitemapRoute[] = ROUTE_DEFINITIONS.map((route) => ({
  ...route,
  section: route.section ?? resolveStaticSitemapSection(route.path),
  lastmod: route.lastmod ?? BASELINE_STATIC_LASTMOD,
}));

export function resolveLatestLastmod(
  entries: ReadonlyArray<{ lastmod?: string }>,
  defaultLastmod = '2026-12-29T00:22:22.000Z',
): string {
  let latestMs = Number.NEGATIVE_INFINITY;
  let latestIso: string | null = null;
  for (const entry of entries) {
    if (!entry.lastmod) continue;
    const parsed = new Date(entry.lastmod);
    const time = parsed.getTime();
    if (!Number.isNaN(time) && time > latestMs) {
      latestMs = time;
      latestIso = parsed.toISOString();
    }
  }
  return latestIso ?? defaultLastmod;
}

function toSitemapEntry(entry: (typeof ROUTES)[number]): SitemapUrlEntry {
  return {
    urlPath: entry.path,
    priority: entry.priority,
    changefreq: entry.changefreq,
    lastmod: entry.lastmod,
    alternates: entry.alternates,
  };
}

export async function buildSectionSitemapEntries(
  section: SitemapSection,
  env: Record<string, unknown> | null | undefined,
): Promise<{ entries: SitemapUrlEntry[]; cacheable: boolean }> {
  if (section === 'pages' || section === 'blog') {
    return {
      entries: ROUTES.filter((route) => route.section === section).map(toSitemapEntry),
      cacheable: true,
    };
  }

  if (section === 'medicos') {
    const dynamicEntries = await fetchPublicVademecumSitemapEntries(env);
    return {
      entries: resolveCleanDoctorSlugs(dynamicEntries.doctors).map((doctor) => ({
        urlPath: doctor.href,
        priority: '0.75',
        changefreq: 'weekly',
        lastmod: doctor.lastmod,
      })),
      cacheable: true,
    };
  }

  const [dynamicEntries, hubs] = await Promise.all([
    fetchPublicVademecumSitemapEntries(env),
    fetchIngredientHubs(env),
  ]);
  const chapterHubs = await fetchChapterHubs(env);
  const vademecumStatic = ROUTES.filter((route) => route.section === 'vademecum').map(toSitemapEntry);
  return {
    entries: [
      ...vademecumStatic,
      ...(chapterHubs ?? []).map((chapter) => ({
        urlPath: chapter.href,
        priority: '0.85',
        changefreq: 'weekly',
        lastmod: chapter.lastmod,
      })),
      ...(hubs ?? []).map((hub) => ({
        urlPath: hub.href,
        priority: '0.85',
        changefreq: 'weekly',
        lastmod: hub.lastmod,
      })),
      ...buildVademecumDynamicSitemapEntries(dynamicEntries.interactions),
    ],
    cacheable: Boolean(hubs && chapterHubs),
  };
}

export function getStaticSectionLastmod(section: StaticSitemapSection): string {
  return resolveLatestLastmod(ROUTES.filter((route) => route.section === section));
}

export const GET: APIRoute = async ({ site, locals }) => {
  const siteUrl = site ?? new URL(CANONICAL_PUBLIC_ORIGIN);
  const env = locals?.runtime?.env;
  const [dynamicEntries, hubs] = await Promise.all([
    fetchPublicVademecumSitemapEntries(env),
    fetchIngredientHubs(env),
  ]);
  const chapterHubs = await fetchChapterHubs(env);

  const staticEntries: SitemapUrlEntry[] = ROUTES.map(toSitemapEntry);
  const dynamicUrls: SitemapUrlEntry[] = [
    ...(chapterHubs ?? []).map((chapter) => ({
      urlPath: chapter.href,
      priority: '0.85',
      changefreq: 'weekly',
      lastmod: chapter.lastmod,
    })),
    ...(hubs ?? []).map((hub) => ({
      urlPath: hub.href,
      priority: '0.85',
      changefreq: 'weekly',
      lastmod: hub.lastmod,
    })),
    ...buildVademecumDynamicSitemapEntries(dynamicEntries.interactions),
    ...resolveCleanDoctorSlugs(dynamicEntries.doctors).map((doctor) => ({
      urlPath: doctor.href,
      priority: '0.75',
      changefreq: 'weekly',
      lastmod: doctor.lastmod,
    })),
  ];

  const allEntries = [...staticEntries, ...dynamicUrls];
  const fallbackLastmod = resolveLatestLastmod(staticEntries);

  return new Response(buildSitemapXmlDocument(siteUrl, allEntries, fallbackLastmod), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': hubs && chapterHubs ? 'public, max-age=900, s-maxage=1800, stale-while-revalidate=3600' : 'no-store',
    },
  });
};
