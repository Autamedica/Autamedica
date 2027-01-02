import type { Locale } from '@/i18n/index';
import { normalizeCareCountry, normalizePatientLocale } from '@/i18n/patient-localization';
import { parsePharmacyQrAttribution } from '@/lib/pharmacy/qr-attribution';

/**
 * Canonical routes for the logged-in patient portal (Issue #1059).
 *
 * Every primary patient intention maps to exactly ONE destination so
 * secondary shortcuts, cards, sidebars, and bottom tabs never compete
 * or send patients to conflicting flows.
 */
export const PATIENT_CANONICAL_ROUTES = {
  home: '/patients/dashboard',
  /** Solicitar atendimento médico / Solicitar atención médica (teleconsulta programada) */
  requestCare: '/patients/appointments?type=telemedicine',
  /** Guardia online inmediata: sin elegir médico ni horario (Ref #1571) */
  immediateCare: '/patients/guardia',
  /** Atendimento em farmácia / Consulta expressa no balcão (plantão on-demand) */
  pharmacyCare: '/farmacia/solicitar',
  /** Minha agenda / Mi agenda (consultas agendadas, reagendar, cancelar) */
  appointments: '/patients/appointments',
  /** Minhas receitas e medicamentos / Mis medicamentos y recetas */
  prescriptions: '/patients/medical-history',
  /** Meu histórico de saúde / Anamnesis */
  anamnesis: '/patients/anamnesis',
  /** Saúde mental / Psiquiatria */
  psychiatry: '/patients/psychiatry',
  /** Prevenção e exames / Salud preventiva */
  preventiveHealth: '/patients/preventive-health',
  /** Saúde reprodutiva / Salud reproductiva */
  reproductiveHealth: '/patients/reproductive-health',
  /** Comunidade de pacientes / Foro de pacientes */
  community: '/patients/community',
  /** Reserva de Saúde / Assinatura AutaMedica */
  reservaSaude: '/patients/reserva-saude',
  /** Relatórios e documentos médicos / Mis informes */
  reports: '/patients/reports',
  /** Perfil */
  profile: '/patients/profile',
  /** Configurações / Configuración */
  settings: '/patients/settings',
} as const;

/** Shortcuts open the same telemedicine view, optionally focused on a
 * professional or a pre-existing appointment. Navigation never creates one. */
export function patientCareHref(options: {
  doctor?: string;
  appointmentId?: string;
  urgentTriage?: boolean;
} = {}): string {
  const params = new URLSearchParams();
  if (options.appointmentId) params.set('appointmentId', options.appointmentId);
  if (options.doctor || options.urgentTriage) params.set('openModal', 'true');
  if (options.doctor) params.set('doctor', options.doctor);
  if (options.urgentTriage) {
    params.set('action', 'new');
    params.set('priority', 'urgent');
    params.set('source', 'psychiatry-triage');
  }
  return PATIENT_CANONICAL_ROUTES.requestCare + (params.size ? '&' + params.toString() : '');
}

function copyRegionalParams(from: URLSearchParams, to: URLSearchParams): void {
  const country = normalizeCareCountry(from.get('careCountry'));
  if (country) to.set('careCountry', country);
  for (const key of ['lang', 'locale']) {
    const locale = normalizePatientLocale(from.get(key));
    if (locale) to.set(key, locale);
  }
}

/** Preserves safe language and care-country query parameters across canonical redirects. */
export function withRegionalParams(target: string, params: URLSearchParams): string {
  const next = new URLSearchParams();
  copyRegionalParams(params, next);
  if (!next.size) return target;
  const separator = target.includes('?') ? '&' : '?';
  return `${target}${separator}${next.toString()}`;
}

const SAFE_ID = /^[\w-]{1,128}$/;

/** Preserve only the intake's public QR attribution and regional parameters.
 * A session token, personal data or arbitrary return URL must not travel here. */
export function legacyPharmacyHref(params: URLSearchParams, pharmacyId?: string): string {
  const next = new URLSearchParams();
  const id = pharmacyId ?? params.get('pharmacyId');
  if (id && SAFE_ID.test(id)) next.set('pharmacyId', id);
  copyRegionalParams(params, next);
  if (params.get('recover') === '1') next.set('recover', '1');
  const { referralCode, qrToken } = parsePharmacyQrAttribution(params);
  if (referralCode) next.set('ref', referralCode);
  // Keep malformed QR credentials invalid instead of downgrading to direct access.
  if (qrToken) next.set('qr', /^[0-9a-f]{64}$/.test(qrToken) ? qrToken : 'invalid');
  return PATIENT_CANONICAL_ROUTES.pharmacyCare + (next.size ? '?' + next.toString() : '');
}

/** Old notification links and saved booking shortcuts. Leave the general
 * agenda, payment returns and native on-demand app launchers untouched. */
export function patientLegacyDestination(url: URL): string | null {
  const path = url.pathname.replace(/\/$/, '');
  const params = url.searchParams;
  if (path === '/patients/farmacia') return legacyPharmacyHref(params);
  const booking = path === PATIENT_CANONICAL_ROUTES.appointments &&
    !params.has('type') && !params.has('payment') &&
    (params.get('action') === 'new' || params.get('openModal') === 'true');
  if (!booking && !['/patients/videoconsulta', '/patients/telemedicine', '/patients/solicitar'].includes(path)) {
    return null;
  }
  const next = new URL(PATIENT_CANONICAL_ROUTES.requestCare, url);
  copyRegionalParams(params, next.searchParams);
  for (const key of ['doctor', 'appointmentId', 'priority', 'source']) {
    const value = params.get(key);
    if (value && SAFE_ID.test(value)) next.searchParams.set(key, value);
  }
  if (params.get('action') === 'new') next.searchParams.set('action', 'new');
  if (params.get('openModal') === 'true' || params.get('action') === 'new') {
    next.searchParams.set('openModal', 'true');
  }
  return next.pathname + next.search;
}

export type PatientCanonicalIntent =
  | 'requestCare'
  | 'immediateCare'
  | 'pharmacyCare'
  | 'appointments'
  | 'prescriptions';

export interface PatientIntentDescriptor {
  intent: PatientCanonicalIntent;
  href: string;
  label: Record<Locale, string>;
  description: Record<Locale, string>;
}

/**
 * Canonical intent map differentiating medical consultation requests,
 * pharmacy counter consultations, appointment scheduling, and prescriptions.
 */
export const PATIENT_CANONICAL_INTENTS: readonly PatientIntentDescriptor[] = [
  {
    intent: 'requestCare',
    href: PATIENT_CANONICAL_ROUTES.requestCare,
    label: {
      es: 'Solicitar atención médica',
      pt: 'Solicitar atendimento médico',
    },
    description: {
      es: 'Videoconsulta online con médicos matriculados desde tu cuenta',
      pt: 'Videoconsulta online com médicos verificados na sua conta',
    },
  },
  {
    intent: 'immediateCare',
    href: PATIENT_CANONICAL_ROUTES.immediateCare,
    label: {
      es: 'Solicitar atención ahora',
      pt: 'Solicitar atendimento agora',
    },
    description: {
      es: 'Guardia online inmediata, sin elegir médico ni horario',
      pt: 'Plantão online imediato, sem escolher médico nem horário',
    },
  },
  {
    intent: 'pharmacyCare',
    href: PATIENT_CANONICAL_ROUTES.pharmacyCare,
    label: {
      es: 'Atención en farmacia',
      pt: 'Atendimento na farmácia',
    },
    description: {
      es: 'Guardia por video directo desde el mostrador de la farmacia adherida',
      pt: 'Plantão por vídeo direto no balcão da farmácia parceira',
    },
  },
  {
    intent: 'appointments',
    href: PATIENT_CANONICAL_ROUTES.appointments,
    label: {
      es: 'Mi agenda',
      pt: 'Minha agenda',
    },
    description: {
      es: 'Turnos programados, reprogramación y seguimiento',
      pt: 'Consultas agendadas, reagendamento e acompanhamento',
    },
  },
  {
    intent: 'prescriptions',
    href: PATIENT_CANONICAL_ROUTES.prescriptions,
    label: {
      es: 'Mis medicamentos y recetas',
      pt: 'Meus medicamentos e receitas',
    },
    description: {
      es: 'Recetas digitales, certificados y órdenes de estudios',
      pt: 'Receitas digitais, atestados e pedidos de exames',
    },
  },
] as const;

export function getPatientIntent(intent: PatientCanonicalIntent): PatientIntentDescriptor {
  const found = PATIENT_CANONICAL_INTENTS.find((entry) => entry.intent === intent);
  if (!found) {
    return PATIENT_CANONICAL_INTENTS[0];
  }
  return found;
}
