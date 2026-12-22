import type { Locale } from '@/i18n/index';

/**
 * Canonical routes for the logged-in patient portal (Issue #1059).
 *
 * Every primary patient intention maps to exactly ONE destination so
 * secondary shortcuts, cards, sidebars, and bottom tabs never compete
 * or send patients to conflicting flows.
 */
export const PATIENT_CANONICAL_ROUTES = {
  home: '/patients/dashboard',
  /** Solicitar atendimento médico / Solicitar atención médica (teleconsulta online) */
  requestCare: '/patients/appointments?type=telemedicine',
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

export type PatientCanonicalIntent =
  | 'requestCare'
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
