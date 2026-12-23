import { describe, expect, it } from 'vitest';
import {
  buildAdminCsv,
  buildAdminModuleHref,
  buildAdminRecordDeepLink,
  computeAdminPeriodRange,
  doesOperatorLocaleDifferFromRecordCountry,
  formatAdminCurrency,
  formatAdminDateTime,
  formatAdminDualDateTime,
  isInstantInAdminPeriod,
  resolveAdminOperatorPreferences,
  resolveLocalDayEndExclusiveUtc,
  resolveLocalDayStartUtc,
  sanitizeAdminQueryParams,
  translateAdminError,
} from './operator-context';
import { buildInvestorXlsx } from '../social-agents/investor-xlsx';

describe('Admin operator timezone & dual-clock formatting (Ref #1072)', () => {
  it('converts the same UTC instant accurately for America/Sao_Paulo vs Europe/Madrid and labels offsets', () => {
    const utcInstant = '2026-12-23T01:30:00.000Z';

    const spText = formatAdminDateTime(utcInstant, {
      locale: 'pt',
      timeZone: 'America/Sao_Paulo',
    });
    const madridText = formatAdminDateTime(utcInstant, {
      locale: 'es',
      timeZone: 'Europe/Madrid',
    });

    expect(spText).toContain('22');
    expect(spText).toContain('22:30');
    expect(spText).toContain('UTC-3');

    expect(madridText).toContain('23');
    expect(madridText).toContain('02:30');
    expect(madridText).toContain('UTC+1');
  });

  it('shows dual time when operator timezone and record timezone differ, and hides dual time when offsets match', () => {
    const utcInstant = '2026-07-15T18:00:00.000Z';

    const different = formatAdminDualDateTime(
      utcInstant,
      { locale: 'pt', timeZone: 'America/Sao_Paulo' },
      { timeZone: 'America/Manaus' },
    );
    expect(different.valid).toBe(true);
    expect(different.differs).toBe(true);
    expect(different.operatorText).toContain('15:00');
    expect(different.operatorText).toContain('UTC-3');
    expect(different.recordText).toContain('14:00');
    expect(different.recordText).toContain('UTC-4');

    const sameOffset = formatAdminDualDateTime(
      utcInstant,
      { locale: 'pt', timeZone: 'America/Sao_Paulo' },
      { country: 'AR' },
    );
    expect(sameOffset.valid).toBe(true);
    expect(sameOffset.differs).toBe(false);
    expect(sameOffset.recordText).toBeNull();
  });

  it('flags when operator UI locale diverges from operated record country', () => {
    expect(doesOperatorLocaleDifferFromRecordCountry('pt', 'AR')).toBe(true);
    expect(doesOperatorLocaleDifferFromRecordCountry('es', 'BR')).toBe(true);
    expect(doesOperatorLocaleDifferFromRecordCountry('pt', 'BR')).toBe(false);
    expect(doesOperatorLocaleDifferFromRecordCountry('es', 'AR')).toBe(false);
    expect(doesOperatorLocaleDifferFromRecordCountry('pt', null)).toBe(false);
  });

  it('formats currencies using operator locale and ISO code for ambiguous $ symbols', () => {
    const arsInPt = formatAdminCurrency(15000, 'pt', 'ARS');
    const brlInEs = formatAdminCurrency(79, 'es', 'BRL');
    expect(arsInPt).toContain('ARS');
    expect(brlInEs).toContain('BRL');
  });
});

describe('Admin explicit IANA period boundaries & DST safety (Ref #1072)', () => {
  it('classifies midnight-boundary instants according to chosen IANA timezone', () => {
    // 2026-12-23T01:30:00Z is:
    // - 2026-12-22 22:30 in America/Sao_Paulo (UTC-3)
    // - 2026-12-23 01:30 in UTC
    const nearUtcMidnight = '2026-12-23T01:30:00.000Z';
    const now = new Date('2026-12-23T12:00:00.000Z');

    const todaySaoPaulo = computeAdminPeriodRange({
      preset: 'today',
      timeZone: 'America/Sao_Paulo',
      now,
    });
    const yesterdaySaoPaulo = computeAdminPeriodRange({
      preset: 'yesterday',
      timeZone: 'America/Sao_Paulo',
      now,
    });
    const todayUtc = computeAdminPeriodRange({
      preset: 'today',
      timeZone: 'UTC',
      now,
    });

    expect(todaySaoPaulo.fromDate).toBe('2026-12-23');
    expect(todaySaoPaulo.startUtcIso).toBe('2026-12-23T03:00:00.000Z');
    expect(todaySaoPaulo.endUtcIso).toBe('2026-12-24T03:00:00.000Z');

    expect(isInstantInAdminPeriod(nearUtcMidnight, todaySaoPaulo)).toBe(false);
    expect(isInstantInAdminPeriod(nearUtcMidnight, yesterdaySaoPaulo)).toBe(true);
    expect(isInstantInAdminPeriod(nearUtcMidnight, todayUtc)).toBe(true);
  });

  it('handles DST spring-forward (23h day) and fall-back (25h day) without 1-hour drift', () => {
    // America/New_York springs forward on 2026-03-08 (UTC-5 -> UTC-4): 23-hour day
    const springStart = resolveLocalDayStartUtc('2026-03-08', 'America/New_York');
    const springEnd = resolveLocalDayEndExclusiveUtc('2026-03-08', 'America/New_York');
    expect(springStart.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(springEnd.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect((springEnd.getTime() - springStart.getTime()) / 3_600_000).toBe(23);

    // America/New_York falls back on 2026-11-01 (UTC-4 -> UTC-5): 25-hour day
    const fallStart = resolveLocalDayStartUtc('2026-11-01', 'America/New_York');
    const fallEnd = resolveLocalDayEndExclusiveUtc('2026-11-01', 'America/New_York');
    expect(fallStart.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(fallEnd.toISOString()).toBe('2026-11-02T05:00:00.000Z');
    expect((fallEnd.getTime() - fallStart.getTime()) / 3_600_000).toBe(25);

    // Custom range across DST transition keeps exact local midnights
    const customRange = computeAdminPeriodRange({
      preset: 'custom',
      timeZone: 'Europe/Madrid',
      fromDate: '2026-03-29',
      toDate: '2026-03-29',
    });
    expect(customRange.startUtcIso).toBe('2026-03-28T23:00:00.000Z');
    expect(customRange.endUtcIso).toBe('2026-03-29T22:00:00.000Z');
    expect((customRange.endMs! - customRange.startMs!) / 3_600_000).toBe(23);
  });

  it('computes this_week starting Monday 00:00 in operator timezone', () => {
    // 2026-12-23 is Wednesday
    const range = computeAdminPeriodRange({
      preset: 'this_week',
      timeZone: 'America/Sao_Paulo',
      now: new Date('2026-12-23T15:00:00.000Z'),
    });
    expect(range.fromDate).toBe('2026-12-21');
    expect(range.toDate).toBe('2026-12-27');
    expect(range.startUtcIso).toBe('2026-12-21T03:00:00.000Z');
    expect(range.endUtcIso).toBe('2026-12-28T03:00:00.000Z');
  });
});

describe('Admin exports, preferences resolution, URL context & PII-safe deep links (Ref #1072)', () => {
  it('declares explicit timezone and localized headers in CSV exports', () => {
    const range = computeAdminPeriodRange({
      preset: 'today',
      timeZone: 'America/Sao_Paulo',
      now: new Date('2026-12-23T12:00:00.000Z'),
    });

    const csvPt = buildAdminCsv({
      reportTitle: 'Relatório Executivo',
      prefs: { locale: 'pt', timeZone: 'America/Sao_Paulo', defaultCountry: 'BR' },
      countryFilter: 'BR',
      periodRange: range,
      generatedAt: new Date('2026-12-23T12:00:00.000Z'),
      headers: ['Indicador', 'Valor'],
      rows: [['Consultas', 12]],
    });

    expect(csvPt).toContain('Fuso horário declarado,America/Sao_Paulo (UTC-3)');
    expect(csvPt).toContain('Idioma da exportação,PT');
    expect(csvPt).toContain('2026-12-23T03:00:00.000Z');
    expect(csvPt).toContain('Indicador,Valor');
  });

  it('declares timezone and localizes column headers in investor XLSX export', () => {
    const bytesPt = buildInvestorXlsx(
      [{ organization_name: 'Canary', country_code: 'BR', created_at: '2026-12-23T01:30:00.000Z' }],
      { locale: 'pt', timeZone: 'America/Sao_Paulo', generatedAt: new Date('2026-12-23T12:00:00.000Z') },
    );
    const decodedPt = new TextDecoder().decode(bytesPt);
    expect(decodedPt).toContain('Fuso horário declarado: America/Sao_Paulo (UTC-3)');
    expect(decodedPt).toContain('Fundo / Organização');
    expect(decodedPt).toContain('22:30');
  });

  it('resolves preferences deterministically across metadata, cookies, and fallbacks', () => {
    const resolved = resolveAdminOperatorPreferences({
      savedMetadata: {
        admin_preferences: {
          locale: 'pt',
          timeZone: 'America/Manaus',
          defaultCountry: 'BR',
        },
      },
      cookieHeader: 'au-locale=es; au-admin-tz=America/Argentina/Buenos_Aires',
    });

    expect(resolved.locale).toBe('pt');
    expect(resolved.timeZone).toBe('America/Manaus');
    expect(resolved.defaultCountry).toBe('BR');
  });

  it('preserves shared context across modules and strips PII parameters from URLs and deep links', () => {
    const dirty = sanitizeAdminQueryParams(
      '?country=BR&period=today&tz=America/Sao_Paulo&email=secret@example.com&cpf=12345678900&dni=30111222&record=doc-42',
    );
    expect(dirty.get('country')).toBe('BR');
    expect(dirty.get('period')).toBe('today');
    expect(dirty.get('tz')).toBe('America/Sao_Paulo');
    expect(dirty.get('record')).toBe('doc-42');
    expect(dirty.get('email')).toBeNull();
    expect(dirty.get('cpf')).toBeNull();
    expect(dirty.get('dni')).toBeNull();

    const moduleHref = buildAdminModuleHref(
      '/admin/finance',
      '?country=BR&period=custom&from=2026-12-01&to=2026-12-23&tz=America/Sao_Paulo&record=old-1&email=leak@test.com',
    );
    expect(moduleHref).toBe(
      '/admin/finance?country=BR&period=custom&from=2026-12-01&to=2026-12-23&tz=America%2FSao_Paulo',
    );

    const deepLink = buildAdminRecordDeepLink('/admin/governance', 'cert-999', {
      tab: 'documents',
      recordKind: 'certificate',
      currentSearch: '?country=AR&period=7d&tz=America/Argentina/Buenos_Aires&phone=555',
      origin: 'https://www.autamedica.com',
    });
    expect(deepLink).toContain('https://www.autamedica.com/admin/governance?');
    expect(deepLink).toContain('tab=documents');
    expect(deepLink).toContain('record=cert-999');
    expect(deepLink).toContain('recordKind=certificate');
    expect(deepLink).not.toContain('phone=');
  });

  it('translates raw admin error codes into localized ES/PT messages', () => {
    expect(translateAdminError('forbidden', 'pt')).toContain('Acesso negado');
    expect(translateAdminError('forbidden', 'es')).toContain('Acceso denegado');
    expect(translateAdminError('invalid_timezone', 'pt')).toContain('IANA');
  });
});
