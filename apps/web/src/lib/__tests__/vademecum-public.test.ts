import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PUBLIC_DATASET_CSV_HEADERS,
  PUBLIC_VADEMECUM_API_VERSION,
  PUBLIC_VADEMECUM_CHANGELOG,
  PUBLIC_VADEMECUM_CORPUS_SNAPSHOT,
  buildCitableDataStructuredData,
  buildDoctorProfileHref,
  buildInteractionQuestionTitle,
  buildInteractionShortAnswer,
  buildInteractionStructuredData,
  buildMethodologyStructuredData,
  buildPublicApiErrorResponse,
  buildPublicApiMethodNotAllowedResponse,
  buildPublicApiOptionsResponse,
  buildPublicDenominatorSummary,
  buildPublicVademecumCitations,
  buildPublicVademecumOpenApiSpec,
  buildVademecumHreflangAlternates,
  computeValidatorInitials,
  escapeCsvField,
  escapeXml,
  formatSeverityMeta,
  formatTargetKindLabel,
  formatValidatorLicenses,
  formatValidatorLocation,
  getFounderCuratorRoleLabel,
  isFounderCuratorPresentation,
  parsePublicDatasetQuery,
  parsePublicInteractionListQuery,
  sanitizePublicAvatarUrl,
  serializeInteractionsToCsv,
  serializePublicApiInteractionDetail,
  serializePublicApiInteractionListItem,
  slugifyPublicSegment,
  type PublicVademecumDetail,
  type PublicVademecumListItem,
} from '../vademecum-public';

describe('vademecum-public (#1093)', () => {
  it('slugifies ES/PT diacritics deterministically', () => {
    expect(slugifyPublicSegment('Ácido acetilsalicílico')).toBe('acido-acetilsalicilico');
    expect(slugifyPublicSegment('Jugo de toronja (pomelo)')).toBe('jugo-de-toronja-pomelo');
  });

  it('builds canonical clean doctor profile links without UUIDs matching [doctorSlug].astro', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    expect(buildDoctorProfileHref({
      id,
      care_country: 'BR',
      first_name: 'Ana',
      last_name: 'Silva',
    })).toBe('/br/medicos/ana-silva');

    expect(buildDoctorProfileHref({
      id,
      care_country: 'AR',
      full_name: 'Dr. Martín Pérez',
    })).toBe('/ar/medicos/dr-martin-perez');

    expect(buildDoctorProfileHref({
      id,
      care_country: 'BR',
      public_profile_slug: 'ana-silva-2',
      first_name: 'Ana',
      last_name: 'Silva',
    })).toBe('/br/medicos/ana-silva-2');

    expect(buildDoctorProfileHref({
      id,
      care_country: 'BR',
      public_profile_slug: `ana-silva-${id}`,
      first_name: 'Ana',
      last_name: 'Silva',
    })).toBe('/br/medicos/ana-silva');

    expect(buildDoctorProfileHref({
      id,
      care_country: 'AR',
      public_profile_slug: 'receta-electronica',
      first_name: 'Juan',
      last_name: 'Gómez',
    })).toBe('/ar/medicos/juan-gomez');
  });

  it('formats natural patient questions for drug, family, and trigger interactions', () => {
    expect(buildInteractionQuestionTitle({
      drug_a_id: 'DRG-IBUPROFENO',
      drug_a_name_es: 'Ibuprofeno',
      target_type: 'drug',
      target_drug_id: 'DRG-LOSARTAN',
      target_drug_name_es: 'Losartán',
    })).toBe('¿Puedo tomar ibuprofeno con losartán?');

    expect(buildInteractionQuestionTitle({
      drug_a_id: 'DRG-ETANOL',
      drug_a_name_es: 'Etanol',
      drug_a_monograph_status: 'interaction_trigger',
      target_type: 'drug',
      target_drug_id: 'DRG-METOPROLOL',
      target_drug_name_es: 'Metoprolol',
    })).toBe('¿Puedo tomar etanol si uso metoprolol?');

    expect(buildInteractionQuestionTitle({
      drug_a_id: 'DRG-SIMVASTATINA',
      drug_a_name_es: 'Simvastatina',
      target_type: 'drug',
      target_drug_id: 'DRG-JUGO-TORONJA',
      target_drug_name_es: 'Jugo de toronja (pomelo)',
      target_drug_monograph_status: 'interaction_trigger',
    })).toBe('¿Puedo tomar jugo de toronja (pomelo) si tomo simvastatina?');

    expect(buildInteractionQuestionTitle({
      drug_a_id: 'DRG-WARFARINA',
      drug_a_name_es: 'Warfarina',
      target_type: 'family',
      target_family_name_es: 'AINEs',
    })).toBe('¿Puedo combinar warfarina con aines?');

    expect(formatTargetKindLabel({
      drug_a_id: 'DRG-ETANOL',
      drug_a_name_es: 'Etanol',
      drug_a_monograph_status: 'interaction_trigger',
      target_type: 'drug',
    })).toBe('Alimento / Sustancia ↔ Fármaco');
  });

  it('formats validator location without city and verifies licenses strictly by country', () => {
    expect(formatValidatorLocation({ care_country: 'BR', uf_brazil: 'sp' })).toBe('SP, Brasil');
    expect(formatValidatorLocation({ care_country: 'AR', enrollment_jurisdiction: 'CABA' })).toBe('CABA, Argentina');
    expect(formatValidatorLocation({ care_country: 'AR' })).toBe('Argentina');

    expect(formatValidatorLicenses({
      care_country: 'BR',
      uf_brazil: 'rs',
      licenses: [
        { license_type: 'CRM', license_number: '12345' },
        { license_type: 'MN', license_number: '99999' },
      ],
    })).toEqual(['CRM/RS 12345']);

    expect(formatValidatorLicenses({
      care_country: 'AR',
      licenses: [
        { license_type: 'MN', license_number: '54321' },
        { license_type: 'CRM', license_number: '12345' },
      ],
    })).toEqual(['MN 54321']);
  });

  it('never emits hreflang pt-BR when curated PT translation is absent', () => {
    const canonical = 'https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol';
    expect(buildVademecumHreflangAlternates(canonical, false)).toEqual([]);
    expect(buildVademecumHreflangAlternates('https://evil.example/x', true)).toEqual([]);
  });

  it('builds MedicalWebPage + FAQPage JSON-LD without aggregateRating or MedicalOrganization', () => {
    const detail: PublicVademecumDetail = {
      canonical_slug: 'etanol-y-metoprolol',
      has_curated_pt_translation: false,
      interaction: {
        id: 'INT-CH27-ETANOL-METOPROLOL',
        source_chapter_id: 'CH-27',
        source_chapter_title: 'Etanol',
        source_pages: 'pp. 961-983',
        source_section: 'Interacciones',
        drug_a_id: 'DRG-ETANOL',
        drug_a_name_es: 'Etanol',
        drug_a_monograph_status: 'interaction_trigger',
        drug_a_dcb_pt: null,
        target_type: 'drug',
        target_drug_id: 'DRG-METOPROLOL',
        target_drug_name_es: 'Metoprolol',
        target_drug_monograph_status: 'validated_monograph',
        target_drug_dcb_pt: 'metoprolol',
        target_family_id: null,
        target_family_name_es: null,
        interaction_type: 'pharmacodynamic',
        severity_tier: 'moderate_monitor',
        clinical_consequence: 'Mayor riesgo de hipotensión ortostática y mareos.',
        onset_window: 'hours',
        action_now: 'Evitar consumo excesivo de alcohol y vigilar síntomas.',
        monitoring_required: 'Presión arterial y frecuencia cardíaca.',
        patient_risk_modifiers: ['Adultos mayores'],
        mechanism: 'Efecto aditivo sobre el tono vascular y el sistema nervioso central.',
        aucr_or_magnitude: null,
        evidence_level: 'clinical',
        bibliographic_ref: 'Goodman & Gilman 14e',
        updated_at: '2026-12-13T05:00:00Z',
      },
      consensus: {
        total_validations: 2,
        correct_count: 1,
        correct_with_nuance_count: 1,
        incorrect_count: 0,
        last_validated_at: '2026-12-14T10:00:00Z',
        featured_validators_limit: 20,
        featured_count: 1,
        featured_slots_remaining: 19,
      },
      featured_validators: [
        {
          doctor_id: '550e8400-e29b-41d4-a716-446655440000',
          first_name: 'Sint',
          last_name: 'Uno',
          full_name: 'Sint Uno',
          avatar_url: 'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/sint-uno.png',
          specialty: 'Cardiología',
          care_country: 'BR',
          uf_brazil: 'SP',
          licenses: [{ license_type: 'CRM', license_number: '12345' }],
          verdict: 'correct_with_nuance',
          nuance_comment: 'Advertir al iniciar tratamiento.',
          created_at: '2026-12-14T09:00:00Z',
          updated_at: '2026-12-14T10:00:00Z',
          active_validations_total: 4,
        },
      ],
      disagreement_notes: [],
      related_interactions: [],
    };

    const jsonLd = buildInteractionStructuredData(
      detail,
      'https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol',
    );
    const serialized = JSON.stringify(jsonLd);
    expect(serialized).toContain('MedicalWebPage');
    expect(serialized).toContain('FAQPage');
    expect(serialized).toContain('CRM/SP 12345');
    expect(serialized).toContain('https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/sint-uno.png');
    expect(serialized).not.toContain('aggregateRating');
    expect(serialized).not.toContain('MedicalOrganization');
    expect(serialized).not.toContain('MedicalBusiness');
    expect(buildInteractionShortAnswer(detail.interaction)).toContain('monitoreo');
    expect(formatSeverityMeta('contraindicated').shortLabel).toBe('Contraindicada');
  });

  it('escapes XML special characters safely for dynamic sitemap output', () => {
    expect(escapeXml('a&b<c>"d"\'e')).toBe('a&amp;b&lt;c&gt;&quot;d&quot;&apos;e');
  });

  it('sanitizes public avatar URLs strictly to HTTPS Supabase public avatars and Google avatars', () => {
    expect(
      sanitizePublicAvatarUrl('https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/doc.png'),
    ).toBe('https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/doc.png');
    expect(
      sanitizePublicAvatarUrl('https://lh3.googleusercontent.com/a/avatar-123'),
    ).toBe('https://lh3.googleusercontent.com/a/avatar-123');
    expect(sanitizePublicAvatarUrl('http://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/doc.png')).toBe('');
    expect(sanitizePublicAvatarUrl('https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/sign/avatars/doc.png')).toBe('');
    expect(sanitizePublicAvatarUrl('https://evil.example/avatar.png')).toBe('');
    expect(sanitizePublicAvatarUrl(null)).toBe('');
  });

  it('computes deterministic fallback initials for validators without photo', () => {
    expect(computeValidatorInitials('Ana Silva')).toBe('AS');
    expect(computeValidatorInitials('Dr. Martín Pérez')).toBe('DP');
    expect(computeValidatorInitials('Single')).toBe('SI');
    expect(computeValidatorInitials('   ')).toBe('AM');
  });

  it('emits reviewedBy with name, license, and profile URL in methodology JSON-LD when public validators exist (#1327)', () => {
    const canonical = 'https://www.autamedica.com/vademecum/metodologia';
    const docId = '550e8400-e29b-41d4-a716-446655440001';
    const withValidators = buildMethodologyStructuredData(
      {
        total_published_interactions: 489,
        validated_interactions_count: 11,
        interactions_with_disagreement_count: 0,
        total_active_validations: 11,
        active_validators_count: 1,
        featured_validators_limit: 20,
        last_activity_at: '2026-12-26T12:00:00Z',
        by_severity: {},
      },
      [
        {
          doctor_id: docId,
          first_name: 'Sint',
          last_name: 'Validador',
          full_name: 'Sint Validador',
          avatar_url: 'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/sint-val.png',
          specialty: 'Clínica Médica',
          care_country: 'AR',
          enrollment_jurisdiction: 'CABA',
          licenses: [{ license_type: 'MN', license_number: '90001' }],
          active_validations_count: 7,
          last_validated_at: '2026-12-26T12:00:00Z',
        },
      ],
      canonical,
    );

    const serialized = JSON.stringify(withValidators);
    expect(serialized).toContain('MedicalWebPage');
    expect(serialized).toContain('reviewedBy');
    expect(serialized).toContain('Sint Validador');
    expect(serialized).toContain('MN 90001');
    expect(serialized).toContain('https://www.autamedica.com/ar/medicos/sint-validador');
    expect(serialized).not.toContain(docId);
    expect(serialized).not.toContain('aggregateRating');
    expect(serialized).not.toContain('MedicalOrganization');

    const withoutValidators = buildMethodologyStructuredData(null, [], canonical);
    expect('reviewedBy' in withoutValidators).toBe(false);
  });

  it('presents founder curator entry without claiming CRM 006402 clinical license (#1340)', () => {
    const founderEntry = {
      doctor_id: '080fb7ae-92b4-44d4-8941-a6db65004b9f',
      first_name: 'Eduardo',
      last_name: 'Marques',
      full_name: 'Eduardo Marques',
      avatar_url: null,
      specialty: 'Clínica Médica',
      care_country: 'BR' as const,
      uf_brazil: 'RS',
      enrollment_jurisdiction: null,
      licenses: [{ license_type: 'CRM', license_number: '006402' }],
      active_validations_count: 5,
      last_validated_at: '2026-12-26T12:00:00Z',
    };
    const clinicalValidator = {
      doctor_id: '550e8400-e29b-41d4-a716-446655440099',
      first_name: 'Sint',
      last_name: 'Clinica',
      full_name: 'Sint Clinica',
      avatar_url: null,
      specialty: 'Clínica Médica',
      care_country: 'BR' as const,
      uf_brazil: 'RS',
      enrollment_jurisdiction: null,
      licenses: [{ license_type: 'CRM', license_number: '54321' }],
      active_validations_count: 6,
      last_validated_at: '2026-12-26T12:00:00Z',
    };

    expect(isFounderCuratorPresentation(founderEntry)).toBe(true);
    expect(isFounderCuratorPresentation(clinicalValidator)).toBe(false);
    expect(getFounderCuratorRoleLabel(false)).toBe('Curador editorial · Fundador');
    expect(getFounderCuratorRoleLabel(true)).toBe('Curador editorial · Fundador');

    const schema = buildMethodologyStructuredData(
      null,
      [founderEntry, clinicalValidator],
      'https://www.autamedica.com/vademecum/metodologia',
    );
    const serialized = JSON.stringify(schema);
    expect(serialized).toContain('Curador editorial · Fundador');
    expect(serialized).not.toContain('006402');
    expect(serialized).toContain('CRM/RS 54321');
  });

  it('enforces Figma design system palette, WCAG AA CTAs, and reduced-motion across public vademecum surfaces (#1340)', () => {
    const severities = ['contraindicated', 'major_action_required', 'moderate_monitor', 'minor'] as const;
    for (const tier of severities) {
      const meta = formatSeverityMeta(tier);
      expect(meta.badgeClass).not.toMatch(/\bamber-\d{2,3}\b|\bcyan-\d{2,3}\b|\bemerald-\d{2,3}\b|\bteal-\d{2,3}\b|\bnavy\b/i);
      expect(meta.borderClass).not.toMatch(/\bamber-\d{2,3}\b|\bcyan-\d{2,3}\b|\bemerald-\d{2,3}\b|\bteal-\d{2,3}\b|\bnavy\b/i);
    }

    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSrc = path.resolve(testDir, '../..');
    const publicPages = [
      'pages/vademecum/index.astro',
      'pages/vademecum/metodologia.astro',
      'pages/vademecum/datos.astro',
      'pages/vademecum/interacciones/[slug].astro',
      'pages/br/vademecum/index.astro',
      'pages/br/vademecum/metodologia.astro',
      'pages/br/vademecum/dados.astro',
      'pages/br/vademecum/interacoes/[slug].astro',
    ];
    const forbiddenPatterns = [
      /\bamber-\d{2,3}\b/,
      /\bcyan-\d{2,3}\b/,
      /\bemerald-\d{2,3}\b/,
      /\bteal-\d{2,3}\b/,
      /\bnavy\b/i,
      /\bbg-gradient-to-/,
      /\bbackdrop-blur/,
      /--shadow-glow/,
      /bg-(?:\[var\(--au-accent\)\]|\[#0ea5e9\]|sky-500)[^\n"']*text-white/i,
    ];

    for (const relPath of publicPages) {
      const source = readFileSync(path.join(webSrc, relPath), 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(source, `${relPath} must not contain ${pattern.source}`).not.toMatch(pattern);
      }
      expect(source, `${relPath} must respect prefers-reduced-motion`).toContain('prefers-reduced-motion: reduce');
      expect(source, `${relPath} must use design system focus rings`).toContain('au-focus-ring');
      expect(source, `${relPath} must use design system interactive motion`).toContain('au-interactive');
    }
  });

  it('validates public API v1 query parameters strictly and rejects invalid filters (#1370)', () => {
    const validList = parsePublicInteractionListQuery(
      new URLSearchParams('severity=contraindicated&target_type=drug&q=etanol&limit=25&offset=10'),
    );
    expect(validList).toEqual({
      ok: true,
      value: {
        severity: 'contraindicated',
        targetType: 'drug',
        search: 'etanol',
        limit: 25,
        offset: 10,
      },
    });

    expect(parsePublicInteractionListQuery(new URLSearchParams('severity=critical')).ok).toBe(false);
    expect(parsePublicInteractionListQuery(new URLSearchParams('target_type=patient')).ok).toBe(false);
    expect(parsePublicInteractionListQuery(new URLSearchParams('limit=0')).ok).toBe(false);
    expect(parsePublicInteractionListQuery(new URLSearchParams('limit=101')).ok).toBe(false);
    expect(parsePublicInteractionListQuery(new URLSearchParams('offset=-5')).ok).toBe(false);

    const validDatasetCsv = parsePublicDatasetQuery(new URLSearchParams('format=csv&severity=major_action_required'));
    expect(validDatasetCsv).toEqual({
      ok: true,
      value: {
        format: 'csv',
        severity: 'major_action_required',
        targetType: null,
        download: true,
      },
    });
    expect(parsePublicDatasetQuery(new URLSearchParams('format=xml')).ok).toBe(false);
  });

  it('serializes public API list/detail items without leaking private doctors or test CRM (#1370)', () => {
    const rawListItem: PublicVademecumListItem = {
      id: 'INT-CH27-ETANOL-METOPROLOL',
      slug: 'etanol-y-metoprolol',
      drug_a_id: 'DRG-ETANOL',
      drug_a_name_es: 'Etanol',
      drug_a_monograph_status: 'interaction_trigger',
      drug_a_priority: 'high',
      target_type: 'drug',
      target_drug_id: 'DRG-METOPROLOL',
      target_drug_name_es: 'Metoprolol',
      target_drug_monograph_status: 'validated_monograph',
      target_family_id: null,
      target_family_name_es: null,
      interaction_type: 'pharmacodynamic',
      severity_tier: 'moderate_monitor',
      clinical_consequence: 'Mayor riesgo de hipotensión ortostática, mareos y sedación.',
      action_now: 'Evitar consumo excesivo de alcohol y vigilar síntomas.',
      total_validations: 2,
      correct_count: 1,
      correct_with_nuance_count: 1,
      incorrect_count: 0,
      last_validated_at: '2026-12-26T10:00:00Z',
      updated_at: '2026-12-13T05:00:00Z',
      featured_validator: {
        doctor_id: '550e8400-e29b-41d4-a716-446655440099',
        first_name: 'Privado',
        last_name: 'Ejemplo',
        full_name: 'Privado Ejemplo',
        care_country: 'AR',
      },
    };

    const apiItem = serializePublicApiInteractionListItem(rawListItem);
    const listSerialized = JSON.stringify(apiItem);
    expect(apiItem.url).toBe('https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol');
    expect(listSerialized).not.toContain('doctor_id');
    expect(listSerialized).not.toContain('Privado Ejemplo');

    const csv = serializeInteractionsToCsv([apiItem]);
    const csvLines = csv.trim().split('\r\n');
    expect(csvLines[0]).toBe(PUBLIC_DATASET_CSV_HEADERS.join(','));
    expect(csvLines).toHaveLength(2);
    expect(csvLines[1]).toContain('"Mayor riesgo de hipotensión ortostática, mareos y sedación."');
    expect(escapeCsvField('Texto "con" comillas, y coma')).toBe('"Texto ""con"" comillas, y coma"');

    const detail: PublicVademecumDetail = {
      canonical_slug: 'etanol-y-metoprolol',
      has_curated_pt_translation: false,
      interaction: {
        id: 'INT-CH27-ETANOL-METOPROLOL',
        source_chapter_id: 'CH-27',
        source_chapter_title: 'Etanol',
        source_pages: 'pp. 961-983',
        source_section: 'Interacciones',
        drug_a_id: 'DRG-ETANOL',
        drug_a_name_es: 'Etanol',
        drug_a_monograph_status: 'interaction_trigger',
        drug_a_dcb_pt: null,
        target_type: 'drug',
        target_drug_id: 'DRG-METOPROLOL',
        target_drug_name_es: 'Metoprolol',
        target_drug_monograph_status: 'validated_monograph',
        target_drug_dcb_pt: 'metoprolol',
        target_family_id: null,
        target_family_name_es: null,
        interaction_type: 'pharmacodynamic',
        severity_tier: 'moderate_monitor',
        clinical_consequence: 'Mayor riesgo de hipotensión ortostática.',
        onset_window: 'hours',
        action_now: 'Evitar consumo excesivo de alcohol.',
        monitoring_required: 'Presión arterial.',
        patient_risk_modifiers: ['Adultos mayores'],
        mechanism: 'Efecto aditivo sobre el tono vascular.',
        aucr_or_magnitude: null,
        evidence_level: 'clinical',
        bibliographic_ref: 'Goodman & Gilman 14e',
        updated_at: '2026-12-13T05:00:00Z',
      },
      consensus: {
        total_validations: 2,
        correct_count: 1,
        correct_with_nuance_count: 1,
        incorrect_count: 0,
        last_validated_at: '2026-12-26T10:00:00Z',
        featured_validators_limit: 20,
        featured_count: 1,
        featured_slots_remaining: 19,
      },
      featured_validators: [
        {
          doctor_id: '080fb7ae-92b4-44d4-8941-a6db65004b9f',
          first_name: 'Eduardo',
          last_name: 'Marques',
          full_name: 'Eduardo Marques',
          specialty: 'Clínica Médica',
          care_country: 'BR',
          uf_brazil: 'RS',
          licenses: [{ license_type: 'CRM', license_number: '006402' }],
          verdict: 'correct',
          nuance_comment: null,
          created_at: '2026-12-26T09:00:00Z',
          updated_at: '2026-12-26T10:00:00Z',
          active_validations_total: 5,
        },
      ],
      disagreement_notes: [
        {
          verdict: 'correct_with_nuance',
          nuance_comment: 'Advertir hipotensión al inicio.',
          updated_at: '2026-12-26T10:00:00Z',
          is_public_validator: false,
          doctor_id: '550e8400-e29b-41d4-a716-446655440077',
          full_name: 'Médico Privado',
          specialty: 'Cardiología',
          care_country: 'AR',
          licenses: [{ license_type: 'MN', license_number: '77777' }],
        },
      ],
      related_interactions: [],
    };

    const apiDetail = serializePublicApiInteractionDetail(detail, '2026-12-28T08:00:00Z');
    const detailSerialized = JSON.stringify(apiDetail);
    expect(apiDetail.public_validators[0].profile_url).toBe('https://www.autamedica.com/br/medicos/eduardo-marques');
    expect(detailSerialized).not.toContain('080fb7ae-92b4-44d4-8941-a6db65004b9f');
    expect(apiDetail.public_validators[0].role_or_specialty).toBe('Curador editorial · Fundador');
    expect(apiDetail.public_validators[0].licenses).toEqual([]);
    expect(detailSerialized).not.toContain('006402');
    expect(apiDetail.disagreement_notes[0].attribution_mode).toBe('anonymous_verified_physician');
    expect(apiDetail.disagreement_notes[0].validator_name).toBeNull();
    expect(apiDetail.disagreement_notes[0].validator_licenses).toEqual([]);
    expect(detailSerialized).not.toContain('Médico Privado');
    expect(detailSerialized).not.toContain('77777');
  });

  it('publishes a stable read-only OpenAPI 3.1.0 spec without internal endpoints, keys, or private entities (#1370)', () => {
    const spec = buildPublicVademecumOpenApiSpec() as {
      openapi: string;
      info: { version: string; license: { identifier: string } };
      paths: Record<string, Record<string, unknown>>;
      components: Record<string, unknown>;
    };

    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.version).toBe(PUBLIC_VADEMECUM_API_VERSION);
    expect(spec.info.license.identifier).toBe('CC-BY-4.0');

    const paths = Object.keys(spec.paths).sort();
    expect(paths).toEqual([
      '/api/v1/vademecum/dataset',
      '/api/v1/vademecum/interactions',
      '/api/v1/vademecum/interactions/{slug}',
      '/api/v1/vademecum/openapi.json',
    ]);

    for (const [route, methods] of Object.entries(spec.paths)) {
      expect(Object.keys(methods), `${route} must expose GET only`).toEqual(['get']);
    }

    expect('securitySchemes' in spec.components).toBe(false);
    const serialized = JSON.stringify(spec);
    expect(serialized).not.toMatch(/\/api\/(?:admin|patients|doctors|pharmacy|auth|ops|webhooks)/);
    const forbiddenCredentialPattern = new RegExp(
      [['service', 'role'].join('_'), ['SUPABASE', ''].join('_'), ['API', 'KEY'].join('_'), 'Bearer'].join('|'),
      'i',
    );
    expect(serialized).not.toMatch(forbiddenCredentialPattern);
  });

  it('builds verified denominator metadata, ES/PT/EN citations, changelog, Dataset JSON-LD, and read-only HTTP helpers (#1370)', async () => {
    expect(PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.published_interactions_baseline).toBe(489);
    expect(PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.loaded_interactions_total).toBe(636);
    expect(PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.pending_interactions_excluded).toBe(147);
    expect(PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.prior_reference_loaded_interactions).toBe(524);
    expect(PUBLIC_VADEMECUM_CHANGELOG.length).toBeGreaterThanOrEqual(4);

    const denominator = buildPublicDenominatorSummary(null);
    expect(denominator.published_interactions_live).toBeNull();
    expect(denominator.repository_corpus_snapshot.loaded_interactions_total).toBe(636);

    const citations = buildPublicVademecumCitations({
      total_published_interactions: 489,
      validated_interactions_count: 11,
      interactions_with_disagreement_count: 0,
      total_active_validations: 11,
      active_validators_count: 2,
      featured_validators_limit: 20,
      last_activity_at: '2026-12-26T12:00:00Z',
      by_severity: {},
    });
    expect(citations.es).toContain('489 interacciones publicadas sobre 636 cargadas');
    expect(citations.pt).toContain('489 interações publicadas de 636 carregadas');
    expect(citations.en).toContain('489 published interactions out of 636 loaded');
    expect(citations.bibtex).toContain('@dataset{autamedica_vademecum_interactions_2026');
    expect(citations.es).toContain('https://www.autamedica.com/vademecum/datos');

    const schema = buildCitableDataStructuredData(null, 'https://www.autamedica.com/vademecum/datos');
    const serializedSchema = JSON.stringify(schema);
    expect(serializedSchema).toContain('"@type":"Dataset"');
    expect(serializedSchema).toContain('"@type":"WebAPI"');
    expect(serializedSchema).toContain('"@type":"DataDownload"');
    expect(serializedSchema).toContain('https://creativecommons.org/licenses/by/4.0/');
    expect(serializedSchema).not.toContain('aggregateRating');
    expect(serializedSchema).not.toContain('MedicalOrganization');
    expect(serializedSchema).not.toContain('MedicalBusiness');

    const optionsRes = buildPublicApiOptionsResponse();
    expect(optionsRes.status).toBe(204);
    expect(optionsRes.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const methodNotAllowed = buildPublicApiMethodNotAllowedResponse();
    expect(methodNotAllowed.status).toBe(405);
    expect(methodNotAllowed.headers.get('Allow')).toBe('GET, HEAD, OPTIONS');
    expect(methodNotAllowed.headers.get('Cache-Control')).toBe('no-store');

    const errRes = buildPublicApiErrorResponse(400, 'invalid_limit', 'Bad limit');
    expect(errRes.status).toBe(400);
    expect(errRes.headers.get('X-Robots-Tag')).toBe('noindex');
    const errBody = await errRes.json() as { error: { code: string } };
    expect(errBody.error.code).toBe('invalid_limit');
  });
});
