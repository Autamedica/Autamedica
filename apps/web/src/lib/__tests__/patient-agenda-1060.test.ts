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

  it('forbids dark hero, navy, amber, emerald, and teal styling in patient agenda components', () => {
    const agendaFiles = [
      'components/patients/AppointmentsPage.tsx',
      'components/patients/appointments/AppointmentsTable.tsx',
      'components/patients/appointments/CreateAppointmentModal.tsx',
      'components/patients/appointments/ReviewModal.tsx',
      'components/patients/PreConsultationReminder.tsx',
      'components/patients/anamnesis/SmartBookingSuggestion.tsx',
    ];

    const forbiddenPatterns = [
      /\bbg-neutral-900\b/,
      /\bbg-stone-900\b/,
      /\bbg-stone-950\b/,
      /\bbg-slate-900\b/,
      /\bamber-\d{2,3}\b/,
      /\bemerald-\d{2,3}\b/,
      /\bteal-\d{2,3}\b/,
      /\bnavy\b/i,
    ];

    for (const relPath of agendaFiles) {
      const content = readFileSync(path.join(WEB_SRC, relPath), 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(
          content,
          `${relPath} must not contain forbidden visual token ${pattern.source}`,
        ).not.toMatch(pattern);
      }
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
  });

  it('meets WCAG 2.1 AA contrast ratios (>= 4.5:1) for all agenda text, badge, calendar, and button token pairs', () => {
    const textPairs: Array<{ label: string; fg: string; bg: string; min: number }> = [
      { label: 'Primary CTA text (white on #0369A1)', fg: '#FFFFFF', bg: '#0369A1', min: 4.5 },
      { label: 'Primary CTA hover (white on #075985)', fg: '#FFFFFF', bg: '#075985', min: 4.5 },
      { label: 'Secondary CTA / link (#0369A1 on white)', fg: '#0369A1', bg: '#FFFFFF', min: 4.5 },
      { label: 'Selected day today/count sublabel (sky-100 #E0F2FE on #0369A1)', fg: '#E0F2FE', bg: '#0369A1', min: 4.5 },
      { label: 'Today pill / scheduled badge (#0369A1 on sky-50 #F0F9FF)', fg: '#0369A1', bg: '#F0F9FF', min: 4.5 },
      { label: 'Selected / timezone pill (#075985 on sky-50 #F0F9FF)', fg: '#075985', bg: '#F0F9FF', min: 4.5 },
      { label: 'Available time slot (#075985 on sky-100 #E0F2FE)', fg: '#075985', bg: '#E0F2FE', min: 4.5 },
      { label: 'Payment pending badge (sky-900 #0C4A6E on sky-50 #F0F9FF)', fg: '#0C4A6E', bg: '#F0F9FF', min: 4.5 },
      { label: 'Confirmed badge (sky-900 #0C4A6E on sky-100 #E0F2FE)', fg: '#0C4A6E', bg: '#E0F2FE', min: 4.5 },
      { label: 'Completed badge (slate-800 #1E293B on slate-100 #F1F5F9)', fg: '#1E293B', bg: '#F1F5F9', min: 4.5 },
      { label: 'No-show / expired badge (slate-700 #334155 on slate-100 #F1F5F9)', fg: '#334155', bg: '#F1F5F9', min: 4.5 },
      { label: 'Cancelled badge (red-700 #B91C1C on red-50 #FEF2F2)', fg: '#B91C1C', bg: '#FEF2F2', min: 4.5 },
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
