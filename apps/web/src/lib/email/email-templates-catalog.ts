import type { Locale } from '@/i18n/index';
import {
  buildNurturingEmail,
  renderAutamedicaEmail,
  type RenderedEmail,
} from './autamedica-template';
import {
  CURRENT_EMAIL_TEMPLATE_VERSION,
  getEmailPolicyForType,
  type EmailCategory,
  type EmailCountry,
  type EmailProviderId,
} from './email-observability';

export interface EmailTemplateRenderInput {
  jobType: string;
  locale: Locale;
  country: EmailCountry;
  recipientName?: string | null;
  templateData?: Record<string, unknown> | null;
}

export interface EmailTemplateCatalogEntry {
  jobType: string;
  version: string;
  category: EmailCategory;
  primaryProvider: EmailProviderId;
  fallbackProvider: EmailProviderId;
  includesUnsubscribe: boolean;
  discreetClinical: boolean;
  variables: string[];
  previews: Record<
    Locale,
    {
      country: 'AR' | 'BR';
      timezone: string;
      currency: 'ARS' | 'BRL';
      subject: string;
      preheader: string;
      html: string;
      text: string;
    }
  >;
}

export interface BrevoTemplateParams {
  subject: string;
  title: string;
  subtitle: string;
  body_html: string;
  cta_url: string;
  cta_label: string;
  secondary_url: string;
  secondary_label: string;
  signature_name: string;
}

function readStr(data: Record<string, unknown> | null | undefined, key: string): string {
  const val = data?.[key];
  return typeof val === 'string' ? val.trim() : '';
}

function readNum(data: Record<string, unknown> | null | undefined, key: string): number | null {
  const val = data?.[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function resolveCountryDefaults(locale: Locale, country: EmailCountry): {
  resolvedCountry: 'AR' | 'BR';
  timezone: string;
  timezoneLabel: string;
  currency: 'ARS' | 'BRL';
  intlLocale: string;
} {
  if (country === 'BR' || (country === 'UNKNOWN' && locale === 'pt')) {
    return {
      resolvedCountry: 'BR',
      timezone: 'America/Sao_Paulo',
      timezoneLabel: 'Horário de Brasília (BRT)',
      currency: 'BRL',
      intlLocale: 'pt-BR',
    };
  }
  return {
    resolvedCountry: 'AR',
    timezone: 'America/Argentina/Buenos_Aires',
    timezoneLabel: 'Hora de Argentina (ART)',
    currency: 'ARS',
    intlLocale: 'es-AR',
  };
}

function isValidTimeZone(value: string | undefined): value is string {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: trimmed }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function formatLocalizedAppointmentTime(
  rawTime: string,
  locale: Locale,
  country: EmailCountry,
  explicitTimeZone?: string,
): string {
  const defaults = resolveCountryDefaults(locale, country);
  const resolvedTimeZone = isValidTimeZone(explicitTimeZone)
    ? explicitTimeZone.trim()
    : defaults.timezone;
  const usesCustomTimeZone = resolvedTimeZone !== defaults.timezone;

  if (!rawTime) return '';
  // If already human-formatted (e.g. "24/12/2026 14:30"), append timezone label when missing.
  if (!/^\d{4}-\d{2}-\d{2}T/.test(rawTime)) {
    const label = usesCustomTimeZone ? resolvedTimeZone : defaults.timezoneLabel;
    return rawTime.includes('(') ? rawTime : `${rawTime} (${label})`;
  }
  const parsed = new Date(rawTime);
  if (Number.isNaN(parsed.getTime())) return rawTime;

  if (usesCustomTimeZone) {
    const formatted = new Intl.DateTimeFormat(defaults.intlLocale, {
      timeZone: resolvedTimeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(parsed);
    return `${formatted} (${resolvedTimeZone})`;
  }

  const formatted = new Intl.DateTimeFormat(defaults.intlLocale, {
    timeZone: defaults.timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
  return `${formatted} (${defaults.timezoneLabel})`;
}

export function formatLocalizedCurrency(
  amount: number | null,
  locale: Locale,
  country: EmailCountry,
  explicitCurrency?: string,
): string {
  if (amount === null) return '';
  const defaults = resolveCountryDefaults(locale, country);
  const currency =
    explicitCurrency && /^[A-Z]{3}$/.test(explicitCurrency.toUpperCase())
      ? explicitCurrency.toUpperCase()
      : defaults.currency;
  return new Intl.NumberFormat(defaults.intlLocale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

function safeGreetingName(name: string | null | undefined, locale: Locale): string {
  const cleaned = (name ?? '').trim();
  if (cleaned) return cleaned;
  return locale === 'pt' ? 'tudo bem?' : '¿cómo estás?';
}

function escapeHtmlBasic(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Renders any AutaMedica email in ES (AR) or PT (BR) with:
 * - Country-aware timezone and currency formatting
 * - Clinical discretion by default (sensitive medications/conditions stay behind authenticated links)
 * - Marketing opt-out link ONLY on optional/marketing emails (never on essential transactional emails)
 */
export function renderEmailTemplateByType(input: EmailTemplateRenderInput): RenderedEmail & {
  preheader: string;
  brevoParams: BrevoTemplateParams;
  version: string;
} {
  const { jobType, locale, country, recipientName } = input;
  const data = input.templateData ?? {};
  const isPt = locale === 'pt';
  const { resolvedCountry } = resolveCountryDefaults(locale, country);
  const policy = getEmailPolicyForType(jobType);
  const greetingName = safeGreetingName(recipientName, locale);
  const unsubscribeUrl = policy.allowMarketingOptOut
    ? readStr(data, 'unsubscribe_url') || undefined
    : undefined;

  const actionUrl = readStr(data, 'action_url') || 'https://www.autamedica.com';
  const explicitTimeZone = readStr(data, 'doctor_timezone') || readStr(data, 'timezone') || undefined;
  const rawAppointmentTime = readStr(data, 'appointment_start_time') || readStr(data, 'appointment_time');
  const appointmentTime = formatLocalizedAppointmentTime(
    rawAppointmentTime,
    locale,
    resolvedCountry,
    explicitTimeZone,
  );
  const notificationEvent = readStr(data, 'notification_event').toLowerCase();
  const effectiveJobType =
    jobType === 'doctor_new_appointment' && notificationEvent === 't_pre_2h'
      ? 'doctor_appointment_reminder_2h'
      : jobType === 'doctor_new_appointment' && notificationEvent === 't_pre_15m'
        ? 'doctor_appointment_reminder_15m'
        : jobType === 'doctor_new_appointment' &&
            (notificationEvent === 't_room_patient_waiting' || notificationEvent === 't_plus_5_realert')
          ? 'doctor_patient_waiting_room'
          : jobType === 'doctor_new_appointment' && notificationEvent === 'agenda_reconfirm_day11'
            ? 'doctor_agenda_reconfirm_warning'
            : jobType;
  const feeAmount = readNum(data, 'amount');
  const formattedFee = formatLocalizedCurrency(
    feeAmount,
    locale,
    resolvedCountry,
    readStr(data, 'currency') || undefined,
  );
  const expiresMinutes = readNum(data, 'expires_minutes') ?? 30;

  let subject = 'AutaMedica';
  let title = isPt ? `Olá, ${greetingName}` : `Hola, ${greetingName}`;
  let preheader = '';
  let intro: string | undefined;
  let paragraphs: string[] = [];
  let note: string | undefined;
  let actionLabel = isPt ? 'Abrir AutaMedica' : 'Abrir AutaMedica';
  let finalActionUrl = actionUrl;
  let footerText: string | undefined;
  let showPersonalSignature = true;

  switch (effectiveJobType) {
    case 'account_verification': {
      const code = readStr(data, 'verification_code');
      subject = isPt
        ? 'AutaMedica · Confirme sua conta'
        : 'AutaMedica · Confirmá tu cuenta';
      title = isPt ? `Confirme seu acesso, ${greetingName}` : `Confirmá tu acceso, ${greetingName}`;
      preheader = isPt
        ? `Use o link autenticado para confirmar sua conta. Válido por ${expiresMinutes} minutos.`
        : `Usá el enlace autenticado para confirmar tu cuenta. Válido por ${expiresMinutes} minutos.`;
      paragraphs = isPt
        ? [
            'Recebemos uma solicitação para confirmar sua conta na AutaMedica.',
            code
              ? `Código de verificação de uso único: ${code}. Este código expira em ${expiresMinutes} minutos e deixa de valer assim que for utilizado.`
              : `Este link de confirmação expira em ${expiresMinutes} minutos e só pode ser usado uma vez.`,
            'Se você não solicitou este cadastro, pode ignorar este aviso com segurança.',
          ]
        : [
            'Recibimos una solicitud para confirmar tu cuenta en AutaMedica.',
            code
              ? `Código de verificación de un solo uso: ${code}. Vence en ${expiresMinutes} minutos y se invalida al utilizarse.`
              : `Este enlace de confirmación vence en ${expiresMinutes} minutos y es de un solo uso.`,
            'Si no solicitaste este registro, podés ignorar este mensaje con tranquilidad.',
          ];
      actionLabel = isPt ? 'Confirmar conta' : 'Confirmar cuenta';
      finalActionUrl = readStr(data, 'action_url') || 'https://www.autamedica.com/auth/verify';
      showPersonalSignature = false;
      break;
    }

    case 'password_recovery': {
      subject = isPt
        ? 'AutaMedica · Recuperação de senha'
        : 'AutaMedica · Recuperación de contraseña';
      title = isPt ? 'Redefinição de senha solicitada' : 'Restablecimiento de contraseña';
      preheader = isPt
        ? `Link temporário válido por ${expiresMinutes} minutos para criar uma nova senha.`
        : `Enlace temporal válido por ${expiresMinutes} minutos para definir una nueva contraseña.`;
      paragraphs = isPt
        ? [
            `Olá, ${greetingName}.`,
            'Recebemos um pedido para redefinir a senha da sua conta na AutaMedica.',
            `Por segurança, o link abaixo expira em ${expiresMinutes} minutos e é invalidado imediatamente após o uso.`,
            'Se você não pediu essa alteração, sua senha atual continua protegida.',
          ]
        : [
            `Hola, ${greetingName}.`,
            'Recibimos un pedido para restablecer la contraseña de tu cuenta en AutaMedica.',
            `Por seguridad, el enlace vence en ${expiresMinutes} minutos y se invalida apenas se utiliza.`,
            'Si no hiciste esta solicitud, tu contraseña actual sigue protegida.',
          ];
      actionLabel = isPt ? 'Definir nova senha' : 'Crear nueva contraseña';
      finalActionUrl = readStr(data, 'action_url') || 'https://www.autamedica.com/auth/reset-password';
      showPersonalSignature = false;
      break;
    }

    case 'welcome': {
      const isDoctor = readStr(data, 'recipient_role') === 'doctor';
      subject = isPt ? 'Boas-vindas à AutaMedica' : 'Bienvenido a AutaMedica';
      title = isPt ? `Olá, ${greetingName}` : `Hola, ${greetingName}`;
      preheader = isPt
        ? 'Sua conta na AutaMedica já está pronta.'
        : 'Tu cuenta en AutaMedica ya está lista.';
      paragraphs = isDoctor
        ? isPt
          ? [
              'Sua conta profissional na AutaMedica já está pronta.',
              'Complete seu perfil e a validação do seu registro profissional para organizar sua agenda, atender pacientes e emitir documentação clínica em um só lugar.',
            ]
          : [
              'Tu cuenta profesional en AutaMedica ya está lista.',
              'Completá tu perfil y validación profesional para preparar tu agenda, atender pacientes y emitir documentación clínica desde un mismo lugar.',
            ]
        : isPt
          ? [
              'Sua conta na AutaMedica já está pronta.',
              'Preencha sua anamnese para organizar seu histórico com privacidade e preparar consultas com mais contexto para o médico.',
            ]
          : [
              'Tu cuenta en AutaMedica ya está lista.',
              'Completá tu anamnesis, ordená tu información clínica y prepará una consulta con más contexto para el profesional.',
            ];
      actionLabel = isDoctor
        ? isPt
          ? 'Completar perfil profissional'
          : 'Completar perfil profesional'
        : isPt
          ? 'Completar anamnese'
          : 'Completar anamnesis';
      finalActionUrl =
        readStr(data, 'action_url') ||
        (isDoctor
          ? 'https://doctor.autamedica.com/doctors/perfil'
          : 'https://patients.autamedica.com/patients/anamnesis');
      break;
    }

    case 'appointment_reminder': {
      const doctorName = readStr(data, 'doctor_name');
      subject = isPt
        ? 'AutaMedica · Lembrete de consulta'
        : 'AutaMedica · Recordatorio de consulta';
      title = isPt ? `Olá, ${greetingName}` : `Hola, ${greetingName}`;
      preheader = isPt
        ? 'Confira o horário da sua próxima consulta na AutaMedica.'
        : 'Te dejamos los datos de tu próxima consulta en AutaMedica.';
      paragraphs = isPt
        ? [
            appointmentTime
              ? `Sua consulta${doctorName ? ` com ${doctorName}` : ''} está agendada para ${appointmentTime}.`
              : 'Você tem uma consulta agendada na AutaMedica.',
            formattedFee ? `Valor confirmado da consulta: ${formattedFee}.` : '',
            'Acesse sua agenda autenticada para revisar o horário e entrar na videoconsulta no momento combinado.',
          ].filter(Boolean)
        : [
            appointmentTime
              ? `Tu consulta${doctorName ? ` con ${doctorName}` : ''} está agendada para el ${appointmentTime}.`
              : 'Tenés una consulta agendada en AutaMedica.',
            formattedFee ? `Valor confirmado de la consulta: ${formattedFee}.` : '',
            'Te dejamos el acceso autenticado a tu agenda para revisar el horario y entrar a la videoconsulta cuando corresponda.',
          ].filter(Boolean);
      actionLabel = isPt ? 'Ver consulta' : 'Ver consulta';
      finalActionUrl = readStr(data, 'action_url') || 'https://www.autamedica.com/patients/appointments';
      break;
    }

    case 'doctor_new_appointment': {
      const patientName = readStr(data, 'patient_name') || (isPt ? 'Um paciente' : 'Un paciente');
      const appointmentId = readStr(data, 'appointment_id');
      const directUrl =
        readStr(data, 'action_url') ||
        (appointmentId
          ? `https://doctor.autamedica.com/doctors/appointments?appointmentId=${encodeURIComponent(appointmentId)}`
          : 'https://doctor.autamedica.com/doctors/appointments');
      subject = isPt
        ? 'AutaMedica · Consulta paga e confirmada'
        : 'AutaMedica · Consulta pagada y confirmada';
      title = isPt ? 'Consulta paga e confirmada' : 'Consulta pagada y confirmada';
      preheader = isPt
        ? 'Você tem uma consulta confirmada na sua agenda da AutaMedica.'
        : 'Tenés una consulta confirmada en tu agenda de AutaMedica.';
      paragraphs = isPt
        ? [
            appointmentTime
              ? `${patientName} confirmou o pagamento de uma consulta para ${appointmentTime}.`
              : `${patientName} confirmou o pagamento de uma consulta.`,
            formattedFee ? `Valor registrado: ${formattedFee}.` : '',
            'Por discrição clínica, acesse o turno diretamente na sua agenda médica autenticada.',
          ].filter(Boolean)
        : [
            appointmentTime
              ? `${patientName} confirmó el pago de una consulta para el ${appointmentTime}.`
              : `${patientName} confirmó el pago de una consulta.`,
            formattedFee ? `Importe registrado: ${formattedFee}.` : '',
            'Por discreción clínica, revisá el turno directamente desde tu agenda médica autenticada.',
          ].filter(Boolean);
      actionLabel = isPt ? 'Abrir turno' : 'Abrir turno';
      finalActionUrl = directUrl;
      showPersonalSignature = false;
      break;
    }

    case 'doctor_appointment_reminder_2h': {
      const patientName = readStr(data, 'patient_name') || (isPt ? 'Um paciente' : 'Un paciente');
      const appointmentId = readStr(data, 'appointment_id');
      const isReinforced = data.reinforced === true;
      const directUrl =
        readStr(data, 'action_url') ||
        (appointmentId
          ? `https://doctor.autamedica.com/doctors/appointments?appointmentId=${encodeURIComponent(appointmentId)}`
          : 'https://doctor.autamedica.com/doctors/appointments');
      subject = isPt
        ? (isReinforced ? 'AutaMedica · Aviso prioritário: consulta confirmada em 2 horas' : 'AutaMedica · Consulta confirmada em 2 horas')
        : (isReinforced ? 'AutaMedica · Aviso prioritario: turno confirmado en 2 horas' : 'AutaMedica · Turno confirmado en 2 horas');
      title = isPt ? 'Consulta confirmada em 2 horas' : 'Turno confirmado en 2 horas';
      preheader = isPt
        ? 'Sua consulta confirmada começa em 2 horas na AutaMedica.'
        : 'Tu turno confirmado comienza en 2 horas en AutaMedica.';
      paragraphs = isPt
        ? [
            appointmentTime
              ? `Você tem uma consulta paga e confirmada com ${patientName} às ${appointmentTime}.`
              : `Você tem uma consulta paga e confirmada com ${patientName} em 2 horas.`,
            'Acesse o link direto do turno na sua agenda médica autenticada para preparar o atendimento.',
          ]
        : [
            appointmentTime
              ? `Tenés una consulta pagada y confirmada con ${patientName} para el ${appointmentTime}.`
              : `Tenés una consulta pagada y confirmada con ${patientName} en 2 horas.`,
            'Ingresá al enlace directo del turno en tu agenda médica autenticada para preparar la atención.',
          ];
      actionLabel = isPt ? 'Ver turno' : 'Abrir turno';
      finalActionUrl = directUrl;
      showPersonalSignature = false;
      break;
    }

    case 'doctor_appointment_reminder_15m': {
      const patientName = readStr(data, 'patient_name') || (isPt ? 'Um paciente' : 'Un paciente');
      const appointmentId = readStr(data, 'appointment_id');
      const isReinforced = data.reinforced === true;
      const directUrl =
        readStr(data, 'action_url') ||
        (appointmentId
          ? `https://doctor.autamedica.com/doctors/appointments?appointmentId=${encodeURIComponent(appointmentId)}`
          : 'https://doctor.autamedica.com/doctors/appointments');
      subject = isPt
        ? (isReinforced ? 'AutaMedica · Aviso prioritário: consulta começa em 15 minutos' : 'AutaMedica · Consulta começa em 15 minutos')
        : (isReinforced ? 'AutaMedica · Aviso prioritario: turno comienza en 15 minutos' : 'AutaMedica · Turno comienza en 15 minutos');
      title = isPt ? 'Consulta começa em 15 minutos' : 'Tu consulta comienza en 15 minutos';
      preheader = isPt
        ? 'Prepare-se para entrar na sala de teleconsulta.'
        : 'Preparate para ingresar a la sala de videoconsulta.';
      paragraphs = isPt
        ? [
            appointmentTime
              ? `Sua consulta paga com ${patientName} começa em 15 minutos (${appointmentTime}).`
              : `Sua consulta paga com ${patientName} começa em 15 minutos.`,
            'Abra o turno diretamente na AutaMedica para iniciar a sala no horário combinado.',
          ]
        : [
            appointmentTime
              ? `Tu consulta pagada con ${patientName} comienza en 15 minutos (${appointmentTime}).`
              : `Tu consulta pagada con ${patientName} comienza en 15 minutos.`,
            'Abrí el turno directamente en AutaMedica para ingresar a la sala en horario.',
          ];
      actionLabel = isPt ? 'Entrar no turno' : 'Ir al turno';
      finalActionUrl = directUrl;
      showPersonalSignature = false;
      break;
    }

    case 'doctor_patient_waiting_room': {
      const patientName = readStr(data, 'patient_name') || (isPt ? 'Seu paciente' : 'Tu paciente');
      const appointmentId = readStr(data, 'appointment_id');
      const directUrl =
        readStr(data, 'action_url') ||
        (appointmentId
          ? `https://doctor.autamedica.com/doctors/appointments?appointmentId=${encodeURIComponent(appointmentId)}`
          : 'https://doctor.autamedica.com/doctors/appointments');
      subject = isPt
        ? 'AutaMedica · Paciente aguardando na sala de consulta'
        : 'AutaMedica · Paciente esperando en sala de consulta';
      title = isPt ? 'Paciente aguardando na sala' : 'Paciente esperando en sala';
      preheader = isPt
        ? 'O paciente já entrou na sala de teleconsulta.'
        : 'El paciente ya ingresó a la sala de videoconsulta.';
      paragraphs = isPt
        ? [
            appointmentTime
              ? `${patientName} já está aguardando na sala de videoconsulta (${appointmentTime}).`
              : `${patientName} já está aguardando na sala de videoconsulta.`,
            'Entre agora no turno autenticado para iniciar o atendimento.',
          ]
        : [
            appointmentTime
              ? `${patientName} ya ingresó y te espera en la sala de videoconsulta (${appointmentTime}).`
              : `${patientName} ya ingresó y te espera en la sala de videoconsulta.`,
            'Ingresá ahora al turno autenticado para iniciar la atención.',
          ];
      actionLabel = isPt ? 'Entrar na sala agora' : 'Entrar al turno ahora';
      finalActionUrl = directUrl;
      showPersonalSignature = false;
      break;
    }

    case 'doctor_agenda_reconfirm_warning': {
      const reconfirmUrl =
        readStr(data, 'action_url') ||
        'https://doctor.autamedica.com/doctors/appointments?reconfirmAgenda=1';
      subject = isPt
        ? 'AutaMedica · Reconfirme sua agenda em 1 clique'
        : 'AutaMedica · Reconfirmá tu agenda en 1 clic';
      title = isPt ? 'Reconfirme sua disponibilidade' : 'Reconfirmá tu disponibilidad';
      preheader = isPt
        ? 'Sua agenda será pausada para novos turnos em 72 horas se não houver atividade recente.'
        : 'Tu agenda se pausará para nuevos turnos en 72 horas si no registrás actividad reciente.';
      paragraphs = isPt
        ? [
            'Não registramos atividade recente na sua agenda nos últimos 11 dias.',
            'Para evitar turnos sem atendimento, sua agenda será pausada automaticamente para novos agendamentos em 72 horas. Seus horários configurados e turnos já confirmados permanecem intactos.',
            'Você pode reconfirmar sua presença com 1 clique para continuar recebendo novos turnos.',
          ]
        : [
            'No registramos actividad reciente en tu agenda durante los últimos 11 días.',
            'Para evitar turnos sin atención, tu agenda se pausará automáticamente para nuevos turnos en 72 horas. Tus horarios configurados y turnos ya confirmados se mantienen intactos.',
            'Podés reconfirmar tu presencia con 1 clic para seguir ofreciendo nuevos turnos.',
          ];
      actionLabel = isPt ? 'Reconfirmar agenda em 1 clique' : 'Reconfirmar agenda en 1 clic';
      finalActionUrl = reconfirmUrl;
      showPersonalSignature = false;
      break;
    }

    case 'doctor_appointment_cancelled': {
      const patientName = readStr(data, 'patient_name') || (isPt ? 'Um paciente' : 'Un paciente');
      subject = isPt ? 'AutaMedica · Consulta cancelada' : 'AutaMedica · Cita cancelada';
      title = isPt ? `Olá, ${greetingName}` : `Hola, ${greetingName}`;
      preheader = isPt
        ? 'Uma consulta foi cancelada na sua agenda da AutaMedica.'
        : 'Una cita fue cancelada en AutaMedica.';
      paragraphs = isPt
        ? [
            appointmentTime
              ? `${patientName} cancelou a consulta de ${appointmentTime}.`
              : `${patientName} cancelou uma consulta.`,
            'Sua agenda médica já foi atualizada automaticamente.',
          ]
        : [
            appointmentTime
              ? `${patientName} canceló la consulta del ${appointmentTime}.`
              : `${patientName} canceló una consulta.`,
            'Tu agenda ya refleja el cambio.',
          ];
      actionLabel = isPt ? 'Ver agenda' : 'Ver agenda';
      finalActionUrl = readStr(data, 'action_url') || 'https://doctor.autamedica.com/doctors/appointments';
      break;
    }

    case 'patient_appointment_cancelled': {
      const doctorName = readStr(data, 'doctor_name') || (isPt ? 'Seu médico' : 'Tu médico');
      subject = isPt ? 'AutaMedica · Consulta cancelada' : 'AutaMedica · Cita cancelada';
      title = isPt ? `Olá, ${greetingName}` : `Hola, ${greetingName}`;
      preheader = isPt
        ? 'Sua consulta foi cancelada na AutaMedica.'
        : 'Tu cita fue cancelada en AutaMedica.';
      paragraphs = isPt
        ? [
            appointmentTime
              ? `${doctorName} cancelou a consulta agendada para ${appointmentTime}.`
              : `${doctorName} cancelou uma consulta agendada.`,
            'Você pode revisar seus horários e remarcar uma nova consulta diretamente no portal autenticado.',
          ]
        : [
            appointmentTime
              ? `${doctorName} canceló la consulta del ${appointmentTime}.`
              : `${doctorName} canceló una consulta.`,
            'Podés revisar tus turnos y agendar uno nuevo desde tu portal.',
          ];
      actionLabel = isPt ? 'Ver consultas' : 'Ver turnos';
      finalActionUrl = readStr(data, 'action_url') || 'https://www.autamedica.com/patients/appointments';
      break;
    }

    case 'doctor_anamnesis_ready': {
      const patientRef = readStr(data, 'patient_name') || (isPt ? 'Um paciente' : 'Un paciente');
      subject = isPt
        ? 'AutaMedica · Nova anamnese pronta para revisão'
        : 'AutaMedica · Anamnesis disponible';
      title = isPt ? `Olá, ${greetingName}` : `Hola, ${greetingName}`;
      preheader = isPt
        ? 'Há uma anamnese pré-consulta pronta no painel médico autenticado.'
        : 'Hay una anamnesis lista para revisar en el panel médico.';
      paragraphs = isPt
        ? [
            `${patientRef} concluiu a anamnese pré-consulta.`,
            'Por privacidade clínica, o conteúdo completo fica disponível apenas dentro do painel médico autenticado.',
          ]
        : [
            `${patientRef} completó su anamnesis preconsulta.`,
            'Por privacidad clínica, el detalle completo está disponible únicamente dentro del panel médico autenticado.',
          ];
      actionLabel = isPt ? 'Abrir painel médico' : 'Ver paciente';
      finalActionUrl = readStr(data, 'action_url') || 'https://doctor.autamedica.com/doctors/patients';
      break;
    }

    case 'patient_prescription_ready': {
      const doctorName = readStr(data, 'doctor_name') || (isPt ? 'Seu médico' : 'Tu médico');
      const cuir = readStr(data, 'cuir');
      const portalUrl =
        readStr(data, 'portal_url') ||
        readStr(data, 'action_url') ||
        readStr(data, 'pdf_url') ||
        'https://www.autamedica.com/patients/prescriptions';
      // Discreet clinical mode: never expose medication names or diagnoses in email subject/preheader/body.
      subject = isPt
        ? 'AutaMedica · Novo documento de receita disponível no seu portal'
        : 'AutaMedica · Nueva receta digital disponible en tu portal';
      title = isPt ? 'Receita digital disponível' : 'Receta digital disponible';
      preheader = isPt
        ? 'Você tem um novo documento clínico disponível na sua conta autenticada.'
        : 'Tenés un nuevo documento clínico disponible en tu cuenta autenticada.';
      intro = isPt ? `Olá, ${greetingName}.` : `Hola, ${greetingName}.`;
      paragraphs = isPt
        ? [
            `${doctorName} emitiu uma nova receita digital para a sua conta na AutaMedica.`,
            cuir
              ? `Referência do documento: ${cuir}.`
              : 'O documento já está disponível para consulta e download seguro.',
            'Para proteger sua privacidade clínica, os detalhes do tratamento são exibidos apenas após login no seu portal.',
          ]
        : [
            `${doctorName} emitió una nueva receta digital en tu cuenta de AutaMedica.`,
            cuir
              ? `Código de referencia del documento: ${cuir}.`
              : 'El documento ya está disponible para consulta y descarga segura.',
            'Para proteger tu privacidad clínica, el detalle del tratamiento se muestra únicamente al ingresar con sesión iniciada en tu portal.',
          ];
      note = isPt
        ? 'Siga sempre a orientação médica recebida. Em caso de dúvida ou urgência, procure um profissional de saúde.'
        : 'Seguí la indicación médica recibida. Si tenés dudas, síntomas nuevos o una urgencia, consultá con un profesional de salud.';
      actionLabel = isPt ? 'Acessar receita no portal' : 'Ver receta en mi portal';
      finalActionUrl = portalUrl;
      footerText = isPt
        ? 'AutaMedica · Documentação médica digital protegida.'
        : 'AutaMedica · Documentación médica digital protegida.';
      showPersonalSignature = false;
      break;
    }

    case 'patient_medical_order_ready': {
      const doctorName = readStr(data, 'doctor_name') || (isPt ? 'Seu médico' : 'Tu médico');
      const cuir = readStr(data, 'cuir');
      const portalUrl =
        readStr(data, 'portal_url') ||
        readStr(data, 'action_url') ||
        readStr(data, 'pdf_url') ||
        'https://www.autamedica.com/patients/medical-orders';
      subject = isPt
        ? 'AutaMedica · Pedido de exames disponível no seu portal'
        : 'AutaMedica · Orden de estudios disponible en tu portal';
      title = isPt ? 'Pedido de exames disponível' : 'Orden de estudios disponible';
      preheader = isPt
        ? 'Há um novo pedido de exames disponível na sua área autenticada.'
        : 'Tenés una nueva orden de estudios disponible en tu portal autenticado.';
      paragraphs = isPt
        ? [
            `${doctorName} disponibilizou um novo pedido de exames na sua conta da AutaMedica.`,
            cuir
              ? `Código de verificação: ${cuir}.`
              : 'O documento já pode ser baixado com segurança no seu portal.',
            'Por discrição clínica, a lista de exames solicitados aparece somente dentro da sua sessão autenticada.',
          ]
        : [
            `${doctorName} dejó una nueva orden de estudios disponible en tu cuenta de AutaMedica.`,
            cuir
              ? `Código de verificación: ${cuir}.`
              : 'Ya podés descargar el documento desde tu portal seguro.',
            'Por discreción clínica, el detalle de los estudios solicitados solo se muestra al ingresar a tu cuenta.',
          ];
      actionLabel = isPt ? 'Acessar pedido no portal' : 'Ver orden en mi portal';
      finalActionUrl = portalUrl;
      showPersonalSignature = false;
      break;
    }

    case 'patient_certificate_ready': {
      const doctorName = readStr(data, 'doctor_name') || (isPt ? 'Seu médico' : 'Tu médico');
      const cuir = readStr(data, 'cuir');
      const portalUrl =
        readStr(data, 'portal_url') ||
        readStr(data, 'action_url') ||
        'https://www.autamedica.com/patients/medical-history';
      subject = isPt
        ? 'AutaMedica · Atestado médico disponível no seu portal'
        : 'AutaMedica · Certificado médico disponible en tu portal';
      title = isPt ? 'Atestado médico disponível' : 'Certificado médico disponible';
      preheader = isPt
        ? 'Seu documento clínico assinado já está disponível para download autenticado.'
        : 'Tu documento clínico firmado ya está disponible en tu portal autenticado.';
      paragraphs = isPt
        ? [
            `${doctorName} emitiu um novo atestado médico para a sua conta na AutaMedica.`,
            cuir ? `Código de verificação: ${cuir}.` : 'O PDF assinado já está pronto para download.',
            'Por privacidade clínica, o motivo e o conteúdo do documento são exibidos exclusivamente na sua área autenticada.',
          ]
        : [
            `${doctorName} emitió un nuevo certificado médico para tu cuenta en AutaMedica.`,
            cuir ? `Código de verificación: ${cuir}.` : 'El PDF firmado ya está disponible para descargar.',
            'Por privacidad clínica, el motivo y el contenido del documento se muestran únicamente en tu portal autenticado.',
          ];
      actionLabel = isPt ? 'Acessar atestado no portal' : 'Ver certificado en mi portal';
      finalActionUrl = portalUrl;
      showPersonalSignature = false;
      break;
    }

    case 'anamnesis_reminder': {
      subject = isPt ? 'AutaMedica · Lembrete de anamnese' : 'AutaMedica · Recordatorio';
      title = isPt ? `Olá, ${greetingName}` : `Hola, ${greetingName}`;
      preheader = isPt
        ? 'Continue seu preenchimento pré-consulta quando quiser.'
        : 'Te dejamos el enlace para continuar tu proceso en AutaMedica.';
      paragraphs = isPt
        ? [
            'Deixamos seu link pronto para continuar o preenchimento que ficou pendente.',
            'Completar suas informações antes da consulta ajuda o médico a iniciar o atendimento com contexto real.',
          ]
        : [
            'Te escribo para que puedas continuar el proceso que quedó pendiente.',
            'Completar tus datos antes de la consulta ayuda a que el médico entre con contexto, sin empezar desde cero.',
          ];
      actionLabel = isPt ? 'Continuar preenchimento' : 'Continuar';
      finalActionUrl = readStr(data, 'action_url') || 'https://www.autamedica.com/patients/anamnesis';
      break;
    }

    case 'nurturing': {
      const templateKey = readStr(data, 'template_key');
      const nurturingUrl = readStr(data, 'action_url') || 'https://www.autamedica.com/patients/anamnesis';
      if (!isPt && templateKey) {
        const rendered = buildNurturingEmail(templateKey, greetingName, nurturingUrl, unsubscribeUrl);
        return {
          ...rendered,
          preheader: rendered.subject,
          version: CURRENT_EMAIL_TEMPLATE_VERSION,
          brevoParams: {
            subject: rendered.subject,
            title: greetingName,
            subtitle: '',
            body_html: `<p style="font-size:16px;line-height:1.6;color:#475569;margin:0 0 16px;">${escapeHtmlBasic(rendered.text)}</p>`,
            cta_url: nurturingUrl,
            cta_label: 'Completar anamnesis',
            secondary_url: nurturingUrl,
            secondary_label: 'Si el boton no abre, copia este enlace:',
            signature_name: 'AutaMedica',
          },
        };
      }
      subject = isPt
        ? 'AutaMedica · Prepare sua próxima consulta com contexto clínico'
        : 'AutaMedica · Prepará tu consulta con contexto clínico';
      title = isPt
        ? 'Sua consulta começa antes do atendimento'
        : 'La consulta empieza antes de sentarte frente al médico';
      preheader = isPt
        ? 'Organize seu histórico antes da videoconsulta.'
        : 'Ordená tu historia clínica antes de tu videoconsulta.';
      paragraphs = isPt
        ? [
            'Organizar antecedentes, sono e medicações antes da consulta evita repetir o básico durante o atendimento.',
            'Suas respostas ficam protegidas na sua conta e disponíveis para o médico revisar antes da videoconsulta.',
          ]
        : [
            'Organizar antecedentes, hábitos de sueño y medicación antes de la consulta permite que el médico entre con contexto real.',
            'Tus respuestas quedan protegidas en tu cuenta para que el profesional las revise con anticipación.',
          ];
      actionLabel = isPt ? 'Completar anamnese' : 'Completar anamnesis';
      finalActionUrl = nurturingUrl;
      break;
    }

    case 'community_new_topic': {
      const topicTitle = readStr(data, 'topic_title') || (isPt ? 'Nova publicação' : 'Nueva publicación');
      const topicExcerpt = readStr(data, 'topic_excerpt');
      const authorName = readStr(data, 'author_name') || (isPt ? 'Um membro' : 'Un miembro');
      const groupName = readStr(data, 'group_name') || 'AutaMedica';
      subject = isPt
        ? `Novo tema na comunidade: ${topicTitle}`
        : `Nuevo tema en la comunidad: ${topicTitle}`;
      title = isPt ? 'Novo tema na comunidade' : 'Nuevo tema en la comunidad';
      preheader = isPt
        ? `${authorName} publicou um novo tema no grupo ${groupName}.`
        : `${authorName} creó un nuevo tema en el grupo ${groupName}.`;
      paragraphs = isPt
        ? [
            `Olá, ${greetingName}.`,
            `${authorName} criou um novo tema no grupo ${groupName}: "${topicTitle}".`,
            topicExcerpt ? `"${topicExcerpt}"` : '',
            'Acesse a plataforma para ler a publicação completa e participar da conversa.',
          ].filter(Boolean)
        : [
            `Hola, ${greetingName}.`,
            `${authorName} creó un nuevo tema en el grupo ${groupName}: "${topicTitle}".`,
            topicExcerpt ? `"${topicExcerpt}"` : '',
            'Ingresá a la plataforma para leer la publicación completa y participar de la conversación.',
          ].filter(Boolean);
      actionLabel = isPt ? 'Ver publicação' : 'Ver publicación';
      break;
    }

    case 'community_new_comment': {
      const topicTitle = readStr(data, 'topic_title') || (isPt ? 'Discussão na comunidade' : 'Tema en la comunidad');
      const commentExcerpt = readStr(data, 'comment_excerpt');
      const authorName = readStr(data, 'author_name') || (isPt ? 'Um membro' : 'Un miembro');
      const groupName = readStr(data, 'group_name') || 'AutaMedica';
      subject = isPt
        ? `Novo comentário em: ${topicTitle}`
        : `Nuevo comentario en: ${topicTitle}`;
      title = isPt ? 'Novo comentário na comunidade' : 'Nuevo comentario en la comunidad';
      preheader = isPt
        ? `${authorName} comentou no tema "${topicTitle}".`
        : `${authorName} comentó en el tema "${topicTitle}".`;
      paragraphs = isPt
        ? [
            `Olá, ${greetingName}.`,
            `${authorName} comentou no tema "${topicTitle}" do grupo ${groupName}.`,
            commentExcerpt ? `"${commentExcerpt}"` : '',
            'Acesse a plataforma para ler o comentário completo e responder no tópico.',
          ].filter(Boolean)
        : [
            `Hola, ${greetingName}.`,
            `${authorName} comentó en el tema "${topicTitle}" del grupo ${groupName}.`,
            commentExcerpt ? `"${commentExcerpt}"` : '',
            'Ingresá a la plataforma para leer el comentario completo y responder en el hilo.',
          ].filter(Boolean);
      actionLabel = isPt ? 'Ver comentário' : 'Ver comentario';
      break;
    }

    case 'patient_wallet_credit_receipt': {
      const currency = readStr(data, 'currency') || (isPt ? 'BRL' : 'ARS');
      const amountCents = readNum(data, 'amount_cents');
      const balanceAfterCents = readNum(data, 'balance_after_cents');
      const amountFormatted = formatLocalizedCurrency(
        amountCents !== null ? amountCents / 100 : feeAmount,
        locale,
        resolvedCountry,
        currency,
      );
      const balanceFormatted = formatLocalizedCurrency(
        balanceAfterCents !== null ? balanceAfterCents / 100 : null,
        locale,
        resolvedCountry,
        currency,
      );
      const occurredAtRaw = readStr(data, 'occurred_at');
      const occurredAtFormatted = occurredAtRaw
        ? formatLocalizedAppointmentTime(occurredAtRaw, locale, resolvedCountry)
        : '';
      const expiresAtRaw = readStr(data, 'expires_at');
      const expiresLabel = expiresAtRaw
        ? formatLocalizedAppointmentTime(expiresAtRaw, locale, resolvedCountry)
        : isPt
          ? 'Sem prazo de validade'
          : 'Sin vencimiento';
      const receiptCode = readStr(data, 'receipt_code') || 'AM-CR';
      const originCode = readStr(data, 'origin_code');
      const supportEmail = readStr(data, 'support_email') || 'soporte@autamedica.com';

      const originDescription = (() => {
        if (originCode === 'unattended_appointment') {
          return isPt
            ? 'Consulta agendada não realizada'
            : 'Consulta programada no realizada';
        }
        if (originCode === 'wallet_topup') {
          return isPt
            ? 'Recarga de saldo na carteira'
            : 'Carga de saldo en tu billetera';
        }
        if (originCode === 'unattended_dispatch') {
          return isPt
            ? 'Consulta de plantão não realizada'
            : 'Consulta de guardia no realizada';
        }
        if (originCode === 'mixed_payment_refund') {
          return isPt
            ? 'Restituição de saldo utilizado em consulta'
            : 'Restitución de saldo utilizado en consulta';
        }
        if (originCode === 'consultation_credit_migration') {
          return isPt
            ? 'Conversão de crédito de consulta para saldo'
            : 'Conversión de crédito de consulta a saldo';
        }
        return isPt
          ? 'Acreditação de saldo na carteira AutaMedica'
          : 'Acreditación de saldo en tu billetera AutaMedica';
      })();

      subject = isPt
        ? `AutaMedica · Comprovante de saldo acreditado (${amountFormatted || currency})`
        : `AutaMedica · Comprobante de saldo acreditado (${amountFormatted || currency})`;
      title = isPt ? 'Comprovante de crédito na carteira' : 'Comprobante de saldo acreditado';
      preheader = isPt
        ? `Acreditamos ${amountFormatted || 'saldo'} na sua carteira AutaMedica. Código ${receiptCode}.`
        : `Acreditamos ${amountFormatted || 'saldo'} en tu billetera AutaMedica. Comprobante ${receiptCode}.`;
      intro = isPt ? `Olá, ${greetingName}.` : `Hola, ${greetingName}.`;
      paragraphs = isPt
        ? [
            `Confirmamos o crédito de ${amountFormatted || 'saldo'} na sua carteira AutaMedica.`,
            balanceFormatted ? `Saldo disponível atualizado: ${balanceFormatted}.` : '',
            `Motivo: ${originDescription}.`,
            occurredAtFormatted ? `Data e horário: ${occurredAtFormatted}.` : '',
            `Código do comprovante: ${receiptCode}.`,
            `Como usar: seu saldo é aplicado automaticamente na sua próxima consulta na AutaMedica (web ou app), na moeda ${currency}. Validade: ${expiresLabel}.`,
            'Você também pode consultar este comprovante e todo o histórico de movimentos na sua carteira pelo portal quando quiser.',
          ].filter(Boolean)
        : [
            `Te confirmamos la acreditación de ${amountFormatted || 'saldo'} en tu billetera AutaMedica.`,
            balanceFormatted ? `Saldo disponible actualizado: ${balanceFormatted}.` : '',
            `Motivo: ${originDescription}.`,
            occurredAtFormatted ? `Fecha y hora: ${occurredAtFormatted}.` : '',
            `Código de comprobante: ${receiptCode}.`,
            `Cómo usarlo: tu saldo se aplica automáticamente en tu próxima consulta en AutaMedica (web o app), en moneda ${currency}. Vigencia: ${expiresLabel}.`,
            'También podés consultar este comprobante y todos tus movimientos en tu portal cuando quieras.',
          ].filter(Boolean);
      note = isPt
        ? `Se precisar de ajuda, escreva para ${supportEmail} informando o código ${receiptCode}.`
        : `Si necesitás ayuda, escribinos a ${supportEmail} indicando el código ${receiptCode}.`;
      actionLabel = isPt ? 'Ver minha carteira' : 'Ver mi billetera';
      finalActionUrl = readStr(data, 'action_url') || 'https://patients.autamedica.com/patients/payments';
      showPersonalSignature = false;
      break;
    }

    case 'patient_wallet_reversal_receipt': {
      const currency = readStr(data, 'currency') || (isPt ? 'BRL' : 'ARS');
      const amountCents = readNum(data, 'amount_cents');
      const balanceAfterCents = readNum(data, 'balance_after_cents');
      const amountFormatted = formatLocalizedCurrency(
        amountCents !== null ? amountCents / 100 : feeAmount,
        locale,
        resolvedCountry,
        currency,
      );
      const balanceFormatted = formatLocalizedCurrency(
        balanceAfterCents !== null ? balanceAfterCents / 100 : null,
        locale,
        resolvedCountry,
        currency,
      );
      const occurredAtRaw = readStr(data, 'occurred_at');
      const occurredAtFormatted = occurredAtRaw
        ? formatLocalizedAppointmentTime(occurredAtRaw, locale, resolvedCountry)
        : '';
      const receiptCode = readStr(data, 'receipt_code') || 'AM-RV';
      const originCode = readStr(data, 'origin_code');
      const supportEmail = readStr(data, 'support_email') || 'soporte@autamedica.com';

      const reversalReason =
        originCode === 'external_refund_reversal'
          ? isPt
            ? 'Ajuste de saldo por estorno processado no seu meio de pagamento original'
            : 'Ajuste de saldo por devolución procesada en tu medio de pago original'
          : isPt
            ? 'Ajuste registrado na sua carteira AutaMedica'
            : 'Ajuste registrado en tu billetera AutaMedica';

      subject = isPt
        ? `AutaMedica · Comprovante de ajuste de saldo (${amountFormatted || currency})`
        : `AutaMedica · Comprobante de ajuste de saldo (${amountFormatted || currency})`;
      title = isPt ? 'Comprovante de ajuste de saldo' : 'Comprobante de ajuste de saldo';
      preheader = isPt
        ? `Registramos um ajuste de ${amountFormatted || 'saldo'} na sua carteira AutaMedica. Código ${receiptCode}.`
        : `Registramos un ajuste de ${amountFormatted || 'saldo'} en tu billetera AutaMedica. Comprobante ${receiptCode}.`;
      intro = isPt ? `Olá, ${greetingName}.` : `Hola, ${greetingName}.`;
      paragraphs = isPt
        ? [
            `Registramos um ajuste de ${amountFormatted || 'saldo'} na sua carteira AutaMedica.`,
            balanceFormatted ? `Saldo disponível atualizado: ${balanceFormatted}.` : '',
            `Motivo: ${reversalReason}.`,
            occurredAtFormatted ? `Data e horário: ${occurredAtFormatted}.` : '',
            `Código do comprovante: ${receiptCode}.`,
            'Você pode consultar o detalhamento atualizado dos seus movimentos na sua carteira pelo portal quando quiser.',
          ].filter(Boolean)
        : [
            `Registramos un ajuste de ${amountFormatted || 'saldo'} en tu billetera AutaMedica.`,
            balanceFormatted ? `Saldo disponible actualizado: ${balanceFormatted}.` : '',
            `Motivo: ${reversalReason}.`,
            occurredAtFormatted ? `Fecha y hora: ${occurredAtFormatted}.` : '',
            `Código de comprobante: ${receiptCode}.`,
            'Podés consultar el detalle actualizado de tus movimientos en tu portal cuando quieras.',
          ].filter(Boolean);
      note = isPt
        ? `Se tiver dúvidas sobre este ajuste, escreva para ${supportEmail} informando o código ${receiptCode}.`
        : `Si tenés consultas sobre este ajuste, escribinos a ${supportEmail} indicando el código ${receiptCode}.`;
      actionLabel = isPt ? 'Ver movimentos' : 'Ver movimientos';
      finalActionUrl = readStr(data, 'action_url') || 'https://patients.autamedica.com/patients/payments';
      showPersonalSignature = false;
      break;
    }

    case 'newsletter': {
      const rawParagraphs = data.paragraphs;
      subject =
        readStr(data, 'subject') ||
        (isPt ? 'Novidades de Saúde Digital · AutaMedica' : 'Novedades de Salud Digital · AutaMedica');
      title =
        readStr(data, 'title') ||
        (isPt ? `Olá, ${greetingName}` : `Estimado/a ${greetingName}`);
      preheader =
        readStr(data, 'subtitle') ||
        (isPt ? 'Resumo editorial de saúde digital da AutaMedica.' : 'Resumen editorial de salud digital de AutaMedica.');
      paragraphs = Array.isArray(rawParagraphs) && rawParagraphs.length > 0
        ? rawParagraphs.map((p) => String(p))
        : isPt
          ? ['Compartilhamos as novidades editoriais e atualizações de telemedicina da AutaMedica.']
          : ['Te compartimos una actualización editorial de salud digital de AutaMedica.'];
      actionLabel = readStr(data, 'action_label') || (isPt ? 'Ler mais' : 'Ver más');
      break;
    }

    default: {
      subject = readStr(data, 'subject') || 'AutaMedica';
      title = readStr(data, 'title') || (isPt ? `Olá, ${greetingName}` : `Hola, ${greetingName}`);
      preheader = isPt ? 'Atualização da sua conta na AutaMedica.' : 'Actualización de tu cuenta en AutaMedica.';
      paragraphs = isPt
        ? ['Compartilhamos uma atualização da sua conta na AutaMedica.']
        : ['Te compartimos una actualización de AutaMedica.'];
      break;
    }
  }

  const rendered = renderAutamedicaEmail(subject, {
    variant:
      jobType === 'welcome'
        ? 'welcome'
        : jobType === 'newsletter'
          ? 'newsletter'
          : jobType.includes('reminder')
            ? 'reminder'
            : 'transactional',
    locale,
    country: resolvedCountry,
    title,
    preheader,
    intro,
    paragraphs,
    note,
    action: { label: actionLabel, url: finalActionUrl },
    footerText,
    showPersonalSignature,
    unsubscribeUrl,
  });

  const bodyHtml = [intro, ...paragraphs, note]
    .filter((line): line is string => Boolean(line?.trim()))
    .map(
      (p) =>
        `<p style="font-size: 16px; line-height: 1.6; color: #475569; margin: 0 0 16px;">${escapeHtmlBasic(p)}</p>`,
    )
    .join('');

  return {
    ...rendered,
    preheader,
    version: CURRENT_EMAIL_TEMPLATE_VERSION,
    brevoParams: {
      subject,
      title,
      subtitle: preheader,
      body_html: bodyHtml,
      cta_url: finalActionUrl,
      cta_label: actionLabel,
      secondary_url: finalActionUrl,
      secondary_label: isPt
        ? 'Se o botão não abrir, copie este link:'
        : 'Si el boton no abre, copia este enlace:',
      signature_name: isPt ? 'Equipe AutaMedica' : 'AutaMedica',
    },
  };
}

const CATALOG_TEMPLATE_SPECS: ReadonlyArray<{
  jobType: string;
  variables: string[];
  sampleData: Record<Locale, Record<string, unknown>>;
}> = [
  {
    jobType: 'account_verification',
    variables: ['recipient_name', 'verification_code', 'expires_minutes', 'action_url'],
    sampleData: {
      es: {
        verification_code: '482910',
        expires_minutes: 15,
        action_url: 'https://www.autamedica.com/auth/verify?token=demo-token-ar',
      },
      pt: {
        verification_code: '482910',
        expires_minutes: 15,
        action_url: 'https://www.autamedica.com/auth/verify?token=demo-token-br',
      },
    },
  },
  {
    jobType: 'password_recovery',
    variables: ['recipient_name', 'expires_minutes', 'action_url'],
    sampleData: {
      es: {
        expires_minutes: 30,
        action_url: 'https://www.autamedica.com/auth/reset-password?token=demo-reset-ar',
      },
      pt: {
        expires_minutes: 30,
        action_url: 'https://www.autamedica.com/auth/reset-password?token=demo-reset-br',
      },
    },
  },
  {
    jobType: 'welcome',
    variables: ['recipient_name', 'recipient_role', 'action_url'],
    sampleData: {
      es: { recipient_role: 'patient', action_url: 'https://patients.autamedica.com/patients/anamnesis' },
      pt: { recipient_role: 'patient', action_url: 'https://patients.autamedica.com/patients/anamnesis' },
    },
  },
  {
    jobType: 'appointment_reminder',
    variables: ['recipient_name', 'doctor_name', 'appointment_time', 'amount', 'currency', 'action_url'],
    sampleData: {
      es: {
        doctor_name: 'Dra. Sofía Méndez (Ficticio)',
        appointment_time: '2026-12-28T17:30:00Z',
        amount: 28000,
        currency: 'ARS',
        action_url: 'https://www.autamedica.com/patients/appointments',
      },
      pt: {
        doctor_name: 'Dra. Helena Duarte (Fictício)',
        appointment_time: '2026-12-28T17:30:00Z',
        amount: 140,
        currency: 'BRL',
        action_url: 'https://www.autamedica.com/patients/appointments',
      },
    },
  },
  {
    jobType: 'doctor_new_appointment',
    variables: ['recipient_name', 'patient_name', 'appointment_time', 'amount', 'currency', 'action_url'],
    sampleData: {
      es: {
        patient_name: 'Camila Pereira (Ficticio)',
        appointment_time: '2026-12-28T17:30:00Z',
        amount: 28000,
        currency: 'ARS',
        action_url: 'https://doctor.autamedica.com/doctors/appointments',
      },
      pt: {
        patient_name: 'Camila Pereira (Fictício)',
        appointment_time: '2026-12-28T17:30:00Z',
        amount: 140,
        currency: 'BRL',
        action_url: 'https://doctor.autamedica.com/doctors/appointments',
      },
    },
  },
  {
    jobType: 'patient_appointment_cancelled',
    variables: ['recipient_name', 'doctor_name', 'appointment_time', 'action_url'],
    sampleData: {
      es: {
        doctor_name: 'Dra. Sofía Méndez (Ficticio)',
        appointment_time: '2026-12-28T17:30:00Z',
        action_url: 'https://www.autamedica.com/patients/appointments',
      },
      pt: {
        doctor_name: 'Dra. Helena Duarte (Fictício)',
        appointment_time: '2026-12-28T17:30:00Z',
        action_url: 'https://www.autamedica.com/patients/appointments',
      },
    },
  },
  {
    jobType: 'doctor_appointment_cancelled',
    variables: ['recipient_name', 'patient_name', 'appointment_time', 'action_url'],
    sampleData: {
      es: {
        patient_name: 'Camila Pereira (Ficticio)',
        appointment_time: '2026-12-28T17:30:00Z',
        action_url: 'https://doctor.autamedica.com/doctors/appointments',
      },
      pt: {
        patient_name: 'Camila Pereira (Fictício)',
        appointment_time: '2026-12-28T17:30:00Z',
        action_url: 'https://doctor.autamedica.com/doctors/appointments',
      },
    },
  },
  {
    jobType: 'patient_prescription_ready',
    variables: ['recipient_name', 'doctor_name', 'cuir', 'portal_url'],
    sampleData: {
      es: {
        doctor_name: 'Dra. Sofía Méndez (Ficticio)',
        cuir: 'CUIR-DEMO-AR-2026-0001',
        portal_url: 'https://www.autamedica.com/patients/prescriptions',
      },
      pt: {
        doctor_name: 'Dra. Helena Duarte (Fictício)',
        cuir: 'MEMED-DEMO-BR-2026-0001',
        portal_url: 'https://www.autamedica.com/patients/prescriptions',
      },
    },
  },
  {
    jobType: 'patient_medical_order_ready',
    variables: ['recipient_name', 'doctor_name', 'cuir', 'portal_url'],
    sampleData: {
      es: {
        doctor_name: 'Dra. Sofía Méndez (Ficticio)',
        cuir: 'ORD-DEMO-AR-2026-0002',
        portal_url: 'https://www.autamedica.com/patients/medical-orders',
      },
      pt: {
        doctor_name: 'Dra. Helena Duarte (Fictício)',
        cuir: 'ORD-DEMO-BR-2026-0002',
        portal_url: 'https://www.autamedica.com/patients/medical-orders',
      },
    },
  },
  {
    jobType: 'patient_certificate_ready',
    variables: ['recipient_name', 'doctor_name', 'cuir', 'portal_url'],
    sampleData: {
      es: {
        doctor_name: 'Dra. Sofía Méndez (Ficticio)',
        cuir: 'CERT-DEMO-AR-2026-0003',
        portal_url: 'https://www.autamedica.com/patients/medical-history',
      },
      pt: {
        doctor_name: 'Dra. Helena Duarte (Fictício)',
        cuir: 'ATEST-DEMO-BR-2026-0003',
        portal_url: 'https://www.autamedica.com/patients/medical-history',
      },
    },
  },
  {
    jobType: 'doctor_anamnesis_ready',
    variables: ['recipient_name', 'patient_name', 'action_url'],
    sampleData: {
      es: {
        patient_name: 'Camila Pereira (Ficticio)',
        action_url: 'https://doctor.autamedica.com/doctors/patients',
      },
      pt: {
        patient_name: 'Camila Pereira (Fictício)',
        action_url: 'https://doctor.autamedica.com/doctors/patients',
      },
    },
  },
  {
    jobType: 'anamnesis_reminder',
    variables: ['recipient_name', 'action_url', 'unsubscribe_url'],
    sampleData: {
      es: {
        action_url: 'https://www.autamedica.com/patients/anamnesis',
        unsubscribe_url: 'https://www.autamedica.com/unsubscribe?user=demo-ar',
      },
      pt: {
        action_url: 'https://www.autamedica.com/patients/anamnesis',
        unsubscribe_url: 'https://www.autamedica.com/unsubscribe?user=demo-br',
      },
    },
  },
  {
    jobType: 'patient_wallet_credit_receipt',
    variables: [
      'recipient_name',
      'receipt_code',
      'origin_code',
      'amount_cents',
      'balance_after_cents',
      'currency',
      'occurred_at',
      'expires_at',
      'support_email',
      'action_url',
    ],
    sampleData: {
      es: {
        receipt_code: 'AM-CR-DEMO0001',
        origin_code: 'unattended_appointment',
        amount_cents: 2000000,
        balance_after_cents: 2500000,
        currency: 'ARS',
        occurred_at: '2026-12-29T18:30:00Z',
        expires_at: null,
        support_email: 'soporte@autamedica.com',
        action_url: 'https://patients.autamedica.com/patients/payments',
      },
      pt: {
        receipt_code: 'AM-CR-DEMO0002',
        origin_code: 'wallet_topup',
        amount_cents: 7900,
        balance_after_cents: 7900,
        currency: 'BRL',
        occurred_at: '2026-12-29T18:30:00Z',
        expires_at: null,
        support_email: 'soporte@autamedica.com',
        action_url: 'https://patients.autamedica.com/patients/payments',
      },
    },
  },
  {
    jobType: 'patient_wallet_reversal_receipt',
    variables: [
      'recipient_name',
      'receipt_code',
      'origin_code',
      'amount_cents',
      'balance_after_cents',
      'currency',
      'occurred_at',
      'support_email',
      'action_url',
    ],
    sampleData: {
      es: {
        receipt_code: 'AM-RV-DEMO0001',
        origin_code: 'external_refund_reversal',
        amount_cents: 2000000,
        balance_after_cents: 0,
        currency: 'ARS',
        occurred_at: '2026-12-29T20:00:00Z',
        support_email: 'soporte@autamedica.com',
        action_url: 'https://patients.autamedica.com/patients/payments',
      },
      pt: {
        receipt_code: 'AM-RV-DEMO0002',
        origin_code: 'external_refund_reversal',
        amount_cents: 7900,
        balance_after_cents: 0,
        currency: 'BRL',
        occurred_at: '2026-12-29T20:00:00Z',
        support_email: 'soporte@autamedica.com',
        action_url: 'https://patients.autamedica.com/patients/payments',
      },
    },
  },
  {
    jobType: 'newsletter',
    variables: ['recipient_name', 'subject', 'title', 'paragraphs', 'action_url', 'unsubscribe_url'],
    sampleData: {
      es: {
        subject: 'Salud Digital · Edición demostrativa Argentina',
        title: 'Novedades de telemedicina y continuidad de cuidado',
        paragraphs: [
          'Contenido demostrativo sin datos clínicos reales para validar diseño, variables y enlace de baja.',
        ],
        action_url: 'https://www.autamedica.com',
        unsubscribe_url: 'https://www.autamedica.com/unsubscribe?user=demo-ar',
      },
      pt: {
        subject: 'Saúde Digital · Edição demonstrativa Brasil',
        title: 'Novidades de telemedicina e continuidade de cuidado',
        paragraphs: [
          'Conteúdo demonstrativo sem dados clínicos reais para validar layout, variáveis e link de descadastro.',
        ],
        action_url: 'https://www.autamedica.com',
        unsubscribe_url: 'https://www.autamedica.com/unsubscribe?user=demo-br',
      },
    },
  },
];

export function getEmailTemplateCatalogPreviews(): EmailTemplateCatalogEntry[] {
  return CATALOG_TEMPLATE_SPECS.map((spec) => {
    const policy = getEmailPolicyForType(spec.jobType);
    const esRendered = renderEmailTemplateByType({
      jobType: spec.jobType,
      locale: 'es',
      country: 'AR',
      recipientName: 'Camila Pereira (Ficticio)',
      templateData: spec.sampleData.es,
    });
    const ptRendered = renderEmailTemplateByType({
      jobType: spec.jobType,
      locale: 'pt',
      country: 'BR',
      recipientName: 'Camila Pereira (Fictício)',
      templateData: spec.sampleData.pt,
    });

    return {
      jobType: spec.jobType,
      version: policy.templateVersion,
      category: policy.category,
      primaryProvider: policy.primaryProvider,
      fallbackProvider: policy.fallbackProvider,
      includesUnsubscribe: policy.allowMarketingOptOut,
      discreetClinical: policy.discreetClinicalByDefault,
      variables: spec.variables,
      previews: {
        es: {
          country: 'AR',
          timezone: 'America/Argentina/Buenos_Aires',
          currency: 'ARS',
          subject: esRendered.subject,
          preheader: esRendered.preheader,
          html: esRendered.html,
          text: esRendered.text,
        },
        pt: {
          country: 'BR',
          timezone: 'America/Sao_Paulo',
          currency: 'BRL',
          subject: ptRendered.subject,
          preheader: ptRendered.preheader,
          html: ptRendered.html,
          text: ptRendered.text,
        },
      },
    };
  });
}
