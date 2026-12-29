import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PUBLIC_SITE_ORIGIN,
  buildPublicPhysicianEntityFields,
  buildPublicPhysicianEntityId,
  buildPublicPhysicianStructuredData,
  formatValidationPairAnchorLabel,
  hasCompleteDrugPairAnchor,
  hasDoctorProfileUuidHref,
  toPublicDoctorValidations,
  type PublicDoctorValidationEntry,
} from '../doctors/public-profile-view';
import {
  SITE_ORIGIN,
  auditValidationProfileReciprocity,
  buildDoctorProfileHref,
  buildInteractionHref,
  buildInteractionStructuredData,
  buildMethodologyStructuredData,
  formatValidatorVerifiedLicenseLabel,
  type PublicFeaturedValidator,
  type PublicVademecumDetail,
} from '../vademecum-public';
import {
  buildPtInteractionStructuredData,
  buildPtMethodologyStructuredData,
  getCuratedPtInteractionByEsSlug,
} from '../vademecum-pt-br';

const MATHEUS_DOCTOR_ID = '3dae4600-fbe4-41f4-8ef9-303719179a43';
const EDUARDO_DOCTOR_ID = '080fb7ae-92b4-44d4-8941-a6db65004b9f';

const MATHEUS_VALIDATOR: PublicFeaturedValidator = {
  doctor_id: MATHEUS_DOCTOR_ID,
  public_profile_slug: 'matheus-castro-neves',
  first_name: 'Matheus',
  last_name: 'Castro Neves',
  full_name: 'Matheus Castro Neves',
  avatar_url:
    'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/3dae4600-fbe4-41f4-8ef9-303719179a43/doctor-profile/avatar.jpg',
  specialty: 'Clínica Médica',
  care_country: 'AR',
  enrollment_jurisdiction: 'CABA',
  licenses: [{ license_type: 'MN', license_number: '210910' }],
  verdict: 'correct_with_nuance',
  nuance_comment: 'Interacción correctamente descrita.',
  created_at: '2026-12-16T10:00:00Z',
  updated_at: '2026-12-17T10:00:00Z',
  active_validations_total: 9,
};

const EDUARDO_VALIDATOR: PublicFeaturedValidator = {
  doctor_id: EDUARDO_DOCTOR_ID,
  public_profile_slug: 'eduardo-marques',
  first_name: 'Eduardo',
  last_name: 'Marques',
  full_name: 'Eduardo Marques',
  avatar_url: null,
  specialty: 'Clínica Médica',
  care_country: 'BR',
  uf_brazil: 'RS',
  licenses: [{ license_type: 'CRM', license_number: '006402' }],
  verdict: 'correct',
  nuance_comment: null,
  created_at: '2026-12-25T10:00:00Z',
  updated_at: '2026-12-29T02:35:00Z',
  active_validations_total: 4,
};

interface WitnessInteractionSeed {
  id: string;
  slug: string;
  drugA: string;
  targetType: 'drug' | 'family';
  targetName: string;
  severity: 'contraindicated' | 'major_action_required' | 'moderate_monitor' | 'minor';
  validator: PublicFeaturedValidator;
}

const MATHEUS_WITNESS_INTERACTIONS: readonly WitnessInteractionSeed[] = [
  {
    id: 'INT-APP02-016',
    slug: 'ritonavir-y-sildenafil',
    drugA: 'Ritonavir',
    targetType: 'drug',
    targetName: 'Sildenafil',
    severity: 'contraindicated',
    validator: MATHEUS_VALIDATOR,
  },
  {
    id: 'INT-APP02-022',
    slug: 'ritonavir-y-vardenafil',
    drugA: 'Ritonavir',
    targetType: 'drug',
    targetName: 'Vardenafil',
    severity: 'major_action_required',
    validator: MATHEUS_VALIDATOR,
  },
  {
    id: 'INT-APP02-025',
    slug: 'ciprofloxacina-y-tizanidina',
    drugA: 'Ciprofloxacina',
    targetType: 'drug',
    targetName: 'Tizanidina',
    severity: 'contraindicated',
    validator: MATHEUS_VALIDATOR,
  },
  {
    id: 'INT-APP02-027',
    slug: 'clopidogrel-y-repaglinida',
    drugA: 'Clopidogrel',
    targetType: 'drug',
    targetName: 'Repaglinida',
    severity: 'major_action_required',
    validator: MATHEUS_VALIDATOR,
  },
  {
    id: 'INT-APP02-013',
    slug: 'ritonavir-y-midazolam',
    drugA: 'Ritonavir',
    targetType: 'drug',
    targetName: 'Midazolam',
    severity: 'contraindicated',
    validator: MATHEUS_VALIDATOR,
  },
  {
    id: 'INT-APP02-024',
    slug: 'voriconazol-y-midazolam',
    drugA: 'Voriconazol',
    targetType: 'drug',
    targetName: 'Midazolam',
    severity: 'contraindicated',
    validator: MATHEUS_VALIDATOR,
  },
  {
    id: 'INT-CH32-SACUBITRIL-IECA',
    slug: 'sacubitril-valsartan-y-inhibidores-de-la-enzima-convertidora-de-angiotensina-ieca-acei',
    drugA: 'Sacubitril-valsartán',
    targetType: 'family',
    targetName: 'Inhibidores de la enzima convertidora de angiotensina (IECA / ACEI)',
    severity: 'contraindicated',
    validator: MATHEUS_VALIDATOR,
  },
  {
    id: 'INT-APP02-007',
    slug: 'claritromicina-y-simvastatina',
    drugA: 'Claritromicina',
    targetType: 'drug',
    targetName: 'Simvastatina',
    severity: 'contraindicated',
    validator: MATHEUS_VALIDATOR,
  },
  {
    id: 'INT-APP02-020',
    slug: 'ritonavir-y-voriconazol',
    drugA: 'Ritonavir',
    targetType: 'drug',
    targetName: 'Voriconazol',
    severity: 'contraindicated',
    validator: MATHEUS_VALIDATOR,
  },
];

const EDUARDO_WITNESS_INTERACTIONS: readonly WitnessInteractionSeed[] = [
  {
    id: 'INT-CH36-ENOXAPARINA-ANDEXANET',
    slug: 'enoxaparina-y-andexanet-alfa',
    drugA: 'Enoxaparina',
    targetType: 'drug',
    targetName: 'Andexanet alfa',
    severity: 'contraindicated',
    validator: EDUARDO_VALIDATOR,
  },
  {
    id: 'INT-CH14-ESMOLOL-BB',
    slug: 'esmolol-y-antagonistas-de-los-receptores-adrenergicos-betabloqueantes',
    drugA: 'Esmolol',
    targetType: 'family',
    targetName: 'Antagonistas de los receptores β-adrenérgicos (betabloqueantes)',
    severity: 'contraindicated',
    validator: EDUARDO_VALIDATOR,
  },
  {
    id: 'INT-CH36-WARFARINA-ALTEPLASA',
    slug: 'warfarina-y-alteplasa',
    drugA: 'Warfarina',
    targetType: 'drug',
    targetName: 'Alteplasa',
    severity: 'contraindicated',
    validator: EDUARDO_VALIDATOR,
  },
  {
    id: 'INT-CH32-SACUBITRIL-ARA2',
    slug: 'sacubitril-valsartan-y-antagonistas-de-los-receptores-at1-de-angiotensina-ii-ara2-arb',
    drugA: 'Sacubitril-valsartán',
    targetType: 'family',
    targetName: 'Antagonistas de los receptores AT1 de angiotensina II (ARA2 / ARB)',
    severity: 'contraindicated',
    validator: EDUARDO_VALIDATOR,
  },
];

function buildDetailFromSeed(seed: WitnessInteractionSeed): PublicVademecumDetail {
  return {
    canonical_slug: seed.slug,
    has_curated_pt_translation: Boolean(getCuratedPtInteractionByEsSlug(seed.slug)),
    interaction: {
      id: seed.id,
      source_chapter_id: 'APP-02',
      source_chapter_title: 'Interacciones farmacológicas',
      source_pages: 'p. 2978',
      source_section: 'Interacciones',
      drug_a_id: `DRG-${seed.id}`,
      drug_a_name_es: seed.drugA,
      drug_a_monograph_status: 'validated_monograph',
      drug_a_dcb_pt: null,
      target_type: seed.targetType,
      target_drug_id: seed.targetType === 'drug' ? `DRG-TGT-${seed.id}` : null,
      target_drug_name_es: seed.targetType === 'drug' ? seed.targetName : null,
      target_drug_monograph_status: seed.targetType === 'drug' ? 'validated_monograph' : null,
      target_drug_dcb_pt: null,
      target_family_id: seed.targetType === 'family' ? `FAM-${seed.id}` : null,
      target_family_name_es: seed.targetType === 'family' ? seed.targetName : null,
      interaction_type: 'pharmacokinetic',
      severity_tier: seed.severity,
      clinical_consequence: 'Riesgo clínico clínicamente relevante documentado.',
      onset_window: 'hours',
      action_now: 'Evitar combinación o ajustar bajo control médico.',
      monitoring_required: 'Control clínico estrecho.',
      patient_risk_modifiers: ['Polifarmacia'],
      mechanism: 'Inhibición enzimática o efecto aditivo.',
      aucr_or_magnitude: null,
      evidence_level: 'clinical',
      bibliographic_ref: 'Goodman & Gilman 14e',
      updated_at: '2026-12-28T10:00:00Z',
    },
    consensus: {
      total_validations: 1,
      correct_count: seed.validator.verdict === 'correct' ? 1 : 0,
      correct_with_nuance_count: seed.validator.verdict === 'correct_with_nuance' ? 1 : 0,
      incorrect_count: 0,
      last_validated_at: seed.validator.updated_at,
      featured_validators_limit: 20,
      featured_count: 1,
      featured_slots_remaining: 19,
    },
    featured_validators: [seed.validator],
    disagreement_notes: [],
    related_interactions: [],
  };
}

function toValidationEntry(seed: WitnessInteractionSeed): PublicDoctorValidationEntry {
  return {
    interaction_id: seed.id,
    slug: seed.slug,
    drug_a_name_es: seed.drugA,
    target_type: seed.targetType,
    target_name_es: seed.targetName,
    severity_tier: seed.severity,
    verdict: seed.validator.verdict,
    nuance_comment: seed.validator.nuance_comment,
    updated_at: seed.validator.updated_at,
  };
}

describe('SEO reciprocal validation-profile links, anchor quality, and Physician @id contract (#1411)', () => {
  it('passes full denominator audit with Matheus 9/9 and Eduardo 4/4 (13/13) reciprocal links, zero UUID hrefs, and complete drug-pair anchors', () => {
    const allSeeds = [...MATHEUS_WITNESS_INTERACTIONS, ...EDUARDO_WITNESS_INTERACTIONS];
    const interactions = allSeeds.map(buildDetailFromSeed);

    const matheusValidations = toPublicDoctorValidations({
      total_active: MATHEUS_WITNESS_INTERACTIONS.length,
      last_validated_at: MATHEUS_VALIDATOR.updated_at,
      recent: MATHEUS_WITNESS_INTERACTIONS.map(toValidationEntry),
    });
    const eduardoValidations = toPublicDoctorValidations({
      total_active: EDUARDO_WITNESS_INTERACTIONS.length,
      last_validated_at: EDUARDO_VALIDATOR.updated_at,
      recent: EDUARDO_WITNESS_INTERACTIONS.map(toValidationEntry),
    });

    const report = auditValidationProfileReciprocity({
      interactions,
      doctorProfiles: [
        {
          id: MATHEUS_DOCTOR_ID,
          care_country: 'AR',
          public_profile_slug: 'matheus-castro-neves',
          first_name: 'Matheus',
          last_name: 'Castro Neves',
          full_name: 'Matheus Castro Neves',
          validations: matheusValidations,
        },
        {
          id: EDUARDO_DOCTOR_ID,
          care_country: 'BR',
          public_profile_slug: 'eduardo-marques',
          first_name: 'Eduardo',
          last_name: 'Marques',
          full_name: 'Eduardo Marques',
          validations: eduardoValidations,
        },
      ],
    });

    expect(report.passed).toBe(true);
    expect(report.total_public_validations).toBe(13);
    expect(report.interaction_to_profile_clean_links).toBe(13);
    expect(report.profile_to_interaction_clean_links).toBe(13);
    expect(report.uuid_profile_hrefs).toEqual([]);
    expect(report.profile_anchors_without_pair).toEqual([]);
    expect(report.interaction_links_without_verified_license).toEqual([]);
    expect(report.missing_interaction_to_profile).toEqual([]);
    expect(report.missing_profile_to_interaction).toEqual([]);

    const matheusStats = report.per_doctor.find(
      (doc) => doc.doctorHref === '/ar/medicos/matheus-castro-neves',
    );
    expect(matheusStats).toEqual({
      doctorHref: '/ar/medicos/matheus-castro-neves',
      physicianEntityId: 'https://www.autamedica.com/ar/medicos/matheus-castro-neves#physician',
      fullName: 'Matheus Castro Neves',
      validationsTotal: 9,
      interactionToProfileOk: 9,
      profileToInteractionOk: 9,
      anchorsWithPairOk: 9,
      reviewedByIdOk: 9,
      uuidHrefs: 0,
    });

    const eduardoStats = report.per_doctor.find(
      (doc) => doc.doctorHref === '/br/medicos/eduardo-marques',
    );
    expect(eduardoStats).toEqual({
      doctorHref: '/br/medicos/eduardo-marques',
      physicianEntityId: 'https://www.autamedica.com/br/medicos/eduardo-marques#physician',
      fullName: 'Eduardo Marques',
      validationsTotal: 4,
      interactionToProfileOk: 4,
      profileToInteractionOk: 4,
      anchorsWithPairOk: 4,
      reviewedByIdOk: 4,
      uuidHrefs: 0,
    });

    // Verify all 9 Matheus anchors explicitly include the full drug pair
    for (const entry of matheusValidations.recent) {
      const label = formatValidationPairAnchorLabel(entry);
      expect(hasCompleteDrugPairAnchor(label, entry), `pair anchor missing for ${entry.slug}`).toBe(true);
      expect(label).toBe(`${entry.drug_a_name_es} + ${entry.target_name_es}`);
    }
  });

  it('fails the regression audit if a public validation loses its reciprocal profile backlink, lacks a drug-pair anchor, or exposes a UUID href', () => {
    const sampleDetail = buildDetailFromSeed(MATHEUS_WITNESS_INTERACTIONS[0]);

    // 1. Missing backlink on profile
    const missingBacklink = auditValidationProfileReciprocity({
      interactions: [sampleDetail],
      doctorProfiles: [
        {
          id: MATHEUS_DOCTOR_ID,
          care_country: 'AR',
          public_profile_slug: 'matheus-castro-neves',
          first_name: 'Matheus',
          last_name: 'Castro Neves',
          validations: { total_active: 0, last_validated_at: null, recent: [] },
        },
      ],
    });
    expect(missingBacklink.passed).toBe(false);
    expect(missingBacklink.profile_to_interaction_clean_links).toBe(0);
    expect(missingBacklink.missing_profile_to_interaction).toEqual([
      '/ar/medicos/matheus-castro-neves->ritonavir-y-sildenafil',
    ]);

    // 2. Profile anchor without complete drug pair
    const brokenAnchor = auditValidationProfileReciprocity({
      interactions: [sampleDetail],
      doctorProfiles: [
        {
          id: MATHEUS_DOCTOR_ID,
          care_country: 'AR',
          public_profile_slug: 'matheus-castro-neves',
          first_name: 'Matheus',
          last_name: 'Castro Neves',
          validations: {
            total_active: 1,
            last_validated_at: MATHEUS_VALIDATOR.updated_at,
            recent: [
              {
                interaction_id: 'INT-APP02-016',
                slug: 'ritonavir-y-sildenafil',
                drug_a_name_es: 'Ritonavir',
                target_type: 'drug',
                target_name_es: '',
                severity_tier: 'contraindicated',
                verdict: 'correct',
                nuance_comment: null,
              },
            ],
          },
        },
      ],
    });
    expect(brokenAnchor.passed).toBe(false);
    expect(brokenAnchor.profile_anchors_without_pair).toHaveLength(1);
    expect(hasCompleteDrugPairAnchor('Ver interacción')).toBe(false);
    expect(hasCompleteDrugPairAnchor('Ritonavir + ')).toBe(false);
    expect(hasCompleteDrugPairAnchor('Ritonavir + Sildenafil')).toBe(true);

    // 3. UUID profile href detection and clean builder guarantee
    expect(hasDoctorProfileUuidHref(`/ar/medicos/matheus-castro-neves-${MATHEUS_DOCTOR_ID}`)).toBe(true);
    expect(hasDoctorProfileUuidHref(`https://www.autamedica.com/br/medicos/${EDUARDO_DOCTOR_ID}`)).toBe(true);
    expect(hasDoctorProfileUuidHref('/ar/medicos/matheus-castro-neves')).toBe(false);

    const sanitizedHref = buildDoctorProfileHref({
      id: MATHEUS_DOCTOR_ID,
      care_country: 'AR',
      public_profile_slug: `matheus-castro-neves-${MATHEUS_DOCTOR_ID}`,
      first_name: 'Matheus',
      last_name: 'Castro Neves',
    });
    expect(sanitizedHref).toBe('/ar/medicos/matheus-castro-neves');
    expect(hasDoctorProfileUuidHref(sanitizedHref)).toBe(false);

    // 4. Clinical validator without verified license fails audit
    const detailWithoutLicense: PublicVademecumDetail = {
      ...sampleDetail,
      featured_validators: [
        {
          ...MATHEUS_VALIDATOR,
          licenses: [],
        },
      ],
    };
    const missingLicenseAudit = auditValidationProfileReciprocity({
      interactions: [detailWithoutLicense],
      doctorProfiles: [
        {
          id: MATHEUS_DOCTOR_ID,
          care_country: 'AR',
          public_profile_slug: 'matheus-castro-neves',
          first_name: 'Matheus',
          last_name: 'Castro Neves',
          validations: toPublicDoctorValidations({
            total_active: 1,
            recent: [toValidationEntry(MATHEUS_WITNESS_INTERACTIONS[0])],
          }),
        },
      ],
    });
    expect(missingLicenseAudit.passed).toBe(false);
    expect(missingLicenseAudit.interaction_links_without_verified_license).toEqual([
      'ritonavir-y-sildenafil:Matheus Castro Neves',
    ]);
  });

  it('links interaction and methodology reviewedBy directly to the profile Physician @id without duplicating #1400 fields or inventing data', () => {
    const matheusCanonicalUrl = `${PUBLIC_SITE_ORIGIN}/ar/medicos/matheus-castro-neves`;
    const expectedPhysicianId = buildPublicPhysicianEntityId(matheusCanonicalUrl);
    expect(expectedPhysicianId).toBe('https://www.autamedica.com/ar/medicos/matheus-castro-neves#physician');

    const matheusValidations = toPublicDoctorValidations({
      total_active: MATHEUS_WITNESS_INTERACTIONS.length,
      last_validated_at: MATHEUS_VALIDATOR.updated_at,
      recent: MATHEUS_WITNESS_INTERACTIONS.map(toValidationEntry),
    });

    const profileInput = {
      profile: {
        id: MATHEUS_DOCTOR_ID,
        care_country: 'AR' as const,
        public_profile_slug: 'matheus-castro-neves',
      },
      canonicalUrl: matheusCanonicalUrl,
      pageTitle: 'Matheus Castro Neves · Clínica Médica | AutaMedica',
      description: 'Matheus Castro Neves ejerce en Clínica Médica con MN 210910 verificada.',
      name: 'Matheus Castro Neves',
      specialty: 'Clínica Médica',
      locationRegion: 'CABA',
      licenses: ['MN 210910'],
      authorityLabel: 'SISA · Ministerio de Salud',
      acceptsConsultations: true,
      isPortuguese: false,
      clinicalFocusAreas: [],
      education: [],
      languages: ['Spanish', 'Portuguese'],
      validations: matheusValidations,
    };

    const profileSchema = buildPublicPhysicianStructuredData(profileInput, {
      '@type': 'Physician',
      ...buildPublicPhysicianEntityFields(profileInput),
    }) as { '@graph': Array<Record<string, unknown>> };

    const profilePageNode = profileSchema['@graph'][0];
    const physicianNode = profileSchema['@graph'][1];
    expect(physicianNode['@id']).toBe(expectedPhysicianId);
    expect(profilePageNode.mainEntity).toEqual({ '@id': expectedPhysicianId });
    expect(profilePageNode.significantLink).toEqual(
      MATHEUS_WITNESS_INTERACTIONS.map((seed) => `${SITE_ORIGIN}${buildInteractionHref(seed.slug)}`),
    );

    const forbiddenDuplicatedFields = [
      'hasCredential',
      'makesOffer',
      'openingHoursSpecification',
      'availableService',
      'alumniOf',
      'knowsAbout',
      'knowsLanguage',
      'sameAs',
      'address',
      'areaServed',
      'worksFor',
    ];

    // Check ES interaction pages and curated PT-BR interaction pages for all 9 Matheus validations
    for (const seed of MATHEUS_WITNESS_INTERACTIONS) {
      const detail = buildDetailFromSeed(seed);
      const esSchema = buildInteractionStructuredData(
        detail,
        `${SITE_ORIGIN}${buildInteractionHref(seed.slug)}`,
      ) as { '@graph': Array<Record<string, unknown>> };
      const esPage = esSchema['@graph'][0];
      const esReviewedBy = esPage.reviewedBy as Array<Record<string, unknown>>;
      expect(esReviewedBy).toHaveLength(1);
      expect(esReviewedBy[0]['@type']).toBe('Physician');
      expect(esReviewedBy[0]['@id']).toBe(expectedPhysicianId);
      expect(esReviewedBy[0].url).toBe(matheusCanonicalUrl);
      expect(esReviewedBy[0].name).toBe('Matheus Castro Neves');
      expect(esReviewedBy[0].image).toBe(MATHEUS_VALIDATOR.avatar_url);
      expect(hasDoctorProfileUuidHref(String(esReviewedBy[0].url))).toBe(false);
      expect(hasDoctorProfileUuidHref(String(esReviewedBy[0]['@id']))).toBe(false);
      const esReviewedByWithoutAvatar = Object.fromEntries(
        Object.entries(esReviewedBy[0]).filter(([key]) => key !== 'image'),
      );
      expect(JSON.stringify(esReviewedByWithoutAvatar)).not.toContain(MATHEUS_DOCTOR_ID);
      for (const field of forbiddenDuplicatedFields) {
        expect(field in esReviewedBy[0], `ES reviewedBy must not duplicate #1400 field ${field}`).toBe(false);
      }

      const curatedPt = getCuratedPtInteractionByEsSlug(seed.slug);
      expect(curatedPt, `Expected curated PT-BR pair for witness slug ${seed.slug}`).not.toBeNull();
      if (curatedPt) {
        const ptSchema = buildPtInteractionStructuredData(
          curatedPt,
          detail,
          `${SITE_ORIGIN}/br/vademecum/interacoes/${curatedPt.ptSlug}`,
        ) as { '@graph': Array<Record<string, unknown>> };
        const ptPage = ptSchema['@graph'][0];
        const ptReviewedBy = ptPage.reviewedBy as Array<Record<string, unknown>>;
        expect(ptReviewedBy).toHaveLength(1);
        expect(ptReviewedBy[0]['@type']).toBe('Physician');
        expect(ptReviewedBy[0]['@id']).toBe(expectedPhysicianId);
        expect(ptReviewedBy[0].url).toBe(matheusCanonicalUrl);
        for (const field of forbiddenDuplicatedFields) {
          expect(field in ptReviewedBy[0], `PT reviewedBy must not duplicate #1400 field ${field}`).toBe(false);
        }
      }
    }

    // Check ES and PT methodology structured data also point to the exact Physician @id
    const methodologyValidator = {
      doctor_id: MATHEUS_DOCTOR_ID,
      public_profile_slug: 'matheus-castro-neves',
      first_name: 'Matheus',
      last_name: 'Castro Neves',
      full_name: 'Matheus Castro Neves',
      avatar_url: MATHEUS_VALIDATOR.avatar_url,
      specialty: 'Clínica Médica',
      care_country: 'AR' as const,
      enrollment_jurisdiction: 'CABA',
      licenses: [{ license_type: 'MN', license_number: '210910' }],
      active_validations_count: 9,
      last_validated_at: MATHEUS_VALIDATOR.updated_at,
    };

    const esMethodology = buildMethodologyStructuredData(
      null,
      [methodologyValidator],
      `${SITE_ORIGIN}/vademecum/metodologia`,
    );
    const ptMethodology = buildPtMethodologyStructuredData(
      null,
      [methodologyValidator],
      `${SITE_ORIGIN}/br/vademecum/metodologia`,
    );
    expect((esMethodology.reviewedBy as Array<Record<string, unknown>>)[0]['@id']).toBe(expectedPhysicianId);
    expect((ptMethodology.reviewedBy as Array<Record<string, unknown>>)[0]['@id']).toBe(expectedPhysicianId);

    // Verified license labels next to interaction links (ES/PT) + founder curator guard
    expect(formatValidatorVerifiedLicenseLabel(MATHEUS_VALIDATOR, false)).toBe(
      'MN 210910 · Matrícula verificada',
    );
    expect(formatValidatorVerifiedLicenseLabel(MATHEUS_VALIDATOR, true)).toBe(
      'MN 210910 · Registro verificado',
    );
    expect(formatValidatorVerifiedLicenseLabel(EDUARDO_VALIDATOR, false)).toBe('');
    expect(formatValidatorVerifiedLicenseLabel(EDUARDO_VALIDATOR, true)).toBe('');
  });

  it('enforces clean anchor markup, visible verified license next to links, and zero UUID profile hrefs across public Astro templates', () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSrc = path.resolve(testDir, '../..');

    const profileSource = readFileSync(
      path.join(webSrc, 'pages/[country]/medicos/[doctorSlug].astro'),
      'utf8',
    );
    const validationsLibraryComponentSource = readFileSync(
      path.join(webSrc, 'components/seo/DoctorValidationsLibrary.astro'),
      'utf8',
    );
    const validationsLibraryModuleSource = readFileSync(
      path.join(webSrc, 'lib/doctor-validations-library.ts'),
      'utf8',
    );
    expect(profileSource).toContain('DoctorValidationsLibrary');
    expect(profileSource).toContain('organizeDoctorValidationsLibrary');
    expect(validationsLibraryModuleSource).toContain('formatValidationPairAnchorLabel');
    expect(validationsLibraryComponentSource).toMatch(
      /<h3[^>]*>\s*<a[^>]*href=\{buildInteractionHref\(entry\.slug\)\}[^>]*>\s*\{entry\.pair_anchor_label\}\s*<\/a>\s*<\/h3>/s,
    );
    expect(validationsLibraryComponentSource).not.toMatch(
      /<a[^>]*href=\{buildInteractionHref\(entry\.slug\)\}[^>]*>(?:(?!<\/a>)[\s\S])*?nuance_comment(?:(?!<\/a>)[\s\S])*?<\/a>/,
    );
    expect(profileSource).not.toMatch(
      /<a[^>]*href=\{buildInteractionHref\(entry\.slug\)\}[^>]*>(?:(?!<\/a>)[\s\S])*?nuance_comment(?:(?!<\/a>)[\s\S])*?<\/a>/,
    );

    const interactionPages = [
      'pages/vademecum/interacciones/[slug].astro',
      'pages/br/vademecum/interacoes/[slug].astro',
    ];
    for (const relPath of interactionPages) {
      const source = readFileSync(path.join(webSrc, relPath), 'utf8');
      expect(source, `${relPath} must use formatValidatorVerifiedLicenseLabel`).toContain(
        'formatValidatorVerifiedLicenseLabel',
      );
      expect(source, `${relPath} must not emit duplicate empty avatar anchor to valHref`).not.toMatch(
        /<a[^>]*href=\{valHref\}[^>]*aria-label=\{validator\.full_name\}/,
      );
      expect(source, `${relPath} must link doctor profiles strictly through buildDoctorProfileHref`).toContain(
        'buildDoctorProfileHref',
      );
    }

    const publicPagesWithDoctorLinks = [
      'pages/[country]/medicos/[doctorSlug].astro',
      'pages/vademecum/index.astro',
      'pages/vademecum/metodologia.astro',
      'pages/vademecum/interacciones/[slug].astro',
      'pages/br/vademecum/index.astro',
      'pages/br/vademecum/metodologia.astro',
      'pages/br/vademecum/interacoes/[slug].astro',
    ];
    for (const relPath of publicPagesWithDoctorLinks) {
      const source = readFileSync(path.join(webSrc, relPath), 'utf8');
      expect(source, `${relPath} must never interpolate doctor_id into a /medicos/ href`).not.toMatch(
        /\/medicos\/[^"'`\s]*(?:doctor_id|profile\.id)/,
      );
    }
  });
});
