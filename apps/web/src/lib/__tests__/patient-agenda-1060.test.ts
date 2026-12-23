import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const WEB_SRC = path.resolve(__dirname, '../..');

describe('Patient Agenda visual identity & WCAG AA contract (Issue #1060)', () => {
  it('mounts patient agenda inside shared PatientAppLayout shell', () => {
    const astroPage = readFileSync(path.join(WEB_SRC, 'pages/patients/appointments.astro'), 'utf8');
    expect(astroPage).toContain('PatientAppLayout');
    expect(astroPage).toContain("activeTab={isTelemedicineView ? 'consultar' : 'agenda'}");
  });

  it('forbids legacy cyan/sky-700/sky-800/navy/amber/emerald/teal tokens and low-contrast CTAs across all PR patient screens', () => {
    const patientSurfaceFiles = [
      'components/patients/AppointmentsPage.tsx',
      'components/patients/appointments/AppointmentsTable.tsx',
      'components/patients/appointments/CreateAppointmentModal.tsx',
      'components/patients/appointments/ReviewModal.tsx',
      'components/patients/PreConsultationReminder.tsx',
      'components/patients/anamnesis/SmartBookingSuggestion.tsx',
      'components/patients/PatientsHomePage.tsx',
      'components/patients/NextStepCard.tsx',
      'components/ui/available-doctors-carousel/DoctorCard.tsx',
      'components/patients/PatientNotificationsBell.tsx',
      'components/patients/MedicalHistoryPage.tsx',
      'components/patients/MedicalReportsPage.tsx',
      'components/patients/medical/PrescriptionModal.tsx',
      'components/patients/PatientProfilePage.tsx',
      'components/patients/PatientSettingsPage.tsx',
      'components/patients/reserva/ReservaSaudePage.tsx',
      'components/patients/profile-constants.ts',
      'components/patients/chat/PatientDoctorChat.tsx',
      'components/patients/OnboardingChecklist.tsx',
      'components/patients/layout/BottomNav.astro',
      'components/patients/layout/BottomNav.tsx',
      'components/ui/available-doctors-carousel/AvailableDoctorsCarousel.tsx',
      'components/payments/PixCheckoutModal.tsx',
      'components/payments/PixPaymentModal.tsx',
      'components/pharmacy/JordanPaymentWidget.tsx',
      'components/ui/StateFeedback.tsx',
      'components/shared/CrossModuleCard.tsx',
      'components/ui/BadgeAM.tsx',
      'i18n/patient-localization.ts',
    ];

    const forbiddenPatterns = [
      /#0369a1/i,
      /#075985/i,
      /\bsky-700\b/,
      /\bsky-800\b/,
      /\bsky-9(?:00|50)\b/,
      /\bbg-neutral-(?:800|900|950)\b/,
      /\bbg-stone-(?:900|950)\b/,
      /\bbg-slate-(?:800|900|950)\b/,
      /#0f172a/i,
      /\bamber-\d{2,3}\b/,
      /\bemerald-\d{2,3}\b/,
      /\bteal-\d{2,3}\b/,
      /\bcyan-\d{2,3}\b/,
      /\bnavy\b/i,
      /bg-\[#0284c7\]/i,
      /(?:bg-sky-500|bg-\[#0ea5e9\])[^\n"']*text-white/i,
    ];

    for (const relPath of patientSurfaceFiles) {
      const content = readFileSync(path.join(WEB_SRC, relPath), 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(
          content,
          `${relPath} must not contain forbidden visual token ${pattern.source}`,
        ).not.toMatch(pattern);
      }
    }
  });

  it('applies Figma Design System tokens (6DprZ1ick6ODeG9iwEVFxp) and reuses shared @/components/ui primitives across patient screens', () => {
    const globalsCss = readFileSync(path.join(WEB_SRC, 'styles/globals.css'), 'utf8');
    expect(globalsCss).toContain('--au-brand-primary: #0ea5e9;');
    expect(globalsCss).toContain('--au-brand-primary-pressed: #0284c7;');
    expect(globalsCss).toContain('--au-brand-on-primary: #050505;');
    expect(globalsCss).toContain('--au-sky-subtle: #f0f9ff;');
    expect(globalsCss).toContain('--au-sky-border: #bae6fd;');
    expect(globalsCss).toContain('--au-icon-rx: #0ea5e9;');
    expect(globalsCss).toContain('--au-icon-success: #00a846;');
    expect(globalsCss).toContain('--au-icon-orders: #6d28d9;');
    expect(globalsCss).toContain('--au-icon-cardio: #e60039;');
    expect(globalsCss).toContain('--au-icon-danger: #e5002b;');

    const screensUsingSharedDs = [
      'components/patients/AppointmentsPage.tsx',
      'components/patients/appointments/AppointmentsTable.tsx',
      'components/patients/appointments/CreateAppointmentModal.tsx',
      'components/patients/appointments/ReviewModal.tsx',
      'components/patients/PreConsultationReminder.tsx',
      'components/patients/anamnesis/SmartBookingSuggestion.tsx',
      'components/patients/PatientsHomePage.tsx',
      'components/patients/NextStepCard.tsx',
      'components/ui/available-doctors-carousel/DoctorCard.tsx',
      'components/patients/PatientNotificationsBell.tsx',
      'components/patients/MedicalHistoryPage.tsx',
      'components/patients/MedicalReportsPage.tsx',
      'components/patients/medical/PrescriptionModal.tsx',
      'components/patients/PatientProfilePage.tsx',
      'components/patients/PatientSettingsPage.tsx',
      'components/patients/reserva/ReservaSaudePage.tsx',
    ];

    for (const relPath of screensUsingSharedDs) {
      const content = readFileSync(path.join(WEB_SRC, relPath), 'utf8');
      expect(
        content,
        `${relPath} must reuse shared design system primitives from @/components/ui`,
      ).toContain("from '@/components/ui'");
    }
  });

  it('forbids hardcoded formatArsFromCents across patient agenda and doctor cards', () => {
    const files = [
      'components/patients/AppointmentsPage.tsx',
      'components/patients/appointments/AppointmentsTable.tsx',
      'components/patients/appointments/CreateAppointmentModal.tsx',
      'components/ui/available-doctors-carousel/DoctorCard.tsx',
    ];

    for (const relPath of files) {
      const content = readFileSync(path.join(WEB_SRC, relPath), 'utf8');
      expect(content, `${relPath} must not hardcode formatArsFromCents`).not.toContain(
        'formatArsFromCents',
      );
    }
  });

  it('enforces keyboard navigation, zoom-safe calendar scroll, and icon+text status rendering', () => {
    const modalSource = readFileSync(
      path.join(WEB_SRC, 'components/patients/appointments/CreateAppointmentModal.tsx'),
      'utf8',
    );
    expect(modalSource).toContain("event.key === 'ArrowRight'");
    expect(modalSource).toContain("event.key === 'ArrowLeft'");
    expect(modalSource).toContain("event.key === 'Home'");
    expect(modalSource).toContain("event.key === 'End'");
    expect(modalSource).toContain('aria-current={today ? \'date\' : undefined}');
    expect(modalSource).toContain('overflow-x-auto');
    expect(modalSource).toContain('line-through');

    const tableSource = readFileSync(
      path.join(WEB_SRC, 'components/patients/appointments/AppointmentsTable.tsx'),
      'utf8',
    );
    expect(tableSource).toContain('renderStatusIcon(statusMeta.iconName)');
    expect(tableSource).toContain('statusMeta.label');
    expect(tableSource).toContain('refundedRecord');
    expect(tableSource).toContain('!isPastDue');
    expect(modalSource).toContain('unavailableDaySlots');
    expect(modalSource).toContain('sem conversão automática');
  });

  it('enforces topup currency forwarding and fail-closed Pix pricing without hardcoded 15000 fallback', () => {
    const appointmentsPage = readFileSync(
      path.join(WEB_SRC, 'components/patients/AppointmentsPage.tsx'),
      'utf8',
    );
    expect(appointmentsPage).toContain('body: { amount, currency }');

    const homePage = readFileSync(
      path.join(WEB_SRC, 'components/patients/PatientsHomePage.tsx'),
      'utf8',
    );
    expect(homePage).toContain('body: { amount: parsed, currency: topupCurrency }');

    const pixCreateApi = readFileSync(
      path.join(WEB_SRC, 'pages/api/payments/pix/create.ts'),
      'utf8',
    );
    expect(pixCreateApi).not.toContain('?? 15000');
    expect(pixCreateApi).toContain('doctor_consultation_fee_missing');
    expect(pixCreateApi).toContain('care_country_mismatch_or_unset');
  });

  it('meets WCAG 2.1 AA contrast ratios (>= 4.5:1) for all agenda text, badge, calendar, and button token pairs', () => {
    const textPairs: Array<{ label: string; fg: string; bg: string; min: number }> = [
      { label: 'Figma Primary CTA (#050505 on brand/primary #0EA5E9)', fg: '#050505', bg: '#0EA5E9', min: 4.5 },
      { label: 'Figma Primary CTA pressed (#050505 on brand/primary-pressed #0284C7)', fg: '#050505', bg: '#0284C7', min: 4.5 },
      { label: 'Primary CTA text (slate-950 #020617 on sky-500 #0EA5E9)', fg: '#020617', bg: '#0EA5E9', min: 4.5 },
      { label: 'Primary CTA hover (slate-950 #020617 on sky-400 #38BDF8)', fg: '#020617', bg: '#38BDF8', min: 4.5 },
      { label: 'Secondary CTA / link (#050505 on white #FFFFFF)', fg: '#050505', bg: '#FFFFFF', min: 4.5 },
      { label: 'Selected day today/count sublabel (#050505 on #0EA5E9)', fg: '#050505', bg: '#0EA5E9', min: 4.5 },
      { label: 'Figma Sky subtle badge (#050505 on bg/sky-subtle #F0F9FF)', fg: '#050505', bg: '#F0F9FF', min: 4.5 },
      { label: 'Available time slot (#050505 on sky-tint #E0F2FE)', fg: '#050505', bg: '#E0F2FE', min: 4.5 },
      { label: 'Figma Semantic Success badge (#15803D on #F0FDF4)', fg: '#15803D', bg: '#F0FDF4', min: 4.5 },
      { label: 'Figma Vivid Orders/Exam badge (#6D28D9 on #F5F3FF)', fg: '#6D28D9', bg: '#F5F3FF', min: 4.5 },
      { label: 'Figma Danger solid button (#FFFFFF on #E5002B)', fg: '#FFFFFF', bg: '#E5002B', min: 4.5 },
      { label: 'Cancelled / Danger surface badge (#B91C1C on #FEF2F2)', fg: '#B91C1C', bg: '#FEF2F2', min: 4.5 },
      { label: 'Completed badge (slate-800 #1E293B on slate-100 #F1F5F9)', fg: '#1E293B', bg: '#F1F5F9', min: 4.5 },
      { label: 'No-show / expired badge (slate-700 #334155 on slate-100 #F1F5F9)', fg: '#334155', bg: '#F1F5F9', min: 4.5 },
      { label: 'Disabled / unavailable day (slate-600 #475569 on slate-100 #F1F5F9)', fg: '#475569', bg: '#F1F5F9', min: 4.5 },
      { label: 'Disabled primary button (slate-600 #475569 on slate-200 #E2E8F0)', fg: '#475569', bg: '#E2E8F0', min: 4.5 },
      { label: 'Cancel action button (rose-700 #BE123C on white)', fg: '#BE123C', bg: '#FFFFFF', min: 4.5 },
      { label: 'Cancel confirm banner (rose-800 #9F1239 on rose-50 #FFF1F2)', fg: '#9F1239', bg: '#FFF1F2', min: 4.5 },
      { label: 'Heading / counter / price text (#050505 on #F8FBFF)', fg: '#050505', bg: '#F8FBFF', min: 4.5 },
      { label: 'Body muted text (slate-600 #475569 on white)', fg: '#475569', bg: '#FFFFFF', min: 4.5 },
      { label: 'Checked reminder text (slate-600 #475569 on sky-100 #E0F2FE)', fg: '#475569', bg: '#E0F2FE', min: 4.5 },
    ];

    for (const pair of textPairs) {
      const ratio = contrastRatio(pair.fg, pair.bg);
      expect(ratio, `${pair.label} contrast ratio was ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(
        pair.min,
      );
    }
  });
});
