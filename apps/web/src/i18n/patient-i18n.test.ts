import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { es, getI18n, pt } from './index';
import {
  PATIENT_CANONICAL_INTENTS,
  PATIENT_CANONICAL_ROUTES,
  getPatientIntent,
} from '../lib/patients/navigation';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_SRC_DIR = resolve(TEST_DIR, '..');

function collectLeafPaths(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      collectLeafPaths(item, `${prefix}[${index}]`),
    );
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value as Record<string, unknown>).flatMap(
      ([key, nested]) =>
        collectLeafPaths(nested, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [];
}

function getValueAtPath(root: unknown, path: string): unknown {
  const tokens = path.replace(/\[(\d+)\]/g, '.$1').split('.');
  let current: unknown = root;
  for (const token of tokens) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[token];
  }
  return current;
}

describe('Patient portal i18n PT/ES parity (Ref #1059)', () => {
  it('maintains 100% key parity between es.patientPortal and pt.patientPortal with non-empty strings', () => {
    const esPaths = collectLeafPaths(es.patientPortal).sort();
    const ptPaths = collectLeafPaths(pt.patientPortal).sort();

    expect(esPaths.length).toBeGreaterThan(350);
    const missingInPt = esPaths.filter((path) => !ptPaths.includes(path));
    const extraInPt = ptPaths.filter((path) => !esPaths.includes(path));

    expect(missingInPt).toEqual([]);
    expect(extraInPt).toEqual([]);

    for (const keyPath of esPaths) {
      const esVal = getValueAtPath(es.patientPortal, keyPath);
      const ptVal = getValueAtPath(pt.patientPortal, keyPath);
      expect(typeof esVal).toBe('string');
      expect(typeof ptVal).toBe('string');
      expect((esVal as string).trim().length).toBeGreaterThan(0);
      expect((ptVal as string).trim().length).toBeGreaterThan(0);
    }
  });

  it('localizes core logged-in patient modules cleanly in PT and ES', () => {
    const esDict = getI18n('es').dict.patientPortal;
    const ptDict = getI18n('pt').dict.patientPortal;

    expect(ptDict.immediateCare.cta).toContain('atendimento');
    expect(esDict.immediateCare.cta).toContain('atención');
    expect(ptDict.services.pharmacy).toContain('farmácia');
    expect(esDict.services.pharmacy).toContain('farmacia');
    expect(ptDict.preventive.title).not.toBe(esDict.preventive.title);
    expect(ptDict.reproductive.br.title).toContain('Brasil');
    expect(ptDict.reproductive.ar.title).toContain('Argentina');
    expect(ptDict.psychiatry.evaluationTitle).not.toBe(esDict.psychiatry.evaluationTitle);
    expect(ptDict.prescriptionModal.title).not.toBe(esDict.prescriptionModal.title);
    expect(ptDict.reservaSaude.title).not.toBe(esDict.reservaSaude.title);
    expect(ptDict.pixCheckout.title).not.toBe(esDict.pixCheckout.title);
    expect(ptDict.call.preparingTitle).not.toBe(esDict.call.preparingTitle);
  });
});

describe('Patient canonical destinations for solicitar & farmacia (Ref #1059)', () => {
  it('assigns unique, unambiguous canonical routes to requestCare and pharmacyCare', () => {
    expect(PATIENT_CANONICAL_ROUTES.requestCare).toBe('/patients/appointments?type=telemedicine');
    expect(PATIENT_CANONICAL_ROUTES.pharmacyCare).toBe('/farmacia/solicitar');
    expect(PATIENT_CANONICAL_ROUTES.requestCare).not.toBe(PATIENT_CANONICAL_ROUTES.pharmacyCare);

    const intents = PATIENT_CANONICAL_INTENTS.map((item) => item.intent);
    const hrefs = PATIENT_CANONICAL_INTENTS.map((item) => item.href);

    expect(new Set(intents).size).toBe(intents.length);
    expect(new Set(hrefs).size).toBe(hrefs.length);

    for (const descriptor of PATIENT_CANONICAL_INTENTS) {
      expect(descriptor.label.es.trim().length).toBeGreaterThan(0);
      expect(descriptor.label.pt.trim().length).toBeGreaterThan(0);
      expect(descriptor.description.es.trim().length).toBeGreaterThan(0);
      expect(descriptor.description.pt.trim().length).toBeGreaterThan(0);
    }

    expect(getPatientIntent('requestCare').href).toBe(PATIENT_CANONICAL_ROUTES.requestCare);
    expect(getPatientIntent('pharmacyCare').href).toBe(PATIENT_CANONICAL_ROUTES.pharmacyCare);
  });

  it('wires canonical navigation constants into patient home, sidebar, and bottom nav', () => {
    for (const relPath of [
      'components/patients/PatientsHomePage.tsx',
      'components/patients/layout/CollapsibleSidebar.tsx',
      'components/patients/layout/BottomNav.astro',
      'components/patients/layout/BottomNav.tsx',
    ]) {
      const source = readFileSync(resolve(WEB_SRC_DIR, relPath), 'utf8');
      expect(source).toContain('PATIENT_CANONICAL_ROUTES');
    }

    const homeSource = readFileSync(
      resolve(WEB_SRC_DIR, 'components/patients/PatientsHomePage.tsx'),
      'utf8',
    );
    expect(homeSource).toContain('PATIENT_CANONICAL_ROUTES.requestCare');
    expect(homeSource).toContain('PATIENT_CANONICAL_ROUTES.pharmacyCare');
  });
});

describe('Patient Astro routes and client modules locale wiring (Ref #1059)', () => {
  const islandRoutes = [
    'pages/patients/dashboard.astro',
    'pages/patients/appointments.astro',
    'pages/patients/anamnesis.astro',
    'pages/patients/medical-history.astro',
    'pages/patients/preventive-health.astro',
    'pages/patients/reproductive-health.astro',
    'pages/patients/psychiatry.astro',
    'pages/patients/psychiatry/continuity.astro',
    'pages/patients/continuity/status.astro',
    'pages/patients/community.astro',
    'pages/patients/reserva-saude.astro',
    'pages/patients/reports.astro',
    'pages/patients/profile.astro',
    'pages/patients/settings.astro',
    'pages/patients/test-camera.astro',
    'pages/patients/call/[roomId].astro',
  ];

  const htmlRoutes = [
    'pages/patients/consent/psychiatry-controlled.astro',
    'pages/patients/adverse-events/report.astro',
    'pages/farmacia/solicitar.astro',
    'pages/farmacia/on-demand/index.astro',
    'pages/farmacia/on-demand/entry.astro',
  ];

  it('passes server-resolved Astro.locals.locale into every patient island route', () => {
    for (const relPath of islandRoutes) {
      const source = readFileSync(resolve(WEB_SRC_DIR, relPath), 'utf8');
      expect(source).toContain('Astro.locals.locale');
      expect(source).toContain('locale={locale}');
    }
  });

  it('localizes server-rendered patient consent, adverse events, and pharmacy routes from Astro.locals.locale', () => {
    for (const relPath of htmlRoutes) {
      const source = readFileSync(resolve(WEB_SRC_DIR, relPath), 'utf8');
      expect(source).toContain('Astro.locals.locale');
    }
  });

  it('resolves client locale in all previously hardcoded patient modules', () => {
    for (const relPath of [
      'components/patients/preventive/PreventiveHealthPage.tsx',
      'components/patients/preventive/PreventiveScreenings.tsx',
      'components/patients/medical/ReproductiveHealthHub.tsx',
      'components/patients/PsychiatryIntakePage.tsx',
      'components/patients/medical/PrescriptionModal.tsx',
      'components/patients/reserva/ReservaSaudePage.tsx',
      'components/payments/PixCheckoutModal.tsx',
      'components/patients/calls/PatientCallPage.tsx',
      'components/patients/anamnesis/ConversationalAnamnesis.tsx',
      'components/patients/anamnesis/VoiceAnamnesis.tsx',
    ]) {
      const source = readFileSync(resolve(WEB_SRC_DIR, relPath), 'utf8');
      expect(source).toContain('resolveClientLocale');
    }
  });
});
