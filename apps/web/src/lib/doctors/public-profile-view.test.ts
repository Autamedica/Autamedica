import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildCleanDoctorBaseSlug,
  buildCleanDoctorProfileHref,
  buildPublicPhysicianEntityFields,
  buildPublicPhysicianStructuredData,
  dedupeCertificationsAgainstFocus,
  extractLegacyDoctorUuid,
  formatDisplayName,
  formatJurisdictionLocation,
  formatSpecialtyLabel,
  getPublicProfileCredentials,
  getVisibleProfileSections,
  isTestimonialsEnabled,
  isValidCleanDoctorSlug,
  resolveCleanDoctorSlugs,
  shouldShowConsultationCta,
  shouldShowTestimonials,
  toPublicDoctorValidations,
  toVerifiedTestimonials,
  toEditorialEntries,
  toStringEntries,
} from './public-profile-view';

describe('public doctor profile view model', () => {
  it('formats only AR MN/MP credentials', () => {
    const credentials = getPublicProfileCredentials({
      care_country: 'AR',
      licenses: [
        { license_type: 'MN', license_number: '12345' },
        { license_type: 'MP', license_number: '67890' },
        { license_type: 'CRM', license_number: 'ignored' },
      ],
      rqe_number: 'not-public-in-AR',
    });

    expect(credentials).toEqual({
      licenses: ['MN 12345', 'MP 67890'],
      rqe: '',
      verified: true,
    });
  });

  it('formats BR CRM by UF and keeps RQE separate from verified CRM', () => {
    const credentials = getPublicProfileCredentials({
      care_country: 'BR',
      uf_brazil: 'rs',
      licenses: [{ license_type: 'CRM', license_number: '123456' }],
      rqe_number: '98765',
    });

    expect(credentials).toEqual({
      licenses: ['CRM/RS 123456'],
      rqe: '98765',
      verified: true,
    });
  });

  it('hides all optional sections for a minimum profile', () => {
    expect(getVisibleProfileSections({
      care_country: 'AR',
      bio: null,
      years_experience: 0,
      education: [],
      certifications: [],
      clinical_focus_areas: [],
      professional_experience: [],
      academic_activity: [],
      licenses: [{ license_type: 'MN', license_number: '321' }],
    })).toEqual({
      practice: false,
      education: false,
      experience: false,
      academic: false,
      verification: true,
    });
  });

  it('renders optional sections only when real content exists', () => {
    expect(getVisibleProfileSections({
      care_country: 'BR',
      bio: 'Cardiologia clínica.',
      years_experience: 12,
      education: [{ degree: 'Medicina', university: 'UFRGS', year: '2010' }],
      certifications: [],
      clinical_focus_areas: ['Hipertensão'],
      professional_experience: [{ hospital: 'Hospital Regional', position: 'Médico' }],
      academic_activity: [],
      licenses: [],
    })).toEqual({
      practice: true,
      education: true,
      experience: true,
      academic: false,
      verification: false,
    });
  });

  it('normalizes object and string entries without exposing empty placeholders', () => {
    expect(toEditorialEntries([{ degree: 'Medicina', university: 'UFRGS', year: '2010' }, null]))
      .toEqual([{ title: 'Medicina', institution: 'UFRGS', period: '2010', detail: undefined }]);
    expect(toStringEntries(['Hipertensão', '', { label: 'Prevenção' }]))
      .toEqual(['Hipertensão', 'Prevenção']);
  });
});


describe('jurisdictional verified testimonials', () => {
  const reviews = [
    { comment: 'Explicó el tratamiento con claridad.', created_at: '2026-11-20T12:00:00Z' },
    { comment: 'Fue puntual y escuchó mis dudas.' },
  ];

  it('keeps AR and BR flags independent', () => {
    expect(isTestimonialsEnabled('AR', { AR: true, BR: false })).toBe(true);
    expect(isTestimonialsEnabled('BR', { AR: true, BR: false })).toBe(false);
    expect(isTestimonialsEnabled('AR', {})).toBe(false);
  });

  it('shows testimonials only when that jurisdiction is enabled and verified comments exist', () => {
    const ar = { care_country: 'AR' as const, testimonials: reviews };
    const br = { care_country: 'BR' as const, testimonials: reviews };
    expect(shouldShowTestimonials(ar, { AR: true, BR: false })).toBe(true);
    expect(shouldShowTestimonials(br, { AR: true, BR: false })).toBe(false);
    expect(shouldShowTestimonials(ar, { AR: true })).toBe(true);
    expect(shouldShowTestimonials(ar, { AR: true })).toBe(true);
  });

  it('does not render a testimonial section when no completed-consultation comments are returned', () => {
    expect(shouldShowTestimonials(
      { care_country: 'AR', testimonials: [] },
      { AR: true, BR: true },
    )).toBe(false);
    expect(shouldShowTestimonials(
      { care_country: 'BR', testimonials: [{ comment: '  ' }] },
      { AR: true, BR: true },
    )).toBe(false);
  });

  it('normalizes only non-empty verified comment records', () => {
    expect(toVerifiedTestimonials([
      { comment: '  Buen trato.  ', created_at: '2026-11-20' },
      { comment: '' },
      null,
      { comment: 42 },
    ])).toEqual([{ comment: 'Buen trato.', created_at: '2026-11-20' }]);
  });
});

describe('executive and editorial public profile helpers', () => {
  it('formats ALL-CAPS doctor names cleanly in Title Case while preserving prepositions', () => {
    expect(formatDisplayName('EDUARDO', 'DA ROSA')).toBe('Eduardo da Rosa');
    expect(formatDisplayName('MARÍA', 'DE LA CRUZ')).toBe('María de la Cruz');
    expect(formatDisplayName('Dra. Ana', 'Silva')).toBe('Dra. Ana Silva');
  });

  it('localizes common specialty labels to Brazilian Portuguese', () => {
    expect(formatSpecialtyLabel('Medicina General', true)).toBe('Clínica Médica');
    expect(formatSpecialtyLabel('Medicina General', false)).toBe('Medicina General');
    expect(formatSpecialtyLabel('Cardiología', true)).toBe('Cardiologia');
  });

  it('splits delimited editorial strings into title, institution, and period', () => {
    expect(toEditorialEntries([
      'Fundador — AutaMedica (Argentina y Brasil)',
      'Residência em Clínica Médica — HCPA — 2018-2021',
    ])).toEqual([
      { title: 'Fundador', institution: 'AutaMedica (Argentina y Brasil)' },
      { title: 'Residência em Clínica Médica', institution: 'HCPA', period: '2018-2021' },
    ]);
  });

  it('deduplicates flat certification strings that already appear in clinical focus areas', () => {
    const certifications = toEditorialEntries([
      'Salud digital',
      'Telemedicina',
      'Pós-graduação em Gestão em Saúde — FGV',
    ]);
    expect(dedupeCertificationsAgainstFocus(certifications, ['Salud digital', 'Telemedicina'])).toEqual([
      { title: 'Pós-graduação em Gestão em Saúde', institution: 'FGV' },
    ]);
  });

  it('hides consultation CTAs only when explicitly disabled', () => {
    expect(shouldShowConsultationCta({ care_country: 'BR' })).toBe(true);
    expect(shouldShowConsultationCta({ care_country: 'BR', public_profile_accepts_consultations: true })).toBe(true);
    expect(shouldShowConsultationCta({ care_country: 'BR', public_profile_accepts_consultations: false })).toBe(false);
  });
});

describe('jurisdiction location and vademecum validations (#1093)', () => {
  it('formats jurisdiction location from care_country + uf_brazil / enrollment_jurisdiction without city', () => {
    expect(formatJurisdictionLocation({ care_country: 'BR', uf_brazil: 'rs' })).toBe('RS, Brasil');
    expect(formatJurisdictionLocation({ care_country: 'BR', uf_brazil: null })).toBe('Brasil');
    expect(formatJurisdictionLocation({ care_country: 'AR', enrollment_jurisdiction: 'CABA' })).toBe('CABA, Argentina');
    expect(formatJurisdictionLocation({ care_country: 'AR', enrollment_jurisdiction: null })).toBe('Argentina');
  });

  it('normalizes validated vademecum interactions safely', () => {
    const empty = toPublicDoctorValidations(null);
    expect(empty).toEqual({ total_active: 0, last_validated_at: null, recent: [] });

    const parsed = toPublicDoctorValidations({
      total_active: 2,
      last_validated_at: '2026-12-14T12:00:00Z',
      recent: [
        {
          interaction_id: 'INT-CH27-ETANOL-METOPROLOL',
          slug: 'etanol-y-metoprolol',
          drug_a_name_es: 'Etanol',
          target_type: 'drug',
          target_name_es: 'Metoprolol',
          severity_tier: 'moderate_monitor',
          verdict: 'correct_with_nuance',
          nuance_comment: '  Advertir mareos.  ',
        },
        { interaction_id: '', slug: '' },
      ],
    });
    expect(parsed.total_active).toBe(2);
    expect(parsed.recent).toHaveLength(1);
    expect(parsed.recent[0]?.nuance_comment).toBe('Advertir mareos.');
  });
});

describe('clean public doctor slugs (#1368)', () => {
  const sampleUuid = '550e8400-e29b-41d4-a716-446655440000';

  it('normalizes ES/PT diacritics, handles empty/reserved names, and never emits UUIDs', () => {
    expect(buildCleanDoctorBaseSlug({ first_name: 'Matheus', last_name: 'Castro Neves' }))
      .toBe('matheus-castro-neves');
    expect(buildCleanDoctorBaseSlug({ first_name: 'João', last_name: 'Ávila Gonçalves' }))
      .toBe('joao-avila-goncalves');
    expect(buildCleanDoctorBaseSlug({ first_name: '   ', last_name: null })).toBe('medico');
    expect(buildCleanDoctorBaseSlug({ full_name: 'Receta Electrónica' }))
      .toBe('receta-electronica-medico');
    expect(buildCleanDoctorBaseSlug({ full_name: 'Prescrição Eletrônica' }))
      .toBe('prescricao-eletronica-medico');
  });

  it('extracts legacy UUID suffixes and rejects reserved/UUID slugs', () => {
    expect(extractLegacyDoctorUuid(`matheus-castro-neves-${sampleUuid}`)).toBe(sampleUuid);
    expect(extractLegacyDoctorUuid(sampleUuid.toUpperCase())).toBe(sampleUuid);
    expect(extractLegacyDoctorUuid('matheus-castro-neves')).toBeNull();

    expect(isValidCleanDoctorSlug('matheus-castro-neves')).toBe(true);
    expect(isValidCleanDoctorSlug('matheus-castro-neves-2')).toBe(true);
    expect(isValidCleanDoctorSlug(`matheus-castro-neves-${sampleUuid}`)).toBe(false);
    expect(isValidCleanDoctorSlug('receta-electronica')).toBe(false);
    expect(isValidCleanDoctorSlug('prescricao-eletronica')).toBe(false);
    expect(isValidCleanDoctorSlug('Matheus-Castro')).toBe(false);
  });

  it('builds clean profile hrefs preferring valid persisted slugs', () => {
    expect(buildCleanDoctorProfileHref({
      care_country: 'BR',
      first_name: 'Matheus',
      last_name: 'Castro Neves',
    })).toBe('/br/medicos/matheus-castro-neves');

    expect(buildCleanDoctorProfileHref({
      care_country: 'AR',
      public_profile_slug: 'juan-perez-2',
      first_name: 'Juan',
      last_name: 'Pérez',
    })).toBe('/ar/medicos/juan-perez-2');

    expect(buildCleanDoctorProfileHref({
      care_country: 'BR',
      public_profile_slug: `matheus-castro-neves-${sampleUuid}`,
      first_name: 'Matheus',
      last_name: 'Castro Neves',
    })).toBe('/br/medicos/matheus-castro-neves');
  });

  it('disambiguates same-country homonyms deterministically while keeping distinct countries clean', () => {
    const resolved = resolveCleanDoctorSlugs([
      { id: '11111111-1111-4111-8111-111111111111', care_country: 'AR', first_name: 'Juan', last_name: 'Pérez' },
      { id: '22222222-2222-4222-8222-222222222222', care_country: 'AR', first_name: 'Juan', last_name: 'Pérez' },
      { id: '33333333-3333-4333-8333-333333333333', care_country: 'BR', first_name: 'Juan', last_name: 'Pérez' },
    ]);

    expect(resolved.map((entry) => entry.href)).toEqual([
      '/ar/medicos/juan-perez',
      '/ar/medicos/juan-perez-2',
      '/br/medicos/juan-perez',
    ]);
  });
});

describe('Schema.org Physician & Figma Design System + Motion contract (#1368)', () => {
  it('emits clean Physician + ProfilePage + BreadcrumbList JSON-LD without invented credentials or MedicalOrganization', () => {
    const canonicalUrl = 'https://www.autamedica.com/br/medicos/matheus-castro-neves';
    const input = {
      profile: {
        id: '550e8400-e29b-41d4-a716-446655440010',
        care_country: 'BR' as const,
        public_profile_slug: 'matheus-castro-neves',
        public_profile_published_at: '2026-12-20T10:00:00Z',
        public_profile_updated_at: '2026-12-27T12:00:00Z',
      },
      canonicalUrl,
      pageTitle: 'Matheus Castro Neves · Clínica Médica | AutaMedica',
      description: 'Clínica Médica · Credencial profissional verificada em AutaMedica.',
      name: 'Matheus Castro Neves',
      specialty: 'Clínica Médica',
      subspecialty: 'Telemedicina',
      headline: 'Médico clínico e validador do Vademécum',
      avatarUrl: 'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/matheus.png',
      locationRegion: 'SP',
      licenses: ['CRM/SP 198765'],
      rqeNumber: '45678',
      authorityLabel: 'CFM · Conselho Federal de Medicina',
      acceptsConsultations: true,
      isPortuguese: true,
      isFounderCurator: false,
      clinicalFocusAreas: ['Hipertensão', 'Atenção primária'],
      education: [{ title: 'Medicina', institution: 'USP', period: '2014-2019' }],
      languages: ['Português', 'Espanhol'],
      validations: {
        total_active: 1,
        last_validated_at: '2026-12-28T09:00:00Z',
        recent: [
          {
            interaction_id: 'INT-CH27-ETANOL-METOPROLOL',
            slug: 'etanol-y-metoprolol',
            drug_a_name_es: 'Etanol',
            target_type: 'drug' as const,
            target_name_es: 'Metoprolol',
            severity_tier: 'moderate_monitor',
            verdict: 'correct_with_nuance' as const,
            nuance_comment: 'Avaliar risco de hipotensão.',
            updated_at: '2026-12-28T09:00:00Z',
          },
        ],
      },
    };

    const schema = buildPublicPhysicianStructuredData(input, {
      '@type': 'Physician',
      ...buildPublicPhysicianEntityFields(input),
    }) as { '@context': string; '@graph': Array<Record<string, unknown>> };

    expect(schema['@context']).toBe('https://schema.org');
    expect(schema['@graph']).toHaveLength(3);

    const profilePage = schema['@graph'][0];
    const physician = schema['@graph'][1];
    const breadcrumb = schema['@graph'][2];

    expect(profilePage['@type']).toBe('ProfilePage');
    expect(profilePage.url).toBe(canonicalUrl);
    expect(profilePage.inLanguage).toBe('pt-BR');
    expect(profilePage.dateModified).toBe('2026-12-28T09:00:00.000Z');
    expect(profilePage.significantLink).toEqual([
      'https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol',
    ]);

    expect(physician['@type']).toBe('Physician');
    expect(physician.url).toBe(canonicalUrl);
    expect(physician.medicalSpecialty).toEqual(['Clínica Médica', 'Telemedicina']);
    expect(physician.address).toEqual({
      '@type': 'PostalAddress',
      addressCountry: 'BR',
      addressRegion: 'SP',
    });
    expect(physician.hasCredential).toHaveLength(2);
    expect(physician.knowsAbout).toEqual(['Hipertensão', 'Atenção primária']);
    expect(physician.knowsLanguage).toEqual(['Português', 'Espanhol']);
    expect(physician.alumniOf).toEqual([{ '@type': 'EducationalOrganization', name: 'USP' }]);
    expect(physician.worksFor).toEqual({
      '@type': 'Organization',
      name: 'AutaMedica',
      url: 'https://www.autamedica.com',
    });
    expect(physician.availableService).toMatchObject({
      '@type': 'Service',
      url: 'https://www.autamedica.com/consulta-medica-online',
    });

    expect(breadcrumb['@type']).toBe('BreadcrumbList');

    const serialized = JSON.stringify(schema);
    expect(serialized).not.toContain('550e8400-e29b-41d4-a716-446655440010');
    expect(serialized).not.toContain('MedicalOrganization');
    expect(serialized).not.toContain('MedicalBusiness');
    expect(serialized).not.toContain('aggregateRating');
  });

  it('omits test CRM 006402 and availableService for founder curator presentation', () => {
    const canonicalUrl = 'https://www.autamedica.com/br/medicos/eduardo-marques';
    const input = {
      profile: { id: '080fb7ae-92b4-44d4-8941-a6db65004b9f', care_country: 'BR' as const },
      canonicalUrl,
      pageTitle: 'Eduardo Marques · Curador editorial · Fundador | AutaMedica',
      description: 'Curador editorial do Vademécum AutaMedica.',
      name: 'Eduardo Marques',
      specialty: 'Clínica Médica',
      licenses: [],
      authorityLabel: 'CFM · Conselho Federal de Medicina',
      acceptsConsultations: false,
      isPortuguese: true,
      isFounderCurator: true,
      founderCuratorRoleLabel: 'Curador editorial · Fundador',
      clinicalFocusAreas: [],
      education: [],
      languages: [],
      validations: { total_active: 0, last_validated_at: null, recent: [] },
    };

    const schema = buildPublicPhysicianStructuredData(input);
    const physician = (schema['@graph'] as Array<Record<string, unknown>>)[1];
    expect(physician.jobTitle).toBe('Curador editorial · Fundador');
    expect('medicalSpecialty' in physician).toBe(false);
    expect('identifier' in physician).toBe(false);
    expect('hasCredential' in physician).toBe(false);
    expect('availableService' in physician).toBe(false);
  });

  it('enforces Figma Design System tokens, Motion, reduced-motion, and SEO markers on [doctorSlug].astro', () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const astroPath = path.resolve(testDir, '../../pages/[country]/medicos/[doctorSlug].astro');
    const source = readFileSync(astroPath, 'utf8');

    const forbiddenPatterns = [
      /\bamber-\d{2,3}\b/,
      /\bcyan-\d{2,3}\b/,
      /\bemerald-\d{2,3}\b/,
      /\bteal-\d{2,3}\b/,
      /\bnavy\b/i,
      /#0F172A/i,
      /#09090B/i,
      /#FFFBEB/i,
      /#FDE68A/i,
      /#92400E/i,
      /\bbg-gradient-to-/,
      /linear-gradient/,
      /radial-gradient/,
      /\bbackdrop-blur/,
      /backdrop-filter:\s*blur/i,
      /--shadow-glow/,
      /bg-(?:\[var\(--au-accent\)\]|\[var\(--au-brand-primary\)\]|\[#0ea5e9\]|sky-500)[^\n"']*text-white/i,
    ];

    for (const pattern of forbiddenPatterns) {
      expect(source, `[doctorSlug].astro must not match ${pattern.source}`).not.toMatch(pattern);
    }

    expect(source).toContain('--au-brand-primary');
    expect(source).toContain('--au-brand-on-primary');
    expect(source).toContain('prefers-reduced-motion: reduce');
    expect(source).toContain('au-focus-ring');
    expect(source).toContain('au-interactive');
    expect(source).toContain('au-press');
    expect(source).toContain('au-link');
    expect(source).toContain("'@type': 'Physician'");
    expect(source).toContain("robots={profile ? 'index, follow' : 'noindex, nofollow'}");
  });
});
