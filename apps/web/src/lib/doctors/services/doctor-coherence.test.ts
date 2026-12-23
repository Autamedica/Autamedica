import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDoctorEarningsCsv,
  buildDoctorPatientCareSummaries,
  computeDoctorAgendaCounters,
  computeDoctorPatientCounters,
  evaluateDoctorPayoutReadiness,
  filterDoctorPatients,
  formatDoctorAppointmentSchedule,
  formatDoctorHumanError,
  formatDoctorMoney,
  formatPatientDocument,
  getDoctorEarningStatusMeta,
  normalizeDoctorPatient,
  reconcileDoctorEarningsLedger,
  resolveDoctorLocalization,
  type DoctorEarningLedgerRow,
} from './doctor-coherence';

const WEB_SRC = path.resolve(__dirname, '../../..');

describe('Doctor Portal Coherence (Issue #1064)', () => {
  describe('localization and cross-timezone scheduling', () => {
    it('resolves BR doctor timezone, currency, and PT locale from persisted profile', () => {
      const loc = resolveDoctorLocalization(
        {
          doctor: { careCountry: 'BR', timezone: 'America/Manaus' },
        },
        new Date('2026-06-15T15:00:00Z'),
      );

      expect(loc.locale).toBe('pt');
      expect(loc.careCountry).toBe('BR');
      expect(loc.currency).toBe('BRL');
      expect(loc.timeZone).toBe('America/Manaus');
      expect(loc.timeZoneTag).toContain('Manaus');
      expect(loc.timeZoneTag).toContain('UTC-4');
    });

    it('renders the same UTC instant in doctor timezone and shows patient timezone when offsets differ', () => {
      // 18:00Z = 14:00 in Manaus (UTC-4) and 15:00 in Buenos Aires (UTC-3)
      const formatted = formatDoctorAppointmentSchedule('2026-06-15T18:00:00Z', {
        locale: 'pt',
        doctorTimeZone: 'America/Manaus',
        patientTimeZone: 'America/Argentina/Buenos_Aires',
        now: new Date('2026-06-15T12:00:00Z'),
      });

      expect(formatted.timeLabel).toBe('14:00');
      expect(formatted.timeZoneLabel).toContain('UTC-4');
      expect(formatted.patientTimeLabel).toBe('15:00');
      expect(formatted.patientTimeZoneLabel).toContain('UTC-3');
      expect(formatted.relativeDay.kind).toBe('today');
      expect(formatted.relativeDay.label).toBe('Hoje');
    });

    it('computes auditable agenda counters strictly in the doctor timezone', () => {
      const now = new Date('2026-06-15T14:00:00Z'); // 11:00 in Sao Paulo (-03:00)
      const counters = computeDoctorAgendaCounters(
        [
          { start_time: '2026-06-15T15:00:00Z', status: 'confirmed', duration_minutes: 30 },
          { start_time: '2026-06-15T16:00:00Z', status: 'scheduled', duration_minutes: 30 },
          { start_time: '2026-06-15T17:00:00Z', status: 'cancelled', duration_minutes: 30 },
          { start_time: '2026-06-15T12:00:00Z', status: 'completed', duration_minutes: 30 },
          { start_time: '2026-06-16T15:00:00Z', status: 'payment_pending', duration_minutes: 30 },
        ],
        'America/Sao_Paulo',
        now,
      );

      expect(counters.total).toBe(5);
      expect(counters.todayActive).toBe(2);
      expect(counters.todayCompleted).toBe(1);
      expect(counters.todayTotal).toBe(3); // excludes cancelled
      expect(counters.cancelled).toBe(1);
      expect(counters.completed).toBe(1);
      expect(counters.pendingPayment).toBe(1);
    });
  });

  describe('patient normalization, search, filters, and auditable counters', () => {
    it('normalizes both camelCase and snake_case patient rows and matches accent/document queries', () => {
      const now = new Date('2026-06-15T14:00:00Z');
      const patients = [
        normalizeDoctorPatient({
          id: 'pat-1',
          dni: '12345678901',
          careCountry: 'BR',
          birthDate: '1988-04-10',
          gender: 'female',
          profile: {
            firstName: 'Júlia',
            lastName: 'Nogueira',
            email: 'julia@example.com',
            phone: '+5511999990000',
          },
        }),
        normalizeDoctorPatient({
          id: 'pat-2',
          dni: '34567890',
          care_country: 'AR',
          birth_date: '1990-08-20',
          gender: 'male',
          isExternal: true,
          profile: {
            first_name: 'Martín',
            last_name: 'Pérez',
            email: 'martin@example.com',
            phone: '+5491112345678',
          },
        }),
      ];

      expect(formatPatientDocument(patients[0].document, patients[0].careCountry)).toBe(
        'CPF 123.456.789-01',
      );
      expect(formatPatientDocument(patients[1].document, patients[1].careCountry)).toBe(
        'DNI 34.567.890',
      );

      const summaries = buildDoctorPatientCareSummaries(
        [
          {
            id: 'apt-1',
            patient_id: 'pat-1',
            start_time: '2026-06-15T16:00:00Z',
            status: 'confirmed',
            type: 'telemedicine',
          },
          {
            id: 'apt-2',
            patient_id: 'pat-2',
            start_time: '2026-06-10T15:00:00Z',
            status: 'completed',
            type: 'consultation',
          },
        ],
        'America/Sao_Paulo',
        now,
      );

      const counters = computeDoctorPatientCounters(patients, summaries);
      expect(counters).toEqual({
        total: 2,
        today: 1,
        upcoming: 1,
        attended: 1,
        external: 1,
        completeIdentity: 2,
      });

      // Accent-insensitive name search
      const byName = filterDoctorPatients(patients, summaries, {
        search: 'julia',
        filter: 'all',
        now,
      });
      expect(byName.map((p) => p.id)).toEqual(['pat-1']);

      // Document digit search ignoring formatting
      const byCpf = filterDoctorPatients(patients, summaries, {
        search: '123.456.789-01',
        filter: 'all',
        now,
      });
      expect(byCpf.map((p) => p.id)).toEqual(['pat-1']);

      // Filter counts reconcile 1-to-1 with filtered lists
      expect(filterDoctorPatients(patients, summaries, { filter: 'today', now })).toHaveLength(
        counters.today,
      );
      expect(filterDoctorPatients(patients, summaries, { filter: 'attended', now })).toHaveLength(
        counters.attended,
      );
      expect(filterDoctorPatients(patients, summaries, { filter: 'external', now })).toHaveLength(
        counters.external,
      );
    });
  });

  describe('earnings ledger reconciliation, currency formatting, and CSV export', () => {
    const sampleLedger: DoctorEarningLedgerRow[] = [
      {
        id: 'earn-1',
        gross_amount: 15000,
        platform_fee_amount: 2700,
        processor_fee_amount: 0,
        net_amount: 12300,
        currency: 'BRL',
        status: 'paid',
        created_at: '2026-06-10T15:00:00Z',
        paid_at: '2026-06-12T15:00:00Z',
        dispatch_request_id: null,
        appointment_id: 'apt-br-1',
      },
      {
        id: 'earn-2',
        gross_amount: 10000,
        platform_fee_amount: 1800,
        processor_fee_amount: 0,
        net_amount: 8200,
        currency: 'BRL',
        status: 'pending',
        created_at: '2026-06-14T15:00:00Z',
        paid_at: null,
        dispatch_request_id: 'disp-br-1',
        appointment_id: null,
      },
      {
        id: 'earn-3',
        gross_amount: 15000,
        platform_fee_amount: 2700,
        processor_fee_amount: 0,
        net_amount: 12300,
        currency: 'BRL',
        status: 'refunded',
        created_at: '2026-06-11T15:00:00Z',
        paid_at: null,
        metadata: { refund_reason: 'Cancelamento dentro do prazo' },
        dispatch_request_id: null,
        appointment_id: 'apt-br-2',
      },
      {
        id: 'earn-4',
        gross_amount: 2500000,
        platform_fee_amount: 450000,
        processor_fee_amount: 0,
        net_amount: 2050000,
        currency: 'ARS',
        status: 'pending',
        created_at: '2026-06-15T14:00:00Z',
        paid_at: null,
        dispatch_request_id: null,
        appointment_id: 'apt-ar-1',
      },
    ];

    it('reconciles gross, platform fee, net pending, paid, refunded, and accrued strictly in integer cents', () => {
      const reconciled = reconcileDoctorEarningsLedger(sampleLedger);

      expect(reconciled.byCurrency.BRL.grossTotal).toBe(25000);
      expect(reconciled.byCurrency.BRL.platformFeeTotal).toBe(4500);
      expect(reconciled.byCurrency.BRL.paid).toBe(12300);
      expect(reconciled.byCurrency.BRL.pending).toBe(8200);
      expect(reconciled.byCurrency.BRL.accrued).toBe(20500);
      expect(reconciled.byCurrency.BRL.refunded).toBe(12300);
      expect(reconciled.byCurrency.ARS.accrued).toBe(2050000);
      expect(reconciled.completedDispatchCount).toBe(1);
      expect(reconciled.completedAppointmentCount).toBe(3);

      // Unambiguous ISO currency code always included
      expect(formatDoctorMoney(2050000, 'ARS', 'es')).toContain('ARS');
      expect(formatDoctorMoney(12300, 'BRL', 'pt')).toContain('BRL');

      // Refund preserves original row with explicit explanation
      const refundMeta = getDoctorEarningStatusMeta(sampleLedger[2], 'pt');
      expect(refundMeta.label).toBe('Estornado');
      expect(refundMeta.explanation).toBe('Cancelamento dentro do prazo');
    });

    it('exports RFC-4180 CSV whose rows reconcile to the exact cent with the ledger summary', () => {
      const csv = buildDoctorEarningsCsv(sampleLedger, 'pt', 'America/Sao_Paulo');
      const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
      expect(lines).toHaveLength(sampleLedger.length + 1);
      expect(lines[0]).toContain('Bruto,Taxa Plataforma,Taxa Processador,Liquido,Status');
      expect(lines[1]).toContain('BRL,150.00,27.00,0.00,123.00,Pago');
      expect(lines[3]).toContain('BRL,150.00,27.00,0.00,123.00,Estornado');
      expect(lines[4]).toContain('ARS,25000.00,4500.00,0.00,20500.00,Pendente');
    });

    it('validates payout readiness per country without mixing AR and BR rules', () => {
      const brMissing = evaluateDoctorPayoutReadiness({ careCountry: 'BR' }, 'pt');
      expect(brMissing.ready).toBe(false);
      expect(brMissing.message).toContain('PIX');

      const arMissing = evaluateDoctorPayoutReadiness({ careCountry: 'AR' }, 'es');
      expect(arMissing.ready).toBe(false);
      expect(arMissing.message).toContain('CBU');

      const arReady = evaluateDoctorPayoutReadiness(
        { careCountry: 'AR', payoutAlias: 'dr.martinez.mp' },
        'es',
      );
      expect(arReady.ready).toBe(true);
      expect(arReady.message).toBeNull();
    });
  });

  describe('human errors with correlation IDs', () => {
    it('never exposes raw error codes in PT or ES and attaches a correlation ID', () => {
      const conflictPt = formatDoctorHumanError(new Error('SCHEDULING_CONFLICT'), 'pt', 'DOC-TEST');
      expect(conflictPt.message).toContain('horário já está ocupado');
      expect(conflictPt.message).not.toContain('SCHEDULING_CONFLICT');
      expect(conflictPt.correlationId).toBe('DOC-TEST');

      const accessEs = formatDoctorHumanError(new Error('patient_not_assigned_to_doctor'), 'es');
      expect(accessEs.message).toContain('vínculo de atención activo');
      expect(accessEs.message).not.toContain('patient_not_assigned_to_doctor');
      expect(accessEs.correlationId).toMatch(/^DOC-/);
    });
  });

  describe('Doctor portal visual & architectural contract (Issue #1064)', () => {
    it('enforces white + sky-blue branding with zero cyan, amber, emerald, teal, or navy tokens', () => {
      const doctorSurfaceFiles = [
        'components/doctors/DoctorsPortalFrame.tsx',
        'components/doctors/DoctorsDashboardPage.tsx',
        'components/doctors/DoctorsAppointmentsPage.tsx',
        'components/doctors/DoctorsPatientsPage.tsx',
        'components/doctors/DoctorsAccountingPage.tsx',
        'components/doctors/DoctorNotificationsBell.tsx',
        'components/doctors/appointments/AppointmentsPanel.tsx',
        'components/doctors/appointments/AppointmentDetailsPanel.tsx',
        'components/doctors/appointments/AvailabilityEditor.tsx',
        'components/doctors/appointments/CreateAppointmentModal.tsx',
        'components/doctors/patients/PatientsPanel.tsx',
        'components/doctors/pharmacy/DoctorOnDutyWidget.tsx',
      ];

      const forbiddenPatterns = [
        /\bcyan-\d{2,3}\b/,
        /\bamber-\d{2,3}\b/,
        /\bemerald-\d{2,3}\b/,
        /\bteal-\d{2,3}\b/,
        /\bnavy\b/i,
        /#0f172a/i,
        /#137a8c/i,
        /\bbg-neutral-900\b/,
      ];

      for (const relPath of doctorSurfaceFiles) {
        const content = readFileSync(path.join(WEB_SRC, relPath), 'utf8');
        for (const pattern of forbiddenPatterns) {
          expect(
            content,
            `${relPath} must not contain forbidden visual token ${pattern.source}`,
          ).not.toMatch(pattern);
        }
      }
    });

    it('removes the redundant 30-day waffle calendar from dashboard and unlinked community-pulse radar from patients panel', () => {
      const dashboardSource = readFileSync(
        path.join(WEB_SRC, 'components/doctors/DoctorsDashboardPage.tsx'),
        'utf8',
      );
      expect(dashboardSource).not.toContain('ThirtyDayWaffleCalendar');

      const patientsPanelSource = readFileSync(
        path.join(WEB_SRC, 'components/doctors/patients/PatientsPanel.tsx'),
        'utf8',
      );
      expect(patientsPanelSource).not.toContain('community-pulse');
      expect(patientsPanelSource).not.toContain('Pulso de la Comunidad');
    });
  });
});
