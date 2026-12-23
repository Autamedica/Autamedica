import { describe, expect, it } from 'vitest';
import {
  getEmailTemplateCatalogPreviews,
  renderEmailTemplateByType,
} from './email-templates-catalog';

describe('Email templates catalog PT / ES (Ref #1071)', () => {
  it('renders every catalog template in both ES (AR) and PT (BR) with no raw placeholders', () => {
    const catalog = getEmailTemplateCatalogPreviews();
    expect(catalog.length).toBeGreaterThanOrEqual(10);

    for (const entry of catalog) {
      for (const locale of ['es', 'pt'] as const) {
        const preview = entry.previews[locale];
        expect(preview.subject.trim().length).toBeGreaterThan(5);
        expect(preview.preheader.trim().length).toBeGreaterThan(5);
        expect(preview.html).toContain(locale === 'pt' ? 'lang="pt-BR"' : 'lang="es-AR"');

        // Zero raw placeholders or undefined leaks
        expect(preview.html).not.toMatch(/\{\{[^}]+\}\}/);
        expect(preview.text).not.toMatch(/\{\{[^}]+\}\}/);
        expect(preview.html).not.toContain('undefined');
        expect(preview.html).not.toContain('NaN');

        // Essential transactional templates must NEVER include marketing unsubscribe links
        if (entry.category === 'transactional_essential') {
          expect(preview.html).not.toContain('/unsubscribe');
          expect(preview.text).not.toContain('/unsubscribe');
        } else {
          expect(preview.html).toContain('/unsubscribe');
        }
      }
    }
  });

  it('formats appointment timezone and currency per country (AR -> ARS/ART, BR -> BRL/BRT)', () => {
    const ar = renderEmailTemplateByType({
      jobType: 'appointment_reminder',
      locale: 'es',
      country: 'AR',
      recipientName: 'Camila (Ficticio)',
      templateData: {
        doctor_name: 'Dra. Sofía Méndez',
        appointment_time: '2026-12-28T17:30:00Z',
        amount: 28000,
        currency: 'ARS',
      },
    });
    expect(ar.html).toContain('Hora de Argentina (ART)');
    expect(ar.html).toMatch(/28\.000|28,000/);

    const br = renderEmailTemplateByType({
      jobType: 'appointment_reminder',
      locale: 'pt',
      country: 'BR',
      recipientName: 'Camila (Fictício)',
      templateData: {
        doctor_name: 'Dra. Helena Duarte',
        appointment_time: '2026-12-28T17:30:00Z',
        amount: 140,
        currency: 'BRL',
      },
    });
    expect(br.html).toContain('Horário de Brasília (BRT)');
    expect(br.html).toContain('R$');
  });

  it('enforces clinical discretion on prescription, medical order, and certificate emails', () => {
    const rx = renderEmailTemplateByType({
      jobType: 'patient_prescription_ready',
      locale: 'pt',
      country: 'BR',
      recipientName: 'Paciente Fictício',
      templateData: {
        doctor_name: 'Dra. Helena Duarte',
        medication_name: 'Medicamento Sensível Confidencial 50mg',
        cuir: 'MEMED-DEMO-BR-999',
        portal_url: 'https://www.autamedica.com/patients/prescriptions',
      },
    });

    // Sensitive medication name must NOT leak into email subject, preheader, or body
    expect(rx.subject).not.toContain('Sensível');
    expect(rx.preheader).not.toContain('Sensível');
    expect(rx.html).not.toContain('Medicamento Sensível Confidencial');
    expect(rx.html).toContain('MEMED-DEMO-BR-999');
    expect(rx.html).toContain('https://www.autamedica.com/patients/prescriptions');

    const order = renderEmailTemplateByType({
      jobType: 'patient_medical_order_ready',
      locale: 'es',
      country: 'AR',
      recipientName: 'Paciente Ficticio',
      templateData: {
        doctor_name: 'Dr. Demo',
        practices_name: 'Serología Confidencial HIV',
        cuir: 'ORD-DEMO-AR-888',
      },
    });
    expect(order.html).not.toContain('Serología Confidencial HIV');
    expect(order.html).toContain('ORD-DEMO-AR-888');
  });
});
