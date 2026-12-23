import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@autamedica/types';
import { logger } from '@autamedica/shared';
import { appointmentsUseCase } from '@/lib/patients/usecases/appointments.usecase';
import { createAppointmentAdapter } from '@/lib/patients/lib/repos/appointments.adapter';
import { createCommunityAdapter } from '@/lib/patients/lib/repos/community.adapter';
import { createMedicalHistoryAdapter } from '@/lib/patients/lib/repos/medical-history.adapter';
import { createNotificationsAdapter } from '@/lib/patients/lib/repos/notifications.adapter';
import type {
  PortalNotificationCandidate,
  PortalNotificationFeed,
} from '@/lib/patients/types/notifications';
import type { MedicalRecord } from '@/lib/patients/lib/repos/medical-history.adapter';
import type { Locale } from '@/i18n/index';
import {
  DEFAULT_TIMEZONE_BY_COUNTRY,
  formatAppointmentSchedule,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization';
import {
  classifyAppointmentBucket,
  countUnreadNotifications,
} from '@/lib/patients/services/patient-counters';

type Db = SupabaseClient<Database>;

interface NotificationContext {
  userId: string;
  patientId: string;
  careCountry?: 'AR' | 'BR' | null;
  timezone?: string | null;
  locale?: Locale;
}

function resolveNotificationLocale(context: NotificationContext): Locale {
  if (context.locale === 'pt' || context.locale === 'es') return context.locale;
  return context.careCountry === 'BR' ? 'pt' : 'es';
}

function resolveNotificationTimeZone(context: NotificationContext): string {
  if (isValidIanaTimeZone(context.timezone)) return context.timezone;
  return context.careCountry === 'BR'
    ? DEFAULT_TIMEZONE_BY_COUNTRY.BR
    : DEFAULT_TIMEZONE_BY_COUNTRY.AR;
}

function formatDoctorName(
  input: {
    first_name?: string | null;
    last_name?: string | null;
  } | null | undefined,
  locale: Locale,
): string {
  const fullName = [input?.first_name, input?.last_name].filter(Boolean).join(' ').trim();
  return fullName.length > 0 ? `Dr. ${fullName}` : locale === 'pt' ? 'seu médico' : 'tu médico';
}

function formatAppointmentDate(
  iso: string,
  locale: Locale,
  timeZone: string,
  doctorTimeZone?: string | null,
): string {
  try {
    const formatted = formatAppointmentSchedule(iso, {
      locale,
      timeZone,
      doctorTimeZone,
      weekday: 'short',
      month: 'short',
      alwaysShowTimeZone: true,
    });
    return formatted.fullLabel || iso;
  } catch {
    return iso;
  }
}

function buildAppointmentCandidates(
  appointments: Awaited<ReturnType<typeof appointmentsUseCase.listByPatient>>,
  locale: Locale,
  timeZone: string,
): PortalNotificationCandidate[] {
  const now = Date.now();
  const reminderWindowMs = 36 * 60 * 60 * 1000;
  const isPt = locale === 'pt';

  return appointments.flatMap((appointment): PortalNotificationCandidate[] => {
    const doctorName = formatDoctorName(appointment.doctor, locale);
    const startTime = appointment.start_time ?? appointment.created_at;
    const scheduledAtMs = new Date(startTime).getTime();
    const startsSoon = scheduledAtMs > now && scheduledAtMs - now <= reminderWindowMs;

    if (appointment.status === 'in_progress') {
      return [{
        category: 'appointment',
        type: 'appointment_live',
        title: isPt ? 'Sua consulta já está pronta' : 'Tu consulta ya está lista',
        body: isPt ? `${doctorName} já pode atender você.` : `${doctorName} ya puede atenderte.`,
        actionUrl: '/patients/appointments',
        actionLabel: isPt ? 'Entrar' : 'Entrar',
        priority: 'urgent',
        dedupeKey: `appointment:live:${appointment.id}`,
        contextData: {
          appointmentId: appointment.id,
          doctorId: appointment.doctor_id,
          scheduledAt: startTime,
          timeZone,
          doctorTimeZone: appointment.doctor?.timezone ?? null,
        },
        createdAt: appointment.updated_at ?? startTime,
      }];
    }

    if (!startsSoon || classifyAppointmentBucket(appointment, now) !== 'upcoming') {
      return [];
    }
    if (appointment.status !== 'scheduled' && appointment.status !== 'confirmed') {
      return [];
    }

    return [{
      category: 'appointment',
      type: 'appointment_upcoming',
      title: isPt ? 'Você tem uma consulta próxima' : 'Tenés un turno próximo',
      body: `${doctorName} - ${formatAppointmentDate(startTime, locale, timeZone, appointment.doctor?.timezone)}`,
      actionUrl: '/patients/appointments',
      actionLabel: isPt ? 'Ver consulta' : 'Ver turno',
      priority: 'high',
      dedupeKey: `appointment:upcoming:${appointment.id}`,
      contextData: {
        appointmentId: appointment.id,
        doctorId: appointment.doctor_id,
        scheduledAt: startTime,
        status: appointment.status,
        locale,
        timeZone,
        doctorTimeZone: appointment.doctor?.timezone ?? null,
      },
      createdAt: startTime,
    }];
  });
}

function buildReportCandidates(
  records: MedicalRecord[],
  locale: Locale,
): PortalNotificationCandidate[] {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const isPt = locale === 'pt';

  return records
    .filter((record) => new Date(record.created_at).getTime() >= cutoff)
    .slice(0, 6)
    .map((record) => ({
      category: 'report' as const,
      type: 'report_ready',
      title: isPt ? 'Você tem um novo relatório' : 'Ya tenés un nuevo informe',
      body: record.title || (isPt ? 'Seu último relatório já está disponível.' : 'Tu último informe ya está disponible.'),
      actionUrl: '/patients/reports',
      actionLabel: isPt ? 'Ver relatórios' : 'Ver informes',
      priority: 'normal' as const,
      dedupeKey: `report:ready:${record.id}`,
      contextData: {
        reportId: record.id,
        reportType: record.type,
      },
      createdAt: record.created_at,
    }));
}

function buildCommunityCandidates(
  comments: Array<{
    id: string;
    post_id: string;
    post_title: string | null;
    author_role: 'patient' | 'doctor';
    author_display_name: string | null;
    doctor_specialty: string | null;
    content: string;
    created_at: string;
  }>,
  locale: Locale,
): PortalNotificationCandidate[] {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const isPt = locale === 'pt';

  return comments
    .filter((comment) => new Date(comment.created_at).getTime() >= cutoff)
    .map((comment) => {
      const authorName =
        comment.author_display_name?.trim() ||
        (comment.author_role === 'doctor'
          ? (isPt ? 'Um médico' : 'Un médico')
          : (isPt ? 'Alguém' : 'Alguien'));
      const postLabel = comment.post_title?.trim() || (isPt ? 'sua publicação' : 'tu publicación');

      return {
        category: 'community' as const,
        type: comment.author_role === 'doctor' ? 'community_doctor_reply' : 'community_comment',
        title:
          comment.author_role === 'doctor'
            ? (isPt ? 'Um médico respondeu na comunidade' : 'Un médico respondió en comunidad')
            : (isPt ? 'Nova resposta na comunidade' : 'Hay una nueva respuesta en comunidad'),
        body: isPt ? `${authorName} comentou em ${postLabel}.` : `${authorName} comentó en ${postLabel}.`,
        actionUrl: '/patients/community',
        actionLabel: isPt ? 'Abrir comunidade' : 'Abrir comunidad',
        priority: comment.author_role === 'doctor' ? ('high' as const) : ('normal' as const),
        dedupeKey: `community:comment:${comment.id}`,
        contextData: {
          commentId: comment.id,
          postId: comment.post_id,
          postTitle: comment.post_title,
          authorRole: comment.author_role,
          doctorSpecialty: comment.doctor_specialty,
          preview: comment.content.slice(0, 180),
        },
        createdAt: comment.created_at,
      };
    });
}

export const notificationsService = {
  async syncPatientNotifications(
    supabase: Db,
    context: NotificationContext,
  ): Promise<void> {
    const communityRepo = createCommunityAdapter(supabase);
    const medicalHistoryRepo = createMedicalHistoryAdapter(supabase);
    const notificationsRepo = createNotificationsAdapter(supabase);
    const locale = resolveNotificationLocale(context);
    const timeZone = resolveNotificationTimeZone(context);

    const [appointments, reports, comments] = await Promise.all([
      appointmentsUseCase.listByPatient({ appointmentsRepo: createAppointmentAdapter(supabase), dbClient: supabase }, context.patientId),
      medicalHistoryRepo.listConsultations(context.patientId, 8),
      communityRepo.listRecentCommentsOnPatientPosts(context.patientId, 12),
    ]);

    const appointmentCandidates = buildAppointmentCandidates(appointments, locale, timeZone);
    const candidates = [
      ...appointmentCandidates,
      ...buildReportCandidates(reports, locale),
      ...buildCommunityCandidates(comments, locale),
    ]
      .sort((left, right) => new Date(right.createdAt ?? 0).getTime() - new Date(left.createdAt ?? 0).getTime())
      .slice(0, 24);

    await notificationsRepo.insertMissing(context.userId, candidates);
    await notificationsRepo.updateUnreadByDedupeKey(context.userId, appointmentCandidates);
    await notificationsRepo.archiveStaleAppointmentNotifications(
      context.userId,
      appointmentCandidates.map((candidate) => candidate.dedupeKey),
    );
  },

  async getPatientFeed(
    supabase: Db,
    context: NotificationContext,
  ): Promise<PortalNotificationFeed> {
    try {
      await this.syncPatientNotifications(supabase, context);
    } catch (error) {
      logger.warn('[notificationsService] syncPatientNotifications degraded', error);
    }

    const notificationsRepo = createNotificationsAdapter(supabase);
    const notifications = await notificationsRepo.listByUser(context.userId, 24);

    return {
      unreadCount: countUnreadNotifications(notifications),
      notifications,
    };
  },

  async markRead(
    supabase: Db,
    context: NotificationContext,
    notificationId: string,
  ): Promise<void> {
    if (!notificationId.trim()) {
      throw Object.assign(new Error('La notificacion es obligatoria'), { code: 'VALIDATION' });
    }

    const notificationsRepo = createNotificationsAdapter(supabase);
    await notificationsRepo.markRead(context.userId, notificationId);
  },

  async markAllRead(
    supabase: Db,
    context: NotificationContext,
  ): Promise<void> {
    const notificationsRepo = createNotificationsAdapter(supabase);
    await notificationsRepo.markAllRead(context.userId);
  },
};
