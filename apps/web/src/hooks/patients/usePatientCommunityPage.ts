'use client';

import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation';
import type { CommunityGroup, CommunitySortBy } from '@/lib/patients/types/community';
import { resolveClientLocale, type Locale } from '@/i18n/index';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCommunity } from './useCommunity';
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

  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<CommunitySortBy>('recent');

  const reloadFeed = useCallback(async () => {
    await refreshCommunity({
      limit: 24,
      sort_by: sortBy,
      group_id: activeGroupId ?? undefined,
    });
  }, [activeGroupId, refreshCommunity, sortBy]);

  useEffect(() => {
    void reloadFeed();
  }, [reloadFeed]);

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

  // Privacy boundary: never read private clinical history, medications, reports, or
  // sensitive modules to recommend groups or prefill community prompts.
  const recommendedGroups = useMemo<RecommendedCommunityGroup[]>(() => {
    return groups
      .map((group) => {
        const isMember = membershipsByGroupId.has(group.id);
        const activityScore = (group.post_count > 0 ? 1 : 0) + (group.member_count > 0 ? 1 : 0);
        return {
          ...group,
          reason: isMember
            ? (isPt ? 'Você já participa deste grupo.' : 'Ya participás en este grupo.')
            : (isPt ? 'Atividade constante e apoio entre pacientes.' : 'Actividad sostenida y apoyo entre pacientes.'),
          isMember,
          matchScore: isMember ? activityScore + 5 : activityScore,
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
  }, [groups, isPt, membershipsByGroupId]);

  const focusAreas = useMemo<CommunityFocusArea[]>(() => [
    {
      id: 'general',
      label: isPt ? 'Comunidade segura' : 'Comunidad segura',
      description: isPt
        ? 'Espaço separado do seu prontuário para trocar experiências gerais com privacidade.'
        : 'Espacio separado de tu historia clínica para compartir experiencias generales con privacidad.',
    },
  ], [isPt]);

  const signalCards = useMemo<CommunitySignalCard[]>(() => [
    {
      id: 'privacy',
      eyebrow: isPt ? 'Privacidade' : 'Privacidad',
      title: isPt ? 'Prontuário separado' : 'Historia clínica separada',
      description: isPt
        ? 'Seus dados clínicos nunca são publicados automaticamente na comunidade.'
        : 'Tus datos clínicos nunca se publican automáticamente en la comunidad.',
      href: `${PATIENT_CANONICAL_ROUTES.profile}#privacy`,
    },
  ], [isPt]);

  const promptSuggestions = useMemo<CommunityPromptSuggestion[]>(() => {
    const firstRecommended = recommendedGroups[0];
    return [
      {
        id: 'privacy',
        title: isPt ? 'Participar com segurança' : 'Participar con criterio',
        content: isPt
          ? 'Quero compartilhar minha experiência sem expor dados sensíveis. Quais cuidados ajudam vocês a trocar apoio com privacidade?'
          : 'Quiero compartir mi experiencia sin exponer datos sensibles. ¿Qué cuidados les ayudan a intercambiar apoyo con privacidad?',
        groupId: firstRecommended?.id,
      },
      {
        id: 'prepare',
        title: isPt ? 'Preparar perguntas para consulta' : 'Preparar preguntas para la consulta',
        content: isPt
          ? 'Como vocês costumam organizar as dúvidas antes de uma consulta médica para aproveitar melhor o atendimento?'
          : '¿Cómo suelen organizar sus dudas antes de una consulta médica para aprovechar mejor la atención?',
        groupId: firstRecommended?.id,
      },
    ];
  }, [isPt, recommendedGroups]);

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
      { label: isPt ? 'Círculos sugeridos' : 'Círculos sugeridos', value: String(recommendedGroups.length) },
      { label: isPt ? 'Conversas visíveis' : 'Conversaciones visibles', value: String(posts.length) },
      { label: isPt ? 'Sua presença' : 'Tu presencia', value: `${memberships.length} grupos` },
    ],
    [groups.length, isPt, memberships.length, posts.length, recommendedGroups.length],
  );

  const loading = session.loading || communityLoading;
  const primaryError = session.error || communityError;

  const createPost = useCallback(
    async (payload: { groupId: string; title?: string; content: string; anonymous?: boolean; tags?: string[] }) => {
      await createCommunityPost(payload);
      await reloadFeed();
    },
    [createCommunityPost, reloadFeed],
  );

  const reactToPost = useCallback(
    async (postId: string) => {
      await addCommunityReaction({ postId, reactionType: 'like' });
      await reloadFeed();
    },
    [addCommunityReaction, reloadFeed],
  );

  return {
    session,
    viewerPatientId: session.patient?.id ?? null,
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
    screeningsStats: { total: 0, upToDate: 0, dueSoon: 0, overdue: 0, completionRate: 100, cardiovascularScreenings: [], cancerScreenings: [] },
    reportsCount: 0,
    appointmentsCount: 0,
    createPost,
    reactToPost,
    reloadFeed,
  };
}
