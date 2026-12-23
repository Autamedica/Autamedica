import { describe, expect, it } from 'vitest';
import { formatLocalCurrency, formatPlural } from './formatters';
import {
  formatAppointmentSchedule,
  formatCurrencyAmount,
  formatCurrencyFromCents,
  getAppointmentPolicySummary,
  getAppointmentStatusMeta,
  getAppointmentTypeLabel,
  getDateKeyInTimeZone,
  getIsoOffsetForTimeZone,
  getRelativeDayInfo,
  resolvePatientLocalization,
  type CanonicalAppointmentStatus,
} from './patient-localization';
import { localDateTimeInputToIso } from '@/lib/appointments/time';

describe('patient-localization (Issue #1060)', () => {
  it('resolves localization with explicit precedence: care_country -> billing currency and persisted timezone', () => {
    const arInPt = resolvePatientLocalization({
      locale: 'pt',
      careCountry: 'AR',
      patientTimeZone: 'America/Argentina/Buenos_Aires',
    });
    expect(arInPt.locale).toBe('pt');
    expect(arInPt.careCountry).toBe('AR');
    expect(arInPt.currency).toBe('ARS');
    expect(arInPt.timeZone).toBe('America/Argentina/Buenos_Aires');

    const brInEs = resolvePatientLocalization({
      locale: 'es',
      careCountry: 'BR',
      patientTimeZone: 'America/Manaus',
    });
    expect(brInEs.locale).toBe('es');
    expect(brInEs.careCountry).toBe('BR');
    expect(brInEs.currency).toBe('BRL');
    expect(brInEs.timeZone).toBe('America/Manaus');

    const fallbackBrTz = resolvePatientLocalization({
      locale: 'pt',
      careCountry: 'BR',
      patientTimeZone: 'Invalid/Timezone',
    });
    expect(fallbackBrTz.timeZone).toBe('America/Sao_Paulo');
  });

  it('handles midnight rollover accurately across timezones without off-by-one day errors', () => {
    const utcInstant = '2026-12-22T01:30:00Z';

    expect(getDateKeyInTimeZone(utcInstant, 'America/Sao_Paulo')).toBe('2026-12-21');
    expect(getDateKeyInTimeZone(utcInstant, 'America/Argentina/Buenos_Aires')).toBe('2026-12-21');
    expect(getDateKeyInTimeZone(utcInstant, 'Europe/Madrid')).toBe('2026-12-22');

    // Relative "Hoje" / "Amanhã" / "Hoy" / "Mañana" calculated strictly in target IANA TZ.
    const nowUtc = new Date('2026-12-21T23:45:00Z');
    // At 23:45Z: Sao Paulo is Dec 21 20:45; Madrid is Dec 22 00:45.
    const spRel = getRelativeDayInfo(utcInstant, 'pt', 'America/Sao_Paulo', nowUtc);
    expect(spRel.kind).toBe('today');
    expect(spRel.label).toBe('Hoje');

    const madridRel = getRelativeDayInfo(utcInstant, 'es', 'Europe/Madrid', nowUtc);
    expect(madridRel.kind).toBe('today');
    expect(madridRel.label).toBe('Hoy');

    const nextDayUtc = '2026-12-22T15:00:00Z';
    expect(getRelativeDayInfo(nextDayUtc, 'pt', 'America/Sao_Paulo', nowUtc).label).toBe('Amanhã');
    expect(getRelativeDayInfo(nextDayUtc, 'es', 'America/Argentina/Buenos_Aires', nowUtc).label).toBe('Mañana');
  });

  it('handles DST transitions accurately for US and European timezones', () => {
    // US Eastern: Winter (EST = -05:00) vs Summer (EDT = -04:00)
    expect(getIsoOffsetForTimeZone(new Date('2026-01-15T12:00:00Z'), 'America/New_York')).toBe('-05:00');
    expect(getIsoOffsetForTimeZone(new Date('2026-07-15T12:00:00Z'), 'America/New_York')).toBe('-04:00');

    expect(localDateTimeInputToIso('2026-01-15', '10:00', 'America/New_York')).toBe(
      '2026-01-15T15:00:00.000Z',
    );
    expect(localDateTimeInputToIso('2026-07-15', '10:00', 'America/New_York')).toBe(
      '2026-07-15T14:00:00.000Z',
    );

    // Europe/Madrid: Winter (CET = +01:00) vs Summer (CEST = +02:00)
    expect(getIsoOffsetForTimeZone(new Date('2026-01-15T12:00:00Z'), 'Europe/Madrid')).toBe('+01:00');
    expect(getIsoOffsetForTimeZone(new Date('2026-07-15T12:00:00Z'), 'Europe/Madrid')).toBe('+02:00');

    expect(localDateTimeInputToIso('2026-01-15', '10:00', 'Europe/Madrid')).toBe(
      '2026-01-15T09:00:00.000Z',
    );
    expect(localDateTimeInputToIso('2026-07-15', '10:00', 'Europe/Madrid')).toBe(
      '2026-07-15T08:00:00.000Z',
    );
  });

  it('shows explicit timezone label, doctor clock time, and doctor date when midnight differs across zones', () => {
    const schedule = formatAppointmentSchedule('2026-07-15T15:00:00Z', {
      locale: 'pt',
      timeZone: 'America/Manaus', // UTC-4 -> 11:00
      doctorTimeZone: 'America/Sao_Paulo', // UTC-3 -> 12:00
      now: new Date('2026-07-10T12:00:00Z'),
    });

    expect(schedule.timeLabel).toContain('11:00');
    expect(schedule.showTimeZone).toBe(true);
    expect(schedule.doctorDateDiffers).toBe(false);
    expect(schedule.doctorTimeLabel).toContain('12:00');
    expect(schedule.timeZoneLabel).toContain('UTC-4');

    // Midnight rollover between Manaus (Dec 21 23:30) and Sao Paulo (Dec 22 00:30)
    const crossMidnight = formatAppointmentSchedule('2026-12-22T03:30:00Z', {
      locale: 'pt',
      timeZone: 'America/Manaus',
      doctorTimeZone: 'America/Sao_Paulo',
      now: new Date('2026-12-20T12:00:00Z'),
    });
    expect(crossMidnight.dateLabel).toContain('21');
    expect(crossMidnight.timeLabel).toContain('23:30');
    expect(crossMidnight.doctorDateDiffers).toBe(true);
    expect(crossMidnight.doctorTimeLabel).toContain('22');
    expect(crossMidnight.doctorTimeLabel).toContain('00:30');

    const sameTz = formatAppointmentSchedule('2026-07-15T15:00:00Z', {
      locale: 'es',
      timeZone: 'America/Argentina/Buenos_Aires',
      doctorTimeZone: 'America/Argentina/Buenos_Aires',
      now: new Date('2026-07-10T12:00:00Z'),
    });

    expect(sameTz.timeLabel).toContain('12:00');
    expect(sameTz.showTimeZone).toBe(false);
    expect(sameTz.doctorDateDiffers).toBe(false);
    expect(sameTz.doctorTimeLabel).toBeNull();
  });

  it('computes 24h cancellation/reschedule policy deadline in patient timezone', () => {
    const startIso = '2026-12-25T15:00:00Z'; // 12:00 in Sao Paulo / Buenos Aires
    const beforeDeadline = new Date('2026-12-23T12:00:00Z');
    const afterDeadline = new Date('2026-12-25T02:00:00Z');

    const ptBefore = getAppointmentPolicySummary(startIso, {
      locale: 'pt',
      timeZone: 'America/Sao_Paulo',
      now: beforeDeadline,
    });
    expect(ptBefore?.withinFreeWindow).toBe(true);
    expect(ptBefore?.formattedDeadline).toContain('12:00');
    expect(ptBefore?.summaryText).toContain('12:00');

    const esAfter = getAppointmentPolicySummary(startIso, {
      locale: 'es',
      timeZone: 'America/Argentina/Buenos_Aires',
      now: afterDeadline,
    });
    expect(esAfter?.withinFreeWindow).toBe(false);
    expect(esAfter?.consequenceText).toContain('24h');
  });

  it('formats ambiguous currencies with explicit ISO 4217 code and preserves pt-BR / es-AR conventions', () => {
    const arsEs = formatCurrencyAmount(25000, 'ARS', 'es');
    expect(arsEs).toContain('$');
    expect(arsEs).toContain('ARS');

    const arsPt = formatCurrencyFromCents(2500000, 'ARS', 'pt');
    expect(arsPt).toContain('ARS');

    const usdPt = formatCurrencyAmount(49.9, 'USD', 'pt');
    expect(usdPt).toContain('USD');

    const brlPt = formatCurrencyFromCents(14990, 'BRL', 'pt');
    expect(brlPt).toContain('R$');
    expect(brlPt).toContain('149,90');

    const brlEs = formatCurrencyFromCents(14990, 'BRL', 'es');
    expect(brlEs).toContain('BRL');

    expect(formatLocalCurrency('es', 25000, 'ARS')).toContain('ARS');
    expect(formatLocalCurrency('pt', 79, 'BRL')).toContain('R$');
    expect(formatLocalCurrency('es', 79, 'BRL')).toContain('BRL');
    expect(formatCurrencyAmount(1200, 'UYU', 'es')).toContain('UYU');
    expect(formatCurrencyAmount(15000, 'CLP', 'es')).toContain('CLP');
    expect(formatCurrencyAmount(850, 'MXN', 'pt')).toContain('MXN');
  });

  it('pluralizes zero, singular, plural and thousands cleanly in PT and ES', () => {
    expect(
      formatPlural('pt', 0, { zero: 'Nenhuma consulta', one: '{count} consulta', other: '{count} consultas' }),
    ).toBe('Nenhuma consulta');
    expect(
      formatPlural('pt', 1, { one: '{count} consulta', other: '{count} consultas' }),
    ).toBe('1 consulta');
    expect(
      formatPlural('pt', 2, { one: '{count} consulta', other: '{count} consultas' }),
    ).toBe('2 consultas');
    expect(
      formatPlural('es', 10000, { one: '{count} cita', other: '{count} citas' }),
    ).toContain('10.000 citas');
  });

  it('returns translated labels and distinct icons for every canonical status', () => {
    const statuses: CanonicalAppointmentStatus[] = [
      'payment_pending',
      'scheduled',
      'confirmed',
      'in_progress',
      'completed',
      'cancelled',
      'no_show',
      'expired',
    ];

    for (const status of statuses) {
      const esMeta = getAppointmentStatusMeta(status, 'es');
      const ptMeta = getAppointmentStatusMeta(status, 'pt');
      expect(esMeta.label.length).toBeGreaterThan(2);
      expect(ptMeta.label.length).toBeGreaterThan(2);
      expect(esMeta.iconName).toBe(ptMeta.iconName);
      expect(esMeta.badgeClass).not.toMatch(/amber-|emerald-|teal-|navy/i);
      expect(ptMeta.badgeClass).not.toMatch(/amber-|emerald-|teal-|navy/i);
    }
  });

  it('returns localized labels for appointment types in PT and ES', () => {
    expect(getAppointmentTypeLabel('telemedicine', 'es')).toBe('Telemedicina');
    expect(getAppointmentTypeLabel('telemedicine', 'pt')).toBe('Telemedicina');
    expect(getAppointmentTypeLabel('follow_up', 'es')).toBe('Seguimiento');
    expect(getAppointmentTypeLabel('follow_up', 'pt')).toBe('Acompanhamento');
    expect(getAppointmentTypeLabel('emergency', 'es')).toBe('Urgencia');
    expect(getAppointmentTypeLabel('emergency', 'pt')).toBe('Emergência');
    expect(getAppointmentTypeLabel('lab_test', 'es')).toBe('Laboratorio');
    expect(getAppointmentTypeLabel('lab_test', 'pt')).toBe('Laboratório');
    expect(getAppointmentTypeLabel('consultation', 'es')).toBe('Consulta');
    expect(getAppointmentTypeLabel(null, 'pt')).toBe('Consulta');
  });

  it('preserves calendar day across Brazil midnight rollover and handles DST transitions', () => {
    const instantIso = '2026-12-22T03:30:00Z';
    // 03:30Z -> 22:30 on Dec 21 in Rio Branco (UTC-5) vs 00:30 on Dec 22 in Sao Paulo (UTC-3)
    expect(getDateKeyInTimeZone(instantIso, 'America/Rio_Branco')).toBe('2026-12-21');
    expect(getDateKeyInTimeZone(instantIso, 'America/Sao_Paulo')).toBe('2026-12-22');

    const schedule = formatAppointmentSchedule(instantIso, {
      locale: 'pt',
      timeZone: 'America/Rio_Branco',
      doctorTimeZone: 'America/Sao_Paulo',
      now: new Date('2026-12-21T18:00:00Z'),
    });
    expect(schedule.timeLabel).toContain('22:30');
    expect(schedule.doctorTimeLabel).toContain('00:30');
    expect(schedule.doctorDateDiffers).toBe(true);

    // DST offset check: America/New_York winter (-05:00) vs summer (-04:00)
    expect(getIsoOffsetForTimeZone('2026-01-15T12:00:00Z', 'America/New_York')).toBe('-05:00');
    expect(getIsoOffsetForTimeZone('2026-07-15T12:00:00Z', 'America/New_York')).toBe('-04:00');
  });
});
