import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildCleanDoctorBaseSlug,
  buildCleanDoctorProfileHref,
  buildPublicDoctorEditorialSummary,
  buildPublicDoctorHreflangAlternates,
  buildPublicDoctorMetaDescription,
  buildPublicPhysicianEntityFields,
  buildPublicPhysicianStructuredData,
  buildRealOpeningHoursSpecification,
  dedupeCertificationsAgainstFocus,
  extractLegacyDoctorUuid,
  formatConsultationOfferPrice,
  formatDisplayName,
  formatJurisdictionLocation,
  formatOpeningHoursSummary,
  formatSchemaDecimalPrice,
  formatSpecialtyLabel,
  formatYearsExperienceBadge,
  formatYearsExperiencePill,
  getPublicDoctorTestimonials,
  getPublicProfileCredentials,
  getVisibleProfileSections,
  isTestimonialsEnabled,
  isValidCleanDoctorSlug,
  normalizeRealLanguages,
  resolveCleanDoctorSlugs,
  resolvePublicConsultationOffer,
  resolvePublicDoctorLiveAvailability,
  sanitizeVerifiedSameAsUrls,
  shouldShowConsultationCta,
  shouldShowTestimonials,
  splitBioParagraphs,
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
    { comment: 'Explicó el tratamiento con claridad.', created_at: '2026-11-20T12:00:00Z', public_consent: true },
    { comment: 'Fue puntual y escuchó mis dudas.', public_consent: true },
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
    expect(shouldShowTestimonials(br, { BR: true })).toBe(true);
    expect(shouldShowTestimonials(ar, {})).toBe(false);
  });

  it('does not render a testimonial section when no completed-consultation comments are returned', () => {
    expect(shouldShowTestimonials(
      { care_country: 'AR', testimonials: [] },
      { AR: true, BR: true },
    )).toBe(false);
    expect(shouldShowTestimonials(
      { care_country: 'BR', testimonials: [{ comment: '  ', public_consent: true }] },
      { AR: true, BR: true },
    )).toBe(false);
  });

  it('normalizes only non-empty verified comment records', () => {
    expect(toVerifiedTestimonials([
      { comment: '  Buen trato.  ', created_at: '2026-11-20', public_consent: true },
      { comment: '', public_consent: true },
      null,
      { comment: 42, public_consent: true },
    ])).toEqual([{ comment: 'Buen trato.', created_at: '2026-11-20' }]);
  });

  it('never treats approval, anonymity or country settings as individual publication consent', () => {
    const profile = {
      care_country: 'AR' as const,
      testimonials: [
        { comment: 'Legacy', created_at: '2026-11-20' },
        { comment: 'Private', status: 'approved', is_anonymous: false, overall_rating: 5 },
        { comment: 'Declined', public_consent: false },
        { comment: 'Invalid', public_consent: 'true' },
      ],
    };
    expect(shouldShowTestimonials(profile, { AR: true })).toBe(false);
    expect(getPublicDoctorTestimonials({ profile, testimonialFlags: { AR: true } })).toEqual([]);
  });

  it('publishes only consented reviews in the Physician graph, with no invented authors or ratings', () => {
    const input = {
      profile: {
        care_country: 'AR' as const,
        testimonials: [
          { ...reviews[0], overall_rating: 4, patient_id: 'private-id' },
          reviews[1],
          { comment: 'Private', overall_rating: 1, public_consent: false },
        ],
      },
      canonicalUrl: 'https://www.autamedica.com/ar/medicos/perfil',
      pageTitle: 'Perfil',
      name: 'Perfil',
      description: '',
      specialty: '',
      licenses: [],
      authorityLabel: '',
      acceptsConsultations: true,
      isPortuguese: false,
      clinicalFocusAreas: [],
      education: [],
      languages: [],
      validations: { total_active: 0, last_validated_at: null, recent: [] },
    };
    const enabled = { ...input, testimonialFlags: { AR: true } };
    const entity = buildPublicPhysicianEntityFields(enabled);
    expect(getPublicDoctorTestimonials(enabled)).toEqual([
      { comment: reviews[0].comment, created_at: '2026-11-20T12:00:00Z' },
      { comment: reviews[1].comment },
    ]);
    expect(entity.review).toEqual([
      { '@type': 'Review', reviewBody: reviews[0].comment, datePublished: '2026-11-20' },
      { '@type': 'Review', reviewBody: reviews[1].comment },
    ]);
    expect(entity).not.toHaveProperty('aggregateRating');
    expect(JSON.stringify(entity)).not.toContain('private-id');
    for (const hidden of [
      input,
      { ...enabled, isFounderCurator: true },
      { ...enabled, profile: { ...input.profile, testimonials: [{ comment: 'Legacy' }] } },
    ]) {
      const fields = buildPublicPhysicianEntityFields(hidden);
      expect(fields).not.toHaveProperty('review');
      expect(fields).not.toHaveProperty('aggregateRating');
    }
  });
});

describe('public doctor availability (#1402)', () => {
  const nowMs = Date.parse('2026-12-29T12:00:00Z');
  const base = { careCountry: 'AR' as const, acceptsConsultations: true, nowMs };
  const lastSeen = new Date(nowMs - 10_000).toISOString();
  const presence = { last_seen_at: lastSeen };
  const dutyStatus = { is_on_duty: true, last_heartbeat_at: lastSeen };

  it('distinguishes a recent session from duty and expires from the heartbeat time', () => {
    expect(resolvePublicDoctorLiveAvailability({
      ...base, presence, dutyStatus: { ...dutyStatus, is_on_duty: false },
    })).toEqual([{ badgeLabel: 'Profesional en línea', expiresAt: nowMs + 20_000 }]);
    expect(resolvePublicDoctorLiveAvailability({ ...base, presence, dutyStatus }))
      .toEqual([{ badgeLabel: 'Profesional de guardia', expiresAt: nowMs + 20_000 }]);
  });

  it('keeps country capacity separate from individual presence', () => {
    expect(resolvePublicDoctorLiveAvailability({ ...base, countryOnDutyCapacity: 1 }))
      .toEqual([{ badgeLabel: 'Guardia activa en Argentina', expiresAt: nowMs + 30_000 }]);
    expect(resolvePublicDoctorLiveAvailability({
      ...base, careCountry: 'BR', presence, countryOnDutyCapacity: 2,
    }).map((status) => status.badgeLabel)).toEqual(['Profissional online', 'Plantão ativo no Brasil']);
  });

  it('omits missing, stale, future and invalid signals', () => {
    expect(resolvePublicDoctorLiveAvailability(base)).toEqual([]);
    for (const timestamp of [null, 'bad', new Date(nowMs - 30_000).toISOString(), new Date(nowMs + 1).toISOString()]) {
      expect(resolvePublicDoctorLiveAvailability({
        ...base,
        dutyStatus: { is_on_duty: true, last_heartbeat_at: timestamp },
        presence: { last_seen_at: timestamp },
      })).toEqual([]);
    }
    for (const countryOnDutyCapacity of [null, '1', 0, -1, 0.5, Number.NaN]) {
      expect(resolvePublicDoctorLiveAvailability({ ...base, countryOnDutyCapacity })).toEqual([]);
    }
  });

  it('omits all live claims for non-bookable and editorial profiles', () => {
    const live = { ...base, presence, dutyStatus, countryOnDutyCapacity: 1 };
    expect(resolvePublicDoctorLiveAvailability({ ...live, acceptsConsultations: false })).toEqual([]);
    expect(resolvePublicDoctorLiveAvailability({ ...live, isFounderCurator: true })).toEqual([]);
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
    expect(source).toContain('hreflangAlternates={hreflangAlternates}');
    expect(source).toContain("ogType={profile ? 'profile' : 'website'}");
    expect(source).toContain('ogImageAlt={ogImageAlt}');
    expect(source).not.toContain('Credencial pública estruturada para LinkedIn, currículum');
    expect(source).not.toContain('`${yearsExperience} años`');
    expect(source).not.toContain('`${yearsExperience}+ años de trayectoria`');

    const seoMetaPath = path.resolve(testDir, '../../components/seo/SeoMeta.astro');
    const seoMetaSource = readFileSync(seoMetaPath, 'utf8');
    expect(seoMetaSource).toContain('property="profile:first_name"');
    expect(seoMetaSource).toContain('property="profile:last_name"');
    expect(seoMetaSource).toContain('name="twitter:image:alt"');
  });
});

describe('complete Physician entity, pricing offer, real availability, sameAs, hreflang, and ENEM copy (#1400)', () => {
  it('normalizes real languages without inventing additional languages', () => {
    expect(normalizeRealLanguages(['Spanish', 'Portuguese', 'es-AR', 'English'], false)).toEqual([
      'Español',
      'Portugués',
      'Inglés',
    ]);
    expect(normalizeRealLanguages(['Spanish', 'pt-BR', 'Francês'], true)).toEqual([
      'Espanhol',
      'Português',
      'Francês',
    ]);
    expect(normalizeRealLanguages([], false)).toEqual([]);
    expect(normalizeRealLanguages(null, true)).toEqual([]);
  });

  it('formats singular and plural years of experience cleanly in ES and PT', () => {
    expect(formatYearsExperienceBadge(1, false)).toBe('1 año');
    expect(formatYearsExperienceBadge(1, true)).toBe('1 ano');
    expect(formatYearsExperienceBadge(5, false)).toBe('5 años');
    expect(formatYearsExperienceBadge(5, true)).toBe('5 anos');
    expect(formatYearsExperienceBadge(0, false)).toBe('');

    expect(formatYearsExperiencePill(1, false)).toBe('1 año de trayectoria');
    expect(formatYearsExperiencePill(1, true)).toBe('1 ano de atuação');
    expect(formatYearsExperiencePill(8, false)).toBe('8 años de trayectoria');
    expect(formatYearsExperiencePill(8, true)).toBe('8 anos de atuação');
    expect(formatYearsExperiencePill(0, true)).toBe('');
  });

  it('resolves vigente guardia offer strictly from existing country pricing source and fails closed otherwise', () => {
    const arOffer = resolvePublicConsultationOffer({
      careCountry: 'AR',
      acceptsConsultations: true,
      isPortuguese: false,
      pricingRow: {
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
      },
    });
    expect(arOffer).toEqual({
      priceMinor: 3800000,
      currency: 'ARS',
      serviceName: 'Consulta médica de guardia online',
      url: 'https://www.autamedica.com/consulta-medica-online',
    });
    expect(arOffer ? formatConsultationOfferPrice(arOffer) : '').toBe('ARS 38.000');
    expect(formatSchemaDecimalPrice(3800000)).toBe('38000');

    const brOffer = resolvePublicConsultationOffer({
      careCountry: 'BR',
      acceptsConsultations: true,
      isPortuguese: true,
      pricingRow: {
        country_code: 'BR',
        currency: 'BRL',
        consultation_price_minor: 7900,
      },
    });
    expect(brOffer ? formatConsultationOfferPrice(brOffer) : '').toBe('R$ 79');

    // Must fail closed when booking is disabled, founder curator, missing row, or currency mismatch
    expect(resolvePublicConsultationOffer({
      careCountry: 'AR',
      acceptsConsultations: false,
      pricingRow: { country_code: 'AR', currency: 'ARS', consultation_price_minor: 3800000 },
    })).toBeNull();
    expect(resolvePublicConsultationOffer({
      careCountry: 'AR',
      acceptsConsultations: true,
      isFounderCurator: true,
      pricingRow: { country_code: 'AR', currency: 'ARS', consultation_price_minor: 3800000 },
    })).toBeNull();
    expect(resolvePublicConsultationOffer({
      careCountry: 'AR',
      acceptsConsultations: true,
      pricingRow: null,
    })).toBeNull();
    expect(resolvePublicConsultationOffer({
      careCountry: 'AR',
      acceptsConsultations: true,
      pricingRow: { country_code: 'BR', currency: 'BRL', consultation_price_minor: 7900 },
    })).toBeNull();
  });

  it('emits OpeningHoursSpecification only from real doctor-saved schedules and rejects the 24/7 default template', () => {
    const autoTemplate = Array.from({ length: 7 }, (_, day) => ({
      day_of_week: day,
      start_time: '00:00:00',
      end_time: '23:59:00',
      slot_duration: 30,
    }));
    expect(buildRealOpeningHoursSpecification(autoTemplate)).toEqual([]);

    const realSchedule = buildRealOpeningHoursSpecification([
      { day_of_week: 3, start_time: '14:00:00', end_time: '18:00:00', slot_duration: 30 },
      { day_of_week: 1, start_time: '09:00:00', end_time: '13:00:00', slot_duration: 30 },
      { day_of_week: 1, start_time: '09:00:00', end_time: '13:00:00', slot_duration: 30 },
      { day_of_week: 2, start_time: '18:00:00', end_time: '10:00:00', slot_duration: 30 },
    ]);
    expect(realSchedule).toEqual([
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: 'https://schema.org/Monday',
        opens: '09:00',
        closes: '13:00',
      },
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: 'https://schema.org/Wednesday',
        opens: '14:00',
        closes: '18:00',
      },
    ]);
    expect(formatOpeningHoursSummary(realSchedule, false)).toEqual([
      { dayLabel: 'Lunes', range: '09:00–13:00' },
      { dayLabel: 'Miércoles', range: '14:00–18:00' },
    ]);
  });

  it('sanitizes sameAs strictly to verified HTTPS professional/academic URLs and strips tracking params', () => {
    expect(sanitizeVerifiedSameAsUrls([
      'https://www.linkedin.com/in/matheus-castro-neves/?utm_source=share&trk=profile-badge',
      'https://orcid.org/0000-0002-1825-0097',
      'http://www.linkedin.com/in/insecure',
      'https://www.autamedica.com/ar/medicos/matheus-castro-neves',
      'https://example.com/fake-profile',
      'javascript:alert(1)',
    ])).toEqual([
      'https://www.linkedin.com/in/matheus-castro-neves/',
      'https://orcid.org/0000-0002-1825-0097',
    ]);
    expect(sanitizeVerifiedSameAsUrls(null)).toEqual([]);
  });

  it('emits hreflang pt-BR only where real Portuguese content exists and never on AR-only Spanish profiles', () => {
    const arAlternates = buildPublicDoctorHreflangAlternates({
      careCountry: 'AR',
      canonicalUrl: 'https://www.autamedica.com/ar/medicos/matheus-castro-neves',
    });
    expect(arAlternates).toEqual([
      { lang: 'es-AR', href: 'https://www.autamedica.com/ar/medicos/matheus-castro-neves' },
    ]);
    expect(arAlternates.some((entry) => entry.lang === 'pt-BR')).toBe(false);

    const brAlternates = buildPublicDoctorHreflangAlternates({
      careCountry: 'BR',
      canonicalUrl: 'https://www.autamedica.com/br/medicos/ana-silva',
    });
    expect(brAlternates).toEqual([
      { lang: 'pt-BR', href: 'https://www.autamedica.com/br/medicos/ana-silva' },
    ]);
  });

  it('builds complete AR Physician entity (Matheus Castro Neves, MN 210910, CABA, ARS 38.000) without invented fields', () => {
    const canonicalUrl = 'https://www.autamedica.com/ar/medicos/matheus-castro-neves';
    const offer = resolvePublicConsultationOffer({
      careCountry: 'AR',
      acceptsConsultations: true,
      isPortuguese: false,
      pricingRow: { country_code: 'AR', currency: 'ARS', consultation_price_minor: 3800000 },
    });
    const description = buildPublicDoctorMetaDescription({
      name: 'Matheus Castro Neves',
      specialty: 'Clínica Médica',
      licenses: ['MN 210910'],
      locationLabel: 'CABA, Argentina',
      acceptsConsultations: true,
      isPortuguese: false,
      consultationOffer: offer,
    });

    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toContain('Matheus Castro Neves');
    expect(description).toContain('MN 210910');
    expect(description).toContain('CABA, Argentina');
    expect(description).toContain('guardia online por ARS 38.000');

    const input = {
      profile: {
        id: '550e8400-e29b-41d4-a716-446655440099',
        care_country: 'AR' as const,
        public_profile_slug: 'matheus-castro-neves',
      },
      canonicalUrl,
      pageTitle: 'Matheus Castro Neves · Clínica Médica | AutaMedica',
      description,
      name: 'Matheus Castro Neves',
      specialty: 'Clínica Médica',
      avatarUrl: 'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/matheus.jpg',
      locationRegion: 'CABA',
      licenses: ['MN 210910'],
      authorityLabel: 'SISA · Ministerio de Salud',
      acceptsConsultations: true,
      isPortuguese: false,
      clinicalFocusAreas: [],
      education: [],
      languages: ['Spanish', 'Portuguese'],
      validations: { total_active: 9, last_validated_at: '2026-12-28T10:00:00Z', recent: [] },
      consultationOffer: offer,
      openingHoursSpecification: [],
      sameAs: [],
    };

    const entity = buildPublicPhysicianEntityFields(input);
    expect(entity.identifier).toEqual([
      {
        '@type': 'PropertyValue',
        propertyID: 'MN',
        name: 'Matrícula Nacional',
        value: 'MN 210910',
      },
    ]);
    expect(entity.medicalSpecialty).toBe('Clínica Médica');
    expect(entity.knowsLanguage).toEqual(['Español', 'Portugués']);
    expect(entity.areaServed).toEqual([
      { '@type': 'AdministrativeArea', name: 'CABA' },
      { '@type': 'Country', name: 'Argentina' },
    ]);
    expect(entity.makesOffer).toEqual({
      '@type': 'Offer',
      name: 'Consulta médica de guardia online',
      url: 'https://www.autamedica.com/consulta-medica-online',
      priceCurrency: 'ARS',
      price: '38000',
      itemOffered: {
        '@type': 'Service',
        name: 'Atención médica online',
        serviceType: 'Telemedicina',
        areaServed: [
          { '@type': 'AdministrativeArea', name: 'CABA' },
          { '@type': 'Country', name: 'Argentina' },
        ],
      },
    });
    expect('sameAs' in entity).toBe(false);
    expect('openingHoursSpecification' in entity).toBe(false);
  });

  it('builds cohesive ENEM-structured overview strictly from verified fields and preserves custom bios cleanly', () => {
    expect(splitBioParagraphs('Primer párrafo.\n\nSegundo párrafo.')).toEqual([
      'Primer párrafo.',
      'Segundo párrafo.',
    ]);

    const offer = resolvePublicConsultationOffer({
      careCountry: 'AR',
      acceptsConsultations: true,
      isPortuguese: false,
      pricingRow: { country_code: 'AR', currency: 'ARS', consultation_price_minor: 3800000 },
    });

    const summary = buildPublicDoctorEditorialSummary({
      name: 'Matheus Castro Neves',
      specialty: 'Clínica Médica',
      licenses: ['MN 210910'],
      authorityLabel: 'SISA · Ministerio de Salud',
      locationLabel: 'CABA, Argentina',
      yearsExperience: 1,
      languages: ['Spanish', 'Portuguese'],
      clinicalFocusAreas: [],
      validationsCount: 9,
      acceptsConsultations: true,
      isPortuguese: false,
      consultationOffer: offer,
    });

    expect(summary).toHaveLength(3);
    expect(summary[0]).toContain('Matheus Castro Neves');
    expect(summary[0]).toContain('MN 210910');
    expect(summary[1]).toContain('1 año de trayectoria declarada');
    expect(summary[1]).not.toContain('1 años');
    expect(summary[1]).toContain('9 validaciones clínicas publicadas');
    expect(summary[2]).toContain('ARS 38.000');
  });

  it('includes consented Facebook, LinkedIn, and Instagram URLs in sameAs without duplicates or private data (#1407)', () => {
    expect(
      sanitizeVerifiedSameAsUrls([
        'https://www.facebook.com/dr.matheus.castro/?fbclid=123',
        'https://www.linkedin.com/in/matheus-castro-neves',
        'https://www.linkedin.com/in/matheus-castro-neves/?utm_source=share',
        'https://www.instagram.com/Dr.Matheus.Castro/?igsh=xyz',
        'http://www.instagram.com/insecure',
        'https://www.facebook.com/sharer/sharer.php',
        'mailto:private@autamedica.com',
        'tel:+5491112345678',
      ]),
    ).toEqual([
      'https://www.facebook.com/dr.matheus.castro',
      'https://www.linkedin.com/in/matheus-castro-neves',
      'https://www.instagram.com/dr.matheus.castro',
    ]);

    const entity = buildPublicPhysicianEntityFields({
      profile: {
        id: '550e8400-e29b-41d4-a716-446655440099',
        care_country: 'AR',
        public_profile_slug: 'matheus-castro-neves',
      },
      canonicalUrl: 'https://www.autamedica.com/ar/medicos/matheus-castro-neves',
      pageTitle: 'Matheus Castro Neves · Clínica Médica | AutaMedica',
      description: 'Perfil verificado.',
      name: 'Matheus Castro Neves',
      specialty: 'Clínica Médica',
      licenses: ['MN 210910'],
      authorityLabel: 'SISA · Ministerio de Salud',
      acceptsConsultations: true,
      isPortuguese: false,
      clinicalFocusAreas: [],
      education: [],
      languages: [],
      validations: { total_active: 0, last_validated_at: null, recent: [] },
      sameAs: [
        'https://www.facebook.com/dr.matheus.castro',
        'https://www.linkedin.com/in/matheus-castro-neves',
        'https://www.linkedin.com/in/matheus-castro-neves/',
        'https://www.instagram.com/dr.matheus.castro',
      ],
    });

    expect(entity.sameAs).toEqual([
      'https://www.facebook.com/dr.matheus.castro',
      'https://www.linkedin.com/in/matheus-castro-neves',
      'https://www.instagram.com/dr.matheus.castro',
    ]);
    expect('email' in entity).toBe(false);
    expect('telephone' in entity).toBe(false);

    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const astroPath = path.resolve(testDir, '../../pages/[country]/medicos/[doctorSlug].astro');
    const source = readFileSync(astroPath, 'utf8');
    expect(source).toContain('consentedSocialLinks.length > 0');
    expect(source).toContain('rel="noopener noreferrer me"');
    expect(source).toContain('target="_blank"');
    expect(source).toContain('aria-label={item.ariaLabel}');
    expect(source).toContain('resolveConsentedPublicSocialLinks');
  });
});
