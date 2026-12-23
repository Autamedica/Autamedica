/**
 * Maps raw API call error codes to user-friendly localized messages (es / pt).
 * Provides contextual information about why the call can't be made.
 */
import type { Locale } from '@/i18n/index'
import {
  getAppointmentWindowStartMs,
  getAppointmentWindowEndMs,
  EARLY_JOIN_WINDOW_MS,
  LATE_JOIN_GRACE_MS,
} from './telemedicine-window'

export interface CallErrorContext {
  appointmentStartTime?: string | null
  appointmentEndTime?: string | null
  durationMinutes?: number | null
}

export interface CallErrorMessage {
  title: string
  description: string
  /** Optional: when the user CAN try again */
  retryHint?: string
}

function formatCallTime(iso: string, locale: Locale = 'es'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(locale === 'pt' ? 'pt-BR' : 'es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: locale === 'pt' ? 'America/Sao_Paulo' : 'America/Buenos_Aires',
  }).format(date)
}

function translateOutsideWindow(context?: CallErrorContext, locale: Locale = 'es'): CallErrorMessage {
  const isPt = locale === 'pt'
  const fallback: CallErrorMessage = isPt
    ? {
        title: 'Fora da janela de acesso',
        description:
          'A videochamada só fica disponível a partir de 45 minutos antes da consulta até 24 horas depois.',
      }
    : {
        title: 'Fuera de la ventana de acceso',
        description:
          'La videollamada solo está disponible desde 45 minutos antes del turno hasta 24 horas después.',
      }

  if (!context?.appointmentStartTime) {
    return fallback
  }

  const startMs = Date.parse(context.appointmentStartTime)
  if (Number.isNaN(startMs)) {
    return fallback
  }

  const now = Date.now()
  const windowOpensAt = startMs - EARLY_JOIN_WINDOW_MS
  const formattedStart = formatCallTime(context.appointmentStartTime, locale)

  if (now < windowOpensAt) {
    const opensAtText = formatCallTime(new Date(windowOpensAt).toISOString(), locale)
    return isPt
      ? {
          title: 'Sua consulta ainda não começou',
          description: `Você pode entrar a partir das ${opensAtText} (45 min antes da consulta).`,
          retryHint: `A consulta está marcada para as ${formattedStart}`,
        }
      : {
          title: 'Tu turno aún no comenzó',
          description: `Podés ingresar a partir de las ${opensAtText} (45 min antes del turno).`,
          retryHint: `El turno es a las ${formattedStart}`,
        }
  }

  // Past window
  return isPt
    ? {
        title: 'A janela de acesso expirou',
        description: `A consulta foi às ${formattedStart} e a janela fechou 24 horas depois.`,
      }
    : {
        title: 'La ventana de acceso expiró',
        description: `El turno fue a las ${formattedStart} y la ventana cerró 24 horas después.`,
      }
}

const STATIC_ERRORS_ES: Record<string, CallErrorMessage> = {
  appointment_not_found: {
    title: 'Turno no encontrado',
    description: 'El turno fue cancelado o no existe.',
  },
  call_already_ended: {
    title: 'La llamada ya terminó',
    description: 'Esta videollamada ya fue finalizada.',
  },
  appointment_not_telemedicine: {
    title: 'Este turno no es de telemedicina',
    description: 'Solo los turnos de telemedicina permiten videollamada.',
  },
  appointment_not_callable: {
    title: 'No pudimos iniciar la videollamada',
    description: 'Este turno no está en un estado habilitado para iniciar videollamada.',
  },
  appointment_payment_required: {
    title: 'La videoconsulta requiere validación de pago',
    description: 'Este turno fue creado desde un flujo que requiere pago aprobado antes de iniciar la llamada. Si lo programaste manualmente desde la agenda médica, volvé a crear el turno desde Programar cita.',
  },
  unauthorized: {
    title: 'No tenés acceso a esta llamada',
    description: 'Verificá que hayas iniciado sesión con la cuenta correcta.',
  },
  forbidden: {
    title: 'No tenés acceso a esta llamada',
    description: 'No tenés permisos para acceder a esta videollamada.',
  },
}

const STATIC_ERRORS_PT: Record<string, CallErrorMessage> = {
  appointment_not_found: {
    title: 'Consulta não encontrada',
    description: 'A consulta foi cancelada ou não existe.',
  },
  call_already_ended: {
    title: 'A chamada já terminou',
    description: 'Esta videochamada já foi encerrada.',
  },
  appointment_not_telemedicine: {
    title: 'Esta consulta não é de telemedicina',
    description: 'Apenas consultas de telemedicina permitem videochamada.',
  },
  appointment_not_callable: {
    title: 'Não foi possível iniciar a videochamada',
    description: 'Esta consulta não está em um estado habilitado para iniciar videochamada.',
  },
  appointment_payment_required: {
    title: 'A videoconsulta requer confirmação de pagamento',
    description: 'Esta consulta exige pagamento aprovado antes de iniciar a chamada. Verifique o status na sua agenda ou conclua o pagamento.',
  },
  unauthorized: {
    title: 'Você não tem acesso a esta chamada',
    description: 'Verifique se entrou com a conta correta.',
  },
  forbidden: {
    title: 'Você não tem acesso a esta chamada',
    description: 'Você não tem permissão para acessar esta videochamada.',
  },
}

export function translateCallError(
  errorCode: string,
  context?: CallErrorContext,
  locale: Locale = 'es',
): CallErrorMessage {
  if (errorCode === 'appointment_outside_call_window') {
    return translateOutsideWindow(context, locale)
  }

  const table = locale === 'pt' ? STATIC_ERRORS_PT : STATIC_ERRORS_ES
  const staticMatch = table[errorCode]
  if (staticMatch) return staticMatch

  return {
    title: locale === 'pt' ? 'Não foi possível iniciar a videochamada' : 'No pudimos iniciar la videollamada',
    description: errorCode,
  }
}

// ---------------------------------------------------------------------------
// Call window status helper
// ---------------------------------------------------------------------------

/**
 * Returns a human-readable description of the call window status for an appointment.
 * Used to show WHY a call button is disabled and WHEN it will be available.
 */
export function getCallWindowStatus(
  appointment: {
    start_time?: string | null
    end_time?: string | null
    duration_minutes?: number | null
  },
  locale: Locale = 'es',
): {
  isOpen: boolean
  message: string
  /** If window is not open yet, when it opens (ms from now). null if already past. */
  opensInMs: number | null
} {
  const isPt = locale === 'pt'
  const startMs = getAppointmentWindowStartMs(appointment)

  if (startMs === null) {
    return {
      isOpen: false,
      message: isPt ? 'Sem horário agendado' : 'Sin horario programado',
      opensInMs: null,
    }
  }

  const endMs = getAppointmentWindowEndMs(appointment)
  const now = Date.now()
  const windowOpensAt = startMs - EARLY_JOIN_WINDOW_MS
  const windowClosesAt = (endMs ?? startMs) + LATE_JOIN_GRACE_MS

  if (now < windowOpensAt) {
    const opensTime = formatCallTime(new Date(windowOpensAt).toISOString(), locale)
    return {
      isOpen: false,
      message: isPt ? `Disponível às ${opensTime}` : `Disponible a las ${opensTime}`,
      opensInMs: windowOpensAt - now,
    }
  }

  if (now <= windowClosesAt) {
    return {
      isOpen: true,
      message: isPt ? 'Videochamada disponível' : 'Videollamada disponible',
      opensInMs: null,
    }
  }

  const formattedStart = formatCallTime(new Date(startMs).toISOString(), locale)
  return {
    isOpen: false,
    message: isPt
      ? `Janela encerrada (consulta foi às ${formattedStart})`
      : `Ventana cerrada (turno fue a las ${formattedStart})`,
    opensInMs: null,
  }
}
