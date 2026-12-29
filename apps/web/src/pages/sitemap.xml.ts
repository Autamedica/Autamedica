import type { APIRoute } from 'astro';
import { fetchIngredientHubs } from '@/lib/vademecum-hubs';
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

const VADEMECUM_INDEX_ALTERNATES = buildVademecumHubHreflangAlternates('index');
const VADEMECUM_METHODOLOGY_ALTERNATES = buildVademecumHubHreflangAlternates('methodology');
const VADEMECUM_DATA_ALTERNATES = buildVademecumHubHreflangAlternates('data');

const ROUTES: Array<{
  path: string;
  priority: string;
  changefreq: string;
  lastmod?: string;
  alternates?: Array<{ lang: string; href: string }>;
}> = [
  { path: '/', priority: '1.0', changefreq: 'daily' },
  { path: '/vademecum', priority: '0.90', changefreq: 'daily', lastmod: '2026-12-28T00:00:00.000Z', alternates: VADEMECUM_INDEX_ALTERNATES },
  { path: '/vademecum/metodologia', priority: '0.80', changefreq: 'weekly', lastmod: '2026-12-28T00:00:00.000Z', alternates: VADEMECUM_METHODOLOGY_ALTERNATES },
  { path: '/vademecum/datos', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-28T00:00:00.000Z', alternates: VADEMECUM_DATA_ALTERNATES },
  { path: '/vademecum/embeber', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-28T00:00:00.000Z' },
  { path: '/br/vademecum', priority: '0.90', changefreq: 'daily', lastmod: '2026-12-28T00:00:00.000Z', alternates: VADEMECUM_INDEX_ALTERNATES },
  { path: '/br/vademecum/metodologia', priority: '0.80', changefreq: 'weekly', lastmod: '2026-12-28T00:00:00.000Z', alternates: VADEMECUM_METHODOLOGY_ALTERNATES },
  { path: '/br/vademecum/dados', priority: '0.85', changefreq: 'weekly', lastmod: '2026-12-28T00:00:00.000Z', alternates: VADEMECUM_DATA_ALTERNATES },
  { path: '/nosotros', priority: '0.9', changefreq: 'monthly' },
  { path: '/patients', priority: '0.9', changefreq: 'weekly' },
  { path: '/doctors', priority: '0.9', changefreq: 'weekly' },
  { path: '/companies', priority: '0.8', changefreq: 'weekly' },
  { path: '/platform', priority: '0.7', changefreq: 'weekly' },

  // Landings regionales de receta electrónica — Argentina y Brasil
  { path: '/ar/medicos/receta-electronica', priority: '0.95', changefreq: 'weekly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/pacientes/receta-digital', priority: '0.9', changefreq: 'weekly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/medicos/prescricao-eletronica', priority: '0.95', changefreq: 'weekly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/pacientes/receita-digital', priority: '0.9', changefreq: 'weekly', lastmod: '2026-11-29T00:00:00.000Z' },

  // SEO Landing Pages
  { path: '/telemedicina-argentina', priority: '0.85', changefreq: 'weekly' },
  { path: '/consulta-medica-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/videoconsulta-medica', priority: '0.90', changefreq: 'daily' },
  { path: '/guardia-medica-online', priority: '0.90', changefreq: 'daily' },
  { path: '/consulta-medica-en-farmacia', priority: '0.85', changefreq: 'weekly' },
  { path: '/especialidades', priority: '0.8', changefreq: 'weekly' },
  { path: '/medico-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/turno-medico-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/psicologo-online', priority: '0.8', changefreq: 'weekly' },
  { path: '/psiquiatra-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/cardiologo-online', priority: '0.8', changefreq: 'weekly' },
  { path: '/dermatologo-online', priority: '0.8', changefreq: 'weekly' },
  { path: '/pediatra-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/gastroenterologo-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/neurologo-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/medico-clinico-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/receta-medica-online', priority: '0.85', changefreq: 'weekly' },
  { path: '/receta-electronica', priority: '0.8', changefreq: 'weekly' },
  { path: '/dolor-de-pecho', priority: '0.85', changefreq: 'weekly' },
  { path: '/fiebre-en-adultos', priority: '0.8', changefreq: 'weekly' },
  { path: '/dolor-de-garganta', priority: '0.90', changefreq: 'weekly' },
  { path: '/tos-persistente', priority: '0.90', changefreq: 'weekly' },
  { path: '/dolor-de-cabeza', priority: '0.90', changefreq: 'weekly' },
  { path: '/dolor-de-estomago', priority: '0.90', changefreq: 'weekly' },
  { path: '/ansiedad-sintomas-cuando-consultar', priority: '0.8', changefreq: 'weekly' },
  { path: '/dolor-de-espalda', priority: '0.85', changefreq: 'weekly' },
  { path: '/hipertension-control', priority: '0.85', changefreq: 'weekly' },
  { path: '/diabetes-control', priority: '0.85', changefreq: 'weekly' },
  { path: '/depresion-sintomas', priority: '0.85', changefreq: 'weekly' },
  // Cluster Certificados Médicos
  { path: '/certificados-medicos', priority: '0.90', changefreq: 'weekly' },
  { path: '/certificado-medico-online', priority: '0.90', changefreq: 'weekly' },
  { path: '/justificativo-medico', priority: '0.85', changefreq: 'weekly' },
  { path: '/constancia-atencion-medica', priority: '0.85', changefreq: 'weekly' },
  { path: '/certificado-medico-laboral', priority: '0.85', changefreq: 'weekly' },
  { path: '/certificado-medico-reposo', priority: '0.85', changefreq: 'weekly' },
  { path: '/certificado-medico-escolar', priority: '0.80', changefreq: 'weekly' },
  { path: '/certificado-aptitud-fisica', priority: '0.85', changefreq: 'weekly' },

  // Canales On-Demand & Recetas
  { path: '/receta-digital', priority: '0.90', changefreq: 'daily' },
  { path: '/guardia-medica-en-farmacia', priority: '0.85', changefreq: 'weekly' },
  { path: '/consulta-medica-express', priority: '0.85', changefreq: 'weekly' },
  { path: '/medico-de-guardia-online', priority: '0.90', changefreq: 'daily' },

  // Legal and regulatory
  { path: '/ley-27553-telemedicina', priority: '0.80', changefreq: 'monthly' },

  // Blog
  { path: '/blog', priority: '0.85', changefreq: 'weekly' },
  { path: '/blog/vacuna-antigripal-h3n2-2026', priority: '0.80', changefreq: 'monthly' },
  { path: '/blog/telemedicina-cardiologia', priority: '0.75', changefreq: 'monthly' },
  { path: '/blog/guia-consulta-medica-online', priority: '0.75', changefreq: 'monthly' },
  { path: '/blog/acceso-especialistas-provincias', priority: '0.75', changefreq: 'monthly' },
  { path: '/blog/telemedicina-revolucion-salud', priority: '0.75', changefreq: 'monthly' },
  { path: '/blog/5-senales-alerta-cardiaca', priority: '0.7', changefreq: 'monthly' },
  { path: '/blog/ansiedad-cronica-herramientas', priority: '0.7', changefreq: 'monthly' },
  { path: '/blog/dermatologia-acne-adulto', priority: '0.7', changefreq: 'monthly' },
  { path: '/blog/historia-clinica-digital', priority: '0.7', changefreq: 'monthly' },
  { path: '/blog/certificado-medico-digital-validez', priority: '0.8', changefreq: 'monthly' },
  { path: '/blog/empleador-rechaza-certificado-medico-telemedicina-validez', priority: '0.85', changefreq: 'monthly' },
  { path: '/blog/certificados-medicos-truchos-telegram-peligros-legales', priority: '0.85', changefreq: 'monthly' },
  { path: '/blog/constancia-atencion-guardia-vs-certificado-reposo-diferencia', priority: '0.85', changefreq: 'monthly' },
  { path: '/blog/receta-clonazepam-psicofarmacos-urgente-argentina', priority: '0.85', changefreq: 'monthly' },
  { path: '/blog/licencia-psiquiatrica-burnout-diagnostico-reservado-trabajo', priority: '0.85', changefreq: 'monthly' },
  { path: '/blog/por-que-farmacias-rechazan-recetas-whatsapp-pdf-decreto-63', priority: '0.85', changefreq: 'monthly' },
  { path: '/blog/calculadora-dosis-pediatrica-paracetamol-ibuprofeno-peso', priority: '0.85', changefreq: 'monthly' },

  // Clúster regional de recetas electrónicas — 10 artículos nuevos
  { path: '/ar/blog/guia-receta-electronica-argentina', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/renapdis-plataformas-receta-electronica', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/cuir-clave-unica-identificacion-receta', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/receta-electronica-validar-farmacia', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/software-receta-electronica-profesionales', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/gripe-a-sintomas-cuando-consultar', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/glucemia-alta-hiperglucemia-sintomas', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/prostata-sintomas-cuando-consultar', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/gastritis-sintomas-causas-senales-alerta', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/mpox-viruela-simica-sintomas-prevencion-argentina', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/acv-sintomas-como-actuar', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/enfermedad-renal-cronica-deteccion-riesgo', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/infeccion-urinaria-sintomas-cuando-consultar', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/conjuntivitis-sintomas-cuidados', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/ar/blog/apendicitis-sintomas-dolor-abdominal', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/prescricao-eletronica-no-brasil', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/assinatura-digital-receita-medica', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/sncr-integracao-prescricao-eletronica', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/receita-controle-especial-digital', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/software-prescricao-eletronica-medicos', priority: '0.85', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog', priority: '0.85', changefreq: 'weekly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/sintomas-infarto-como-agir', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/diabetes-sintomas-diagnostico', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/pancreatite-sintomas-dor-abdominal', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/conjuntivite-sintomas-cuidados', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/lupus-sintomas-diagnostico', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/virose-sintomas-hidratacao', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/labirintite-tontura-sinais-alerta', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/apendicite-sintomas-dor-lado-direito', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/covid-sintomas-gravidade-prevencao', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },
  { path: '/br/blog/caxumba-sintomas-vacina-prevencao', priority: '0.78', changefreq: 'monthly', lastmod: '2026-11-29T00:00:00.000Z' },

  // SEO FAQ Articles (People Also Ask - Google)
  { path: '/blog/que-hizo-el-protomedicato', priority: '0.75', changefreq: 'monthly' },
  { path: '/blog/que-es-r1-r2-r3-r4-en-medicina', priority: '0.75', changefreq: 'monthly' },
  { path: '/blog/que-dice-la-ley-26529', priority: '0.80', changefreq: 'monthly' },
  { path: '/blog/cuales-son-los-3-tipos-de-telemedicina', priority: '0.85', changefreq: 'monthly' },

  { path: '/privacidad', priority: '0.4', changefreq: 'yearly' },
  { path: '/terms', priority: '0.4', changefreq: 'yearly' },
];

const FALLBACK_LASTMOD = '2026-02-22T00:00:00.000Z';

function resolveLastmod(): string {
  const raw = import.meta.env.PUBLIC_SITEMAP_LASTMOD ?? FALLBACK_LASTMOD;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? FALLBACK_LASTMOD : parsed.toISOString();
}

function buildSitemapXml(
  base: URL,
  dynamicUrls: SitemapUrlEntry[],
): string {
  const lastmod = resolveLastmod();

  const staticEntries: SitemapUrlEntry[] = ROUTES.map((entry) => ({
    urlPath: entry.path,
    priority: entry.priority,
    changefreq: entry.changefreq,
    lastmod: entry.lastmod,
    alternates: entry.alternates,
  }));

  return buildSitemapXmlDocument(base, [...staticEntries, ...dynamicUrls], lastmod);
}

export const GET: APIRoute = async ({ site, locals }) => {
  const siteUrl = site ?? new URL('https://www.autamedica.com');
  const env = locals?.runtime?.env;
  const [dynamicEntries, hubs] = await Promise.all([
    fetchPublicVademecumSitemapEntries(env),
    fetchIngredientHubs(env),
  ]);
  const dynamicUrls: SitemapUrlEntry[] = [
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

  return new Response(buildSitemapXml(siteUrl, dynamicUrls), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': hubs ? 'public, max-age=900, s-maxage=1800, stale-while-revalidate=3600' : 'no-store',
    },
  });
};
