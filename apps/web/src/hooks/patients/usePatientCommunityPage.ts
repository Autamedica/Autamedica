'use client';

import { patientCatalogText, patientSpecialty } from '@/i18n/patient-catalog';
import { computeAgeFromIso, normalizeGender } from '@/lib/patients/lib/demographics';
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation';
import type { CommunityGroup, CommunitySortBy } from '@/lib/patients/types/community';
import { resolveClientLocale, type Locale } from '@/i18n/index';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppointments } from './useAppointments';
import { useCommunity } from './useCommunity';
import { useMedicalHistory } from './useMedicalHistory';
import { usePatientReports } from './usePatientReports';
import { usePatientScreenings } from './usePatientScreenings';
import { usePatientSession } from './usePatientSession';

export interface CommunitySignalCard {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  href?: string;
}

export interface CommunityFocusArea {
  id: string;
  label: string;
  description: string;
}

export interface RecommendedCommunityGroup extends CommunityGroup {
  reason: string;
  isMember: boolean;
  matchScore: number;
}

export interface CommunityPromptSuggestion {
  id: string;
  title: string;
  content: string;
  groupId?: string;
}

function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenize(input: string | null | undefined): string[] {
  if (!input) {
    return [];
  }

  return normalizeText(input)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3);
}

function deriveDisplayName(input: {
  profileFirstName?: string | null;
  profileLastName?: string | null;
  accountFullName?: string | null;
  email?: string | null;
}): string {
  const composedName = [input.profileFirstName, input.profileLastName].filter(Boolean).join(' ').trim();
  if (composedName.length > 0) {
    return composedName;
  }

  if (input.accountFullName?.trim()) {
    return input.accountFullName.trim();
  }

  if (input.email?.includes('@')) {
    return input.email.split('@')[0] ?? 'Paciente';
  }

  return 'Paciente';
}

function buildGroupReason(
  group: CommunityGroup,
  keywords: string[],
  isPt: boolean,
): { score: number; reason: string } {
  const haystack = [
    group.name,
    group.description,
    group.category,
    ...group.tags,
  ]
    .filter(Boolean)
    .flatMap((value) => tokenize(value));

  const uniqueTokens = new Set(haystack);
  let score = 0;
  const matches: string[] = [];

  for (const keyword of keywords) {
    if (uniqueTokens.has(keyword)) {
      score += 3;
      matches.push(keyword);
    }
  }

  if (score > 0) {
    return {
      score,
      reason: isPt
        ? `Relacionado a ${matches.slice(0, 2).join(' e ')}.`
        : `Se alinea con ${matches.slice(0, 2).join(' y ')}.`,
    };
  }

  if (group.post_count > 0) {
    score += 1;
  }

  if (group.member_count > 0) {
    score += 1;
  }

  return {
    score,
    reason: isPt
      ? 'Atividade constante e apoio entre pacientes.'
      : 'Actividad sostenida y señales de apoyo entre pacientes.',
  };
}

export function usePatientCommunityPage(locale?: Locale) {
  const effectiveLocale = resolveClientLocale(locale);
  const isPt = effectiveLocale === 'pt';
  const session = usePatientSession();
  const {
    groups,
    memberships,
    posts,
    loading: communityLoading,
    error: communityError,
    refresh: refreshCommunity,
    createPost: createCommunityPost,
    addReaction: addCommunityReaction,
  } = useCommunity(effectiveLocale);
  const appointmentsState = useAppointments(effectiveLocale);
  const reportsState = usePatientReports(effectiveLocale);
  const medicalHistoryState = useMedicalHistory(session.patient?.id, effectiveLocale);

  const derivedAge = computeAgeFromIso(session.patient?.birthDate ?? null) ?? 52;
  const derivedGender = normalizeGender(session.patient?.gender ?? null) ?? 'male';
  const screeningsState = usePatientScreenings(derivedAge, derivedGender);

  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<CommunitySortBy>('recent');

  useEffect(() => {
    refreshCommunity({
      limit: 24,
      sort_by: sortBy,
      group_id: activeGroupId ?? undefined,
    });
  }, [activeGroupId, refreshCommunity, sortBy]);

  const displayName = useMemo(
    () =>
      deriveDisplayName({
        profileFirstName: session.profile?.firstName ?? null,
        profileLastName: session.profile?.lastName ?? null,
        accountFullName:
          typeof session.user?.user_metadata?.full_name === 'string'
            ? session.user.user_metadata.full_name
            : null,
        email: session.user?.email ?? session.profile?.email ?? null,
      }),
    [session.profile?.email, session.profile?.firstName, session.profile?.lastName, session.user],
  );

  const membershipsByGroupId = useMemo(
    () => new Set(memberships.map((membership) => membership.group_id)),
    [memberships],
  );

  const appointmentKeywords = useMemo(
    () =>
      appointmentsState.appointments
        .slice(0, 3)
        .flatMap((appointment) => tokenize(appointment.doctor?.specialty ?? appointment.reason ?? appointment.notes)),
    [appointmentsState.appointments],
  );

  const reportKeywords = useMemo(
    () =>
      reportsState.reports
        .slice(0, 3)
        .flatMap((report) => tokenize(`${report.title} ${report.type} ${report.doctorName ?? ''}`)),
    [reportsState.reports],
  );

  const summaryKeywords = useMemo(
    () => [
      ...(medicalHistoryState.summary?.chronic_conditions?.flatMap((condition) => tokenize(condition)) ?? []),
      ...(medicalHistoryState.summary?.current_medications?.flatMap((medication) => tokenize(medication)) ?? []),
    ],
    [medicalHistoryState.summary?.chronic_conditions, medicalHistoryState.summary?.current_medications],
  );

  const screeningKeywords = useMemo(
    () =>
      screeningsState.screenings
        .filter((screening) => screening.status !== 'up_to_date')
        .slice(0, 3)
        .flatMap((screening) => tokenize(`${screening.title} ${screening.category}`)),
    [screeningsState.screenings],
  );

  const recommendationKeywords = useMemo(
    () =>
      Array.from(
        new Set([
          ...appointmentKeywords,
          ...reportKeywords,
          ...summaryKeywords,
          ...screeningKeywords,
          'apoyo',
          'consulta',
          'prevencion',
        ]),
      ),
    [appointmentKeywords, reportKeywords, screeningKeywords, summaryKeywords],
  );

  const recommendedGroups = useMemo<RecommendedCommunityGroup[]>(() => {
    return groups
      .map((group) => {
        const { score, reason } = buildGroupReason(group, recommendationKeywords, isPt);
        const isMember = membershipsByGroupId.has(group.id);

        return {
          ...group,
          reason: isMember
            ? (isPt ? 'Você já participa deste grupo.' : 'Ya participás en este grupo.')
            : reason,
          isMember,
          matchScore: isMember ? score + 5 : score,
        };
      })
      .sort((left, right) => {
        if (right.matchScore !== left.matchScore) {
          return right.matchScore - left.matchScore;
        }

        if (right.member_count !== left.member_count) {
          return right.member_count - left.member_count;
        }

        return right.post_count - left.post_count;
      })
      .slice(0, 4);
  }, [groups, isPt, membershipsByGroupId, recommendationKeywords]);

  const focusAreas = useMemo<CommunityFocusArea[]>(() => {
    const areas: CommunityFocusArea[] = [];

    const upcomingAppointment = appointmentsState.appointments.find((appointment) =>
      appointment.status === 'scheduled' || appointment.status === 'confirmed',
    );

    if (upcomingAppointment) {
      const specialtyLabel = patientSpecialty(upcomingAppointment.doctor?.specialty, effectiveLocale);
      areas.push({
        id: 'appointment-prep',
        label: specialtyLabel
          ? `Preparar ${specialtyLabel}`
          : (isPt ? 'Preparar sua próxima consulta' : 'Preparar tu próxima consulta'),
        description: isPt
          ? 'Use a comunidade para organizar perguntas e ouvir experiências semelhantes.'
          : 'Usá la comunidad para ordenar preguntas y escuchar experiencias comparables.',
      });
    }

    if (screeningsState.stats.overdue > 0 || screeningsState.stats.dueSoon > 0) {
      areas.push({
        id: 'screenings',
        label: isPt
          ? `${screeningsState.stats.overdue + screeningsState.stats.dueSoon} controles no radar`
          : `${screeningsState.stats.overdue + screeningsState.stats.dueSoon} controles en radar`,
        description: isPt
          ? 'Detectamos temas preventivos em aberto que podem orientar conversas úteis.'
          : 'Detectamos temas preventivos abiertos que pueden orientar las conversaciones útiles.',
      });
    }

    if ((medicalHistoryState.summary?.chronic_conditions.length ?? 0) > 0) {
      areas.push({
        id: 'conditions',
        label: medicalHistoryState.summary?.chronic_conditions.slice(0, 2).join(' · ') ?? (isPt ? 'Acompanhamento clínico' : 'Seguimiento clínico'),
        description: isPt
          ? 'Priorizamos grupos e publicações alinhados ao seu contexto clínico atual.'
          : 'Priorizamos grupos y publicaciones alineadas con tu contexto clínico actual.',
      });
    }

      if (reportsState.reports.length > 0) {
        const latest = reportsState.reports[0];
        areas.push({
          id: 'reports',
          label: latest.title,
          description: isPt
            ? 'Usamos seu último relatório para orientar melhor suas perguntas.'
            : 'Usamos tu último informe para orientar mejor las preguntas.',
        });
      }

    if (areas.length === 0) {
        areas.push({
          id: 'general',
          label: isPt ? 'Comunidade orientada' : 'Comunidad guiada',
          description: isPt
            ? 'Explore apoio entre pacientes com orientação clínica.'
            : 'Explorá apoyo entre pares con orientación clínica.',
        });
    }

    return areas.slice(0, 4);
  }, [
    appointmentsState.appointments,
    effectiveLocale,
    isPt,
    medicalHistoryState.summary?.chronic_conditions,
    reportsState.reports,
    screeningsState.stats.dueSoon,
    screeningsState.stats.overdue,
  ]);

  const signalCards = useMemo<CommunitySignalCard[]>(() => {
    const nextAppointment = appointmentsState.appointments.find((appointment) =>
      appointment.status === 'scheduled' || appointment.status === 'confirmed',
    );
    const nextSpecialty = patientSpecialty(nextAppointment?.doctor?.specialty, effectiveLocale);

    const signals: CommunitySignalCard[] = [
      {
        id: 'agenda',
        eyebrow: 'Agenda',
        title: nextAppointment
          ? nextSpecialty || 'Próxima consulta'
          : (isPt ? 'Sem próxima consulta' : 'Sin consulta próxima'),
        description: nextAppointment
          ? (isPt
              ? 'Leve perguntas melhores a partir de experiências semelhantes, sem precisar repetir todo o seu histórico.'
              : 'Llevá preguntas mejores a partir de experiencias similares, no de repetir tu historia clínica.')
          : (isPt
              ? 'Você pode usar a comunidade para organizar dúvidas antes de agendar.'
              : 'Podés usar la comunidad para preparar dudas antes de agendar.'),
        href: PATIENT_CANONICAL_ROUTES.appointments,
      },
      {
        id: 'reportes',
        eyebrow: isPt ? 'Relatórios' : 'Informes',
        title:
          reportsState.reports[0]?.title ??
          (isPt
            ? `${reportsState.reports.length} relatórios disponíveis`
            : `${reportsState.reports.length} informes disponibles`),
        description:
          reportsState.reports.length > 0
            ? (isPt
                ? 'Seus relatórios já estão no portal. Aqui a ideia é somar contexto e perguntas.'
                : 'Tus informes ya existen en el portal. Acá la idea es sumar contexto y preguntas.')
            : (isPt
                ? 'Quando chegarem novos relatórios, a comunidade pode ajudar a preparar sua conversa médica.'
                : 'Cuando lleguen nuevos informes, la comunidad puede ayudarte a preparar la conversación médica.'),
        href: PATIENT_CANONICAL_ROUTES.prescriptions,
      },
      {
        id: 'prevencion',
        eyebrow: isPt ? 'Prevenção' : 'Prevención',
        title: `${screeningsState.stats.overdue} atrasados · ${screeningsState.stats.dueSoon} ${isPt ? 'próximos' : 'próximos'}`,
        description:
          screeningsState.stats.total > 0
            ? (isPt
                ? 'Priorizamos discussões que ajudam você a manter acompanhamento e adesão.'
                : 'Priorizamos discusiones que te ayuden a sostener seguimiento y adherencia.')
            : (isPt
                ? 'Ainda não há rastreamentos suficientes para personalizar esta camada.'
                : 'Todavía no hay suficientes screenings para personalizar esta capa.'),
      },
      {
        id: 'historia',
        eyebrow: isPt ? 'Histórico' : 'Historia',
        title: isPt
          ? `${medicalHistoryState.summary?.active_conditions_count ?? 0} condições · ${medicalHistoryState.summary?.active_medications_count ?? 0} tratamentos`
          : `${medicalHistoryState.summary?.active_conditions_count ?? 0} condiciones · ${medicalHistoryState.summary?.active_medications_count ?? 0} tratamientos`,
        description: isPt
          ? 'A comunidade acompanha sua jornada; o registro clínico continua salvo no seu histórico médico.'
          : 'La comunidad acompaña el recorrido; el registro clínico sigue viviendo en tu historia médica.',
        href: PATIENT_CANONICAL_ROUTES.profile,
      },
    ];

    return signals;
  }, [
    appointmentsState.appointments,
    effectiveLocale,
    isPt,
    medicalHistoryState.summary?.active_conditions_count,
    medicalHistoryState.summary?.active_medications_count,
    reportsState.reports,
    screeningsState.stats.dueSoon,
    screeningsState.stats.overdue,
    screeningsState.stats.total,
  ]);

  const promptSuggestions = useMemo<CommunityPromptSuggestion[]>(() => {
    const firstRecommended = recommendedGroups[0];
    const latestReport = reportsState.reports[0];
    const overdueScreening = screeningsState.screenings.find((screening) => screening.status !== 'up_to_date');
    const nextAppointment = appointmentsState.appointments.find((appointment) =>
      appointment.status === 'scheduled' || appointment.status === 'confirmed',
    );
    const nextSpecialty = patientSpecialty(nextAppointment?.doctor?.specialty, effectiveLocale);

    const prompts: CommunityPromptSuggestion[] = [];

    if (nextAppointment) {
      prompts.push({
        id: 'appointment',
        title: 'Preparar consulta',
        content: isPt
          ? `Tenho uma consulta${nextSpecialty ? ` de ${nextSpecialty}` : ''} e gostaria de saber quais perguntas vale a pena levar.`
          : `Tengo una consulta${nextSpecialty ? ` de ${nextSpecialty}` : ''} y quiero saber qué preguntas vale la pena llevar.`,
        groupId: firstRecommended?.id,
      });
    }

    if (latestReport) {
      prompts.push({
        id: 'report',
        title: isPt ? 'Entender um relatório' : 'Entender un informe',
        content: isPt
          ? `Recebi um relatório sobre ${latestReport.title} e gostaria de ouvir como outras pessoas organizaram a conversa com seu médico.`
          : `Recibí un informe sobre ${latestReport.title} y quiero escuchar cómo otros organizaron la conversación con su médico.`,
        groupId: firstRecommended?.id,
      });
    }

    if (overdueScreening) {
      const screeningTitle = patientCatalogText(overdueScreening.title, effectiveLocale) || overdueScreening.title;
      prompts.push({
        id: 'screening',
        title: isPt ? 'Adesão preventiva' : 'Adherencia preventiva',
        content: isPt
          ? `Tenho dificuldade para manter ${screeningTitle} em dia. Quais hábitos ou lembretes funcionaram para vocês?`
          : `Me cuesta sostener ${screeningTitle}. ¿Qué hábitos o recordatorios les funcionaron para no postergarlo?`,
        groupId: firstRecommended?.id,
      });
    }

    prompts.push({
      id: 'privacy',
      title: isPt ? 'Participar com segurança' : 'Participar con criterio',
      content: isPt
        ? 'Quero compartilhar minha experiência sem expor dados sensíveis. Como vocês cuidam da privacidade enquanto recebem apoio?'
        : 'Quiero compartir mi experiencia sin exponer datos sensibles. ¿Cómo lo hacen ustedes para cuidar privacidad y aun así recibir apoyo?',
      groupId: firstRecommended?.id,
    });

    return prompts.slice(0, 3);
  }, [appointmentsState.appointments, effectiveLocale, isPt, recommendedGroups, reportsState.reports, screeningsState.screenings]);

  const highlightedPosts = useMemo(() => {
    const recommendedGroupIds = new Set(recommendedGroups.map((group) => group.id));

    return [...posts].sort((left, right) => {
      const leftScore = (recommendedGroupIds.has(left.group_id) ? 10 : 0) + left.reaction_count;
      const rightScore = (recommendedGroupIds.has(right.group_id) ? 10 : 0) + right.reaction_count;
      return rightScore - leftScore;
    });
  }, [posts, recommendedGroups]);

  const summaryStats = useMemo(
    () => [
      { label: isPt ? 'Grupos ativos' : 'Grupos activos', value: String(groups.length) },
      { label: isPt ? 'Círculos para você' : 'Círculos para vos', value: String(recommendedGroups.length) },
      { label: isPt ? 'Conversas visíveis' : 'Conversaciones visibles', value: String(posts.length) },
      { label: isPt ? 'Sua presença' : 'Tu presencia', value: `${memberships.length} grupos` },
    ],
    [groups.length, isPt, memberships.length, posts.length, recommendedGroups.length],
  );

  const loading =
    session.loading ||
    communityLoading ||
    appointmentsState.loading ||
    reportsState.loading ||
    medicalHistoryState.loading;

  const primaryError = session.error || communityError;

  const createPost = useCallback(
    async (payload: { groupId: string; title?: string; content: string; anonymous?: boolean; tags?: string[] }) => {
      await createCommunityPost(payload);
      await refreshCommunity({
        limit: 24,
        sort_by: sortBy,
        group_id: activeGroupId ?? undefined,
      });
    },
    [activeGroupId, createCommunityPost, refreshCommunity, sortBy],
  );

  const reactToPost = useCallback(
    async (postId: string) => {
      await addCommunityReaction({ postId, reactionType: 'like' });
      await refreshCommunity({
        limit: 24,
        sort_by: sortBy,
        group_id: activeGroupId ?? undefined,
      });
    },
    [activeGroupId, addCommunityReaction, refreshCommunity, sortBy],
  );

  return {
    session,
    displayName,
    loading,
    primaryError,
    activeGroupId,
    setActiveGroupId,
    sortBy,
    setSortBy,
    groups,
    memberships,
    posts: highlightedPosts,
    recommendedGroups,
    focusAreas,
    signalCards,
    promptSuggestions,
    summaryStats,
    screeningsStats: screeningsState.stats,
    reportsCount: reportsState.reports.length,
    appointmentsCount: appointmentsState.appointments.length,
    createPost,
    reactToPost,
  };
}
