import { describe, expect, it } from 'vitest';
import {
  buildScopedCsvExport,
  canMutateCountryOrQa,
  classifyAccountQa,
  classifyAccountSanitation,
  evaluateCountryEligibility,
  extractDoctorHabilitations,
  matchesQaScope,
  resolveDoctorDimensions,
  resolveDocumentDemoPolicy,
  resolvePatientDimensions,
  resolveQaEmailRouting,
  summarizeSanitation,
  validateAdminCountryInput,
  validateAdminMutationReason,
} from './country-qa-governance';

describe('Admin Country & QA Governance (Ref #1069)', () => {
  it('separates UI language, base/care country, currency, and habilitations cleanly', () => {
    // Patient using PT UI with base/care country AR
    const patientDims = resolvePatientDimensions({
      baseCountryCode: 'AR',
      careCountry: 'AR',
      preferredLocale: 'pt',
      timezone: 'America/Argentina/Buenos_Aires',
    });
    expect(patientDims).toEqual({
      baseCountry: 'AR',
      careCountry: 'AR',
      countrySource: 'declared',
      preferredLocale: 'pt',
      currency: 'ARS',
      timezone: 'America/Argentina/Buenos_Aires',
    });

    // Doctor using ES UI with base country AR but habilitation only in BR
    const brOnlyHabs = extractDoctorHabilitations({
      care_country: 'AR',
      doctor_licenses: [
        { license_type: 'CRM', license_number: '123456', uf_brazil: 'SP', status: 'active', cfm_validation_status: 'valid' },
      ],
    });
    expect(brOnlyHabs).toHaveLength(1);
    expect(brOnlyHabs[0].country).toBe('BR');

    const mismatch = evaluateCountryEligibility({
      patientCareCountry: patientDims.careCountry,
      patientUiLocale: 'pt',
      doctorBaseCountry: 'AR',
      doctorHabilitations: brOnlyHabs,
      doctorUiLocale: 'es',
    });
    expect(mismatch.eligible).toBe(false);
    expect(mismatch.reason).toBe('doctor_not_habilitated_for_patient_country');
    expect(mismatch.effectiveCurrency).toBe('ARS');
    expect(mismatch.effectiveVademecumCountry).toBe('AR');

    // Doctor using ES UI with active AR habilitation -> eligible for PT-speaking AR patient
    const arHabs = extractDoctorHabilitations({
      care_country: 'AR',
      doctor_licenses: [
        { license_type: 'MN', license_number: '99887', province: 'CABA', status: 'active' },
      ],
    });
    const match = evaluateCountryEligibility({
      patientCareCountry: patientDims.careCountry,
      patientUiLocale: 'pt',
      doctorBaseCountry: 'AR',
      doctorHabilitations: arHabs,
      doctorUiLocale: 'es',
    });
    expect(match.eligible).toBe(true);
    expect(match.effectiveMarket).toBe('AR');
    expect(match.effectiveCurrency).toBe('ARS');
    expect(match.effectiveVademecumCountry).toBe('AR');
  });

  it('never infers patient care country or currency from preferred UI locale', () => {
    const dims = resolvePatientDimensions({
      preferredLocale: 'pt-BR',
      baseCountryCode: null,
      careCountry: null,
      residenceCountryCode: null,
    });
    expect(dims.baseCountry).toBeNull();
    expect(dims.careCountry).toBeNull();
    expect(dims.currency).toBeNull();
    expect(dims.preferredLocale).toBe('pt');

    const eligibility = evaluateCountryEligibility({
      patientCareCountry: dims.careCountry,
      patientUiLocale: 'pt',
      doctorBaseCountry: 'BR',
      doctorHabilitations: [],
      doctorUiLocale: 'pt',
    });
    expect(eligibility.eligible).toBe(false);
    expect(eligibility.reason).toBe('patient_country_missing');
  });

  it('resolves doctor base country independently from preferred locale and languages', () => {
    const dims = resolveDoctorDimensions({
      care_country: 'BR',
      preferredLocale: 'es',
      languages: ['es', 'pt'],
    });
    expect(dims.baseCountry).toBe('BR');
    expect(dims.careCountry).toBe('BR');
    expect(dims.currency).toBe('BRL');
    expect(dims.preferredLocale).toBe('es');
  });

  it('prioritizes explicit DB QA flag and honors audited unmarking while detecting QA signals', () => {
    const now = Date.parse('2026-12-23T12:00:00Z');
    const flaggedExpired = classifyAccountQa(
      {
        isQaFlag: true,
        qaReason: 'Internal regression account',
        qaMarkedAt: '2026-11-01T00:00:00Z',
        qaExpiresAt: '2026-12-01T00:00:00Z',
        email: 'synthetic-user@domain.invalid',
      },
      now,
    );
    expect(flaggedExpired.isQa).toBe(true);
    expect(flaggedExpired.source).toBe('db_flag');
    expect(flaggedExpired.isExpired).toBe(true);

    const auditedUnmarked = classifyAccountQa(
      {
        isQaFlag: false,
        qaMarkedAt: '2026-12-20T00:00:00Z',
        email: 'qa.legacy-real@example.com',
      },
      now,
    );
    expect(auditedUnmarked.isQa).toBe(false);
    expect(auditedUnmarked.source).toBe('db_flag');

    const signalQa = classifyAccountQa({ email: 'doctor+qa@autamedica.test' }, now);
    expect(signalQa.isQa).toBe(true);
    expect(signalQa.source).toBe('signal');

    const realAccount = classifyAccountQa({ email: 'clinician@autamedica.org' }, now);
    expect(realAccount.isQa).toBe(false);
    expect(matchesQaScope(signalQa.isQa, 'real_only')).toBe(false);
    expect(matchesQaScope(signalQa.isQa, 'qa_only')).toBe(true);
    expect(matchesQaScope(signalQa.isQa, 'all')).toBe(true);
    expect(matchesQaScope(realAccount.isQa, 'real_only')).toBe(true);
  });

  it('enforces PDF DEMO policy: real accounts never show DEMO; QA accounts always show QA/DEMO watermark', () => {
    const realPolicy = resolveDocumentDemoPolicy({ isQaAccount: false, countryCode: 'AR' });
    expect(realPolicy.allowDemoWatermark).toBe(false);
    expect(realPolicy.stripDemoCredentials).toBe(true);
    expect(realPolicy.watermarkText).toBeNull();

    const qaPolicyAr = resolveDocumentDemoPolicy({ isQaAccount: true, countryCode: 'AR' });
    expect(qaPolicyAr.allowDemoWatermark).toBe(true);
    expect(qaPolicyAr.watermarkText).toContain('DEMO');

    const qaPolicyBr = resolveDocumentDemoPolicy({ isQaAccount: true, countryCode: 'BR' });
    expect(qaPolicyBr.allowDemoWatermark).toBe(true);
    expect(qaPolicyBr.watermarkText).toContain('DEMO');
  });

  it('isolates outbound emails for QA accounts without touching production recipients', () => {
    const real = resolveQaEmailRouting({
      recipientEmail: 'real.person@autamedica.org',
      qaSinkEmail: 'qa-sink@autamedica.internal',
    });
    expect(real.action).toBe('deliver_production');
    expect(real.effectiveRecipient).toBe('real.person@autamedica.org');

    const qaRerouted = resolveQaEmailRouting({
      recipientEmail: 'patient+qa@autamedica.test',
      qaSinkEmail: 'qa-sink@autamedica.internal',
    });
    expect(qaRerouted.action).toBe('reroute_qa_sink');
    expect(qaRerouted.effectiveRecipient).toBe('qa-sink@autamedica.internal');
    expect(qaRerouted.subjectPrefix).toBe('[QA] ');

    const qaSuppressed = resolveQaEmailRouting({
      recipientEmail: 'patient+qa@autamedica.test',
      isQaFlag: true,
      qaSinkEmail: null,
    });
    expect(qaSuppressed.action).toBe('suppress_qa');
    expect(qaSuppressed.effectiveRecipient).toBeNull();
  });

  it('summarizes sanitation queue accurately without mixing QA into real totals', () => {
    const summary = summarizeSanitation([
      { baseCountry: 'AR', careCountry: 'AR', isQa: false },
      { baseCountry: null, careCountry: null, isQa: false },
      { baseCountry: 'BR', careCountry: 'BR', isQa: true, qaExpired: true },
    ]);
    expect(summary.totalAccounts).toBe(3);
    expect(summary.realTotal).toBe(2);
    expect(summary.qaTotal).toBe(1);
    expect(summary.realMissingCountry).toBe(1);
    expect(summary.qaExpired).toBe(1);
    expect(summary.byCountry).toEqual({ AR: 1, UNKNOWN: 1 });

    expect(
      classifyAccountSanitation({
        baseCountry: null,
        careCountry: null,
        qa: classifyAccountQa({}),
      }),
    ).toBe('missing_country');
  });

  it('validates admin roles, mandatory audit reasons, ISO countries, and scoped CSV exports', () => {
    expect(canMutateCountryOrQa('platform_admin')).toBe(true);
    expect(canMutateCountryOrQa('admin')).toBe(true);
    expect(canMutateCountryOrQa('organization_admin')).toBe(false);

    expect(validateAdminMutationReason('short').ok).toBe(false);
    expect(validateAdminMutationReason('Verified against official ID document').ok).toBe(true);

    expect(validateAdminCountryInput('AR').ok).toBe(true);
    expect(validateAdminCountryInput('argentina').ok).toBe(false);
    expect(validateAdminCountryInput('ZZ').ok).toBe(false);

    const csv = buildScopedCsvExport({
      dataset: 'patients',
      countryFilter: 'AR',
      qaScope: 'real_only',
      localeFilter: 'pt',
      headers: ['id', 'formula_test'],
      rows: [['p-1', '=CMD()']],
      generatedAt: '2026-12-23T08:00:00.000Z',
    });
    expect(csv).toContain('# dataset=patients');
    expect(csv).toContain('# country_filter=AR');
    expect(csv).toContain('# qa_scope=real_only');
    expect(csv).toContain('# qa_included=false');
    expect(csv).toContain('# exported_rows=1');
    expect(csv).toContain("p-1,'=CMD()");
  });
});
