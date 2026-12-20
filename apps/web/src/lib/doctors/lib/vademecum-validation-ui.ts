import { ApiError } from '@/lib/api-client'
import type {
  PeerEventType,
  ValidationVerdict,
} from '@/lib/doctors/services/vademecum-validation.service'

export type VademecumUiLocale = 'es' | 'pt'

export type VademecumUiErrorKind =
  | 'verification_required'
  | 'service_unavailable'
  | 'unauthenticated'
  | 'error'

export interface VademecumUiErrorResolution {
  kind: VademecumUiErrorKind
  message: string
  shouldReport: boolean
  status: number | null
  technicalCode: string | null
}

export interface VademecumValidationCopy {
  dateLocale: 'es-AR' | 'pt-BR'
  pageMetaTitle: string
  pageMetaDescription: string
  portalTitle: string
  portalDescription: string
  fallbackError: string
  retryLabel: string
  serviceUnavailableTitle: string
  serviceUnavailableHint: string
  verificationRequiredTitle: string
  verificationRequiredBody: string
  verificationRequiredCta: string
  kpis: {
    validatedTitle: string
    publishedCoverageSuffix: string
    activeValidatorsTitle: string
    activeValidatorsSubtitle: string
    withDisagreementTitle: string
    withDisagreementSubtitle: string
    featuredPerInteractionTitle: string
    featuredPerInteractionSubtitle: string
  }
  metrics: {
    title: string
    ruleDescription: (maxVisibilityPoints: number, maxDispatchPct: string) => string
    livePresenceActive: string
    livePresenceInactive: string
    myVisibilityBoostTitle: string
    myVisibilityBoostMeta: (activeCount: number, criticalCount: number) => string
    myDispatchBoostTitle: string
    avgDurationPrefix: string
    denseConsensusTitle: string
    globalAvgPrefix: string
    controlSignalsTitle: string
    controlSignalsValues: (abuseCount: number, revertedCount: number) => string
    disputesRegisteredSuffix: string
  }
  filters: {
    searchPlaceholder: string
    severityAriaLabel: string
    allSeverities: string
    severityContraindicated: string
    severityMajor: string
    severityModerate: string
    severityMinor: string
    targetTypeAriaLabel: string
    allTypes: string
    typeDrugToDrug: string
    typeDrugToFamily: string
    onlyUnvalidatedLabel: string
  }
  queue: {
    loading: string
    empty: string
    validatedByMeBadge: string
    familyTag: string
    defaultFamilyName: string
    defaultDrugName: string
    validationsCountLabel: (count: number) => string
    featuredSlotsFreeLabel: (count: number) => string
    sourceFooter: (chapterId: string, pages: string) => string
    breakdownLabel: (correct: number, nuance: number, incorrect: number) => string
    showingRange: (start: number, end: number, total: number) => string
    previousPage: string
    nextPage: string
  }
  drawer: {
    dialogAriaLabel: string
    defaultTitle: string
    closeAriaLabel: string
    loadingDetail: string
    typeDrugToFamily: string
    typeDrugToDrug: string
    clinicalConsequenceLabel: string
    immediateActionLabel: string
    monitoringLabel: string
    mechanismLabel: string
    sourcePrefix: string
    consensusActiveLabel: string
    consensusCorrectLabel: string
    consensusNuanceLabel: string
    consensusIncorrectLabel: string
    updateValidationTitle: string
    registerValidationTitle: string
    featuredSummary: (limit: number, remaining: number) => string
    lockedNoticePrefix: string
    lockedNoticeSuffix: string
    verdictOptions: Array<{
      value: ValidationVerdict
      label: string
      description: string
    }>
    nuanceLabel: string
    nuancePlaceholder: string
    publicAttributionNotice: string
    publicAttributionProfileLink: string
    immediateRuleNote: string
    saveButton: string
    abuseFlagSavedNotice: string
    validationSavedNotice: string
    peerValidationsTitle: (count: number) => string
    noPeerValidations: string
    verifiedDoctorFallback: string
    abuseSignalBadge: string
    revisionPrefix: string
    consensusOnlyBadge: string
    disputeModerateButton: string
    moderationFormTitle: string
    cancelButton: string
    moderationReasonPlaceholder: string
    submitEventButton: string
    peerEventOptions: Array<{
      value: PeerEventType
      label: string
      adminOnly?: boolean
    }>
    eventStateChangedNotice: (statusLabel: string) => string
    eventQuorumNotice: (quorumCount: number, quorumRequired: number) => string
    historyTitle: (count: number) => string
    noHistory: string
    historyRevisionPrefix: string
  }
  errors: {
    serviceUnavailable: string
    unauthenticated: string
    doctorVerificationRequired: string
    validationLocked: string
    cannotModerateOwn: string
    adminEditorRequired: string
    forbiddenFallback: string
    validationNotFound: string
    interactionNotFound: string
    notFoundFallback: string
    validationConflict: string
    interactionNotPublished: string
    invalidVerdict: string
    nuanceCommentTooLong: string
    invalidReviewDuration: string
    peerReasonInvalidLength: string
    invalidPeerEventType: string
    invalidSeverityFilter: string
    invalidTargetTypeFilter: string
    invalidInteractionId: string
    invalidValidationId: string
    invalidRequest: string
    unexpected: string
  }
}

const ES_COPY: VademecumValidationCopy = {
  dateLocale: 'es-AR',
  pageMetaTitle: 'Vademécum — Validación entre pares | Portal Médico | AutaMedica',
  pageMetaDescription:
    'Cola priorizada de interacciones publicadas (Goodman & Gilman 14e) para validación abierta entre médicos verificados.',
  portalTitle: 'Vademécum clínico',
  portalDescription:
    'Validación entre pares sobre interacciones publicadas (Goodman & Gilman 14e).',
  fallbackError: 'No se pudo cargar la validación del vademécum. Reintentá.',
  retryLabel: 'Reintentar',
  serviceUnavailableTitle: 'Validación no disponible ahora',
  serviceUnavailableHint: 'Reintentá en unos minutos.',
  verificationRequiredTitle: 'Matrícula verificada requerida',
  verificationRequiredBody:
    'Necesitás matrícula activa y verificada (SISA o CFM) para validar interacciones.',
  verificationRequiredCta: 'Revisar perfil y matrícula',
  kpis: {
    validatedTitle: 'Interacciones validadas',
    publishedCoverageSuffix: '% publicada',
    activeValidatorsTitle: 'Validadores activos',
    activeValidatorsSubtitle: 'Revisión abierta entre pares',
    withDisagreementTitle: 'Con matiz o desacuerdo',
    withDisagreementSubtitle: 'Visible en consenso',
    featuredPerInteractionTitle: 'Destacados por ficha',
    featuredPerInteractionSubtitle: 'Sin cupo para consenso',
  },
  metrics: {
    title: 'Reconocimiento y guardia',
    ruleDescription: (maxVisibilityPoints, maxDispatchPct) =>
      `Presencia viva manda (guardia activa + heartbeat ≤ 120s). Tope de boost: +${maxVisibilityPoints} pts / +${maxDispatchPct}% en guardia. Revertidas o con abuso: 0.`,
    livePresenceActive: 'Presencia activa',
    livePresenceInactive: 'Sin presencia en guardia',
    myVisibilityBoostTitle: 'Mi boost visibilidad',
    myVisibilityBoostMeta: (activeCount, criticalCount) =>
      `${activeCount} activas · ${criticalCount} críticas`,
    myDispatchBoostTitle: 'Mi boost guardia',
    avgDurationPrefix: 'Media:',
    denseConsensusTitle: 'Consenso denso (≥ 3)',
    globalAvgPrefix: 'Global:',
    controlSignalsTitle: 'Señales de control',
    controlSignalsValues: (abuseCount, revertedCount) =>
      `${abuseCount} abuso · ${revertedCount} rev.`,
    disputesRegisteredSuffix: 'disputas',
  },
  filters: {
    searchPlaceholder: 'Buscar fármaco, familia o ID (ej.: etanol, warfarina)...',
    severityAriaLabel: 'Filtrar por severidad',
    allSeverities: 'Todas',
    severityContraindicated: 'Contraindicadas',
    severityMajor: 'Mayores',
    severityModerate: 'Moderadas',
    severityMinor: 'Menores',
    targetTypeAriaLabel: 'Filtrar por tipo',
    allTypes: 'Todos',
    typeDrugToDrug: 'Fármaco ↔ Fármaco',
    typeDrugToFamily: 'Fármaco ↔ Familia',
    onlyUnvalidatedLabel: 'Solo sin mi validación',
  },
  queue: {
    loading: 'Cargando interacciones…',
    empty: 'Sin interacciones para estos filtros.',
    validatedByMeBadge: 'Validada por vos',
    familyTag: '(familia)',
    defaultFamilyName: 'Familia',
    defaultDrugName: 'Fármaco',
    validationsCountLabel: (count) => `${count} validaciones`,
    featuredSlotsFreeLabel: (count) => `${count} cupos libres`,
    sourceFooter: (chapterId, pages) => `${chapterId} · ${pages} · Goodman & Gilman 14e`,
    breakdownLabel: (correct, nuance, incorrect) =>
      `Correcta: ${correct} · Matiz: ${nuance} · Incorrecta: ${incorrect}`,
    showingRange: (start, end, total) => `${start}–${end} de ${total}`,
    previousPage: 'Anterior',
    nextPage: 'Siguiente',
  },
  drawer: {
    dialogAriaLabel: 'Detalle y validación de interacción',
    defaultTitle: 'Revisar interacción',
    closeAriaLabel: 'Cerrar panel',
    loadingDetail: 'Cargando detalle…',
    typeDrugToFamily: 'Fármaco ↔ Familia',
    typeDrugToDrug: 'Fármaco ↔ Fármaco',
    clinicalConsequenceLabel: 'Consecuencia clínica',
    immediateActionLabel: 'Acción inmediata',
    monitoringLabel: 'Monitoreo',
    mechanismLabel: 'Mecanismo',
    sourcePrefix: 'Fuente:',
    consensusActiveLabel: 'Consenso',
    consensusCorrectLabel: 'Correcta',
    consensusNuanceLabel: 'Con matiz',
    consensusIncorrectLabel: 'Incorrecta',
    updateValidationTitle: 'Actualizar validación',
    registerValidationTitle: 'Registrar validación',
    featuredSummary: (limit, remaining) => `Top ${limit} · ${remaining} cupos libres`,
    lockedNoticePrefix: 'Estado:',
    lockedNoticeSuffix: 'Solo quórum de pares o edición pueden restaurarla.',
    verdictOptions: [
      {
        value: 'correct',
        label: 'Correcta',
        description: 'Contenido, severidad y conducta acordes a la evidencia.',
      },
      {
        value: 'correct_with_nuance',
        label: 'Correcta con matiz',
        description: 'Esencialmente correcta, con aclaración clínica.',
      },
      {
        value: 'incorrect',
        label: 'Incorrecta',
        description: 'Error o desacuerdo clínico visible.',
      },
    ],
    nuanceLabel: 'Matiz o nota clínica (opcional, máx. 2000 caracteres)',
    nuancePlaceholder: 'Ej.: ajustar monitoreo según función renal o alimentos.',
    publicAttributionNotice:
      'Al validar, tu nombre, matrícula y foto quedan públicos en la ficha y en tu perfil. Podés desactivarlo cuando quieras en',
    publicAttributionProfileLink: 'tu perfil profesional',
    immediateRuleNote: 'Se aplica al guardar y queda en el historial.',
    saveButton: 'Guardar validación',
    abuseFlagSavedNotice: 'Guardada en historial; excluida del consenso hasta revisión.',
    validationSavedNotice: 'Validación guardada.',
    peerValidationsTitle: (count) => `Validaciones de pares (${count})`,
    noPeerValidations: 'Sin validaciones registradas.',
    verifiedDoctorFallback: 'Médico verificado',
    abuseSignalBadge: 'Señal abuso',
    revisionPrefix: 'Rev.',
    consensusOnlyBadge: '· solo consenso',
    disputeModerateButton: 'Disputar / moderar',
    moderationFormTitle: 'Evento entre pares',
    cancelButton: 'Cancelar',
    moderationReasonPlaceholder: 'Motivo clínico o de abuso (mín. 10 caracteres).',
    submitEventButton: 'Registrar evento',
    peerEventOptions: [
      { value: 'peer_dispute', label: 'Disputar con comentario' },
      { value: 'peer_revert', label: 'Votar reversión' },
      { value: 'peer_restore', label: 'Votar restauración' },
      { value: 'abuse_flag', label: 'Marcar abuso' },
      { value: 'editor_revert', label: 'Reversión editorial (admin)', adminOnly: true },
      { value: 'editor_restore', label: 'Restauración editorial (admin)', adminOnly: true },
      { value: 'abuse_clear', label: 'Limpiar abuso (admin)', adminOnly: true },
    ],
    eventStateChangedNotice: (statusLabel) => `Estado actualizado: ${statusLabel}.`,
    eventQuorumNotice: (quorumCount, quorumRequired) =>
      `Registrado (${quorumCount}/${quorumRequired} quórum).`,
    historyTitle: (count) => `Historial (${count})`,
    noHistory: 'Sin movimientos previos.',
    historyRevisionPrefix: 'Rev.',
  },
  errors: {
    serviceUnavailable: 'Validación temporalmente no disponible. Reintentá más tarde.',
    unauthenticated: 'Sesión vencida. Iniciá sesión para continuar.',
    doctorVerificationRequired:
      'Solo médicos con matrícula verificada y activa pueden validar o moderar.',
    validationLocked:
      'Validación revertida o en revisión entre pares. No se puede reabrir desde acá.',
    cannotModerateOwn: 'No podés moderar tu propia validación.',
    adminEditorRequired: 'Esta acción requiere rol administrador.',
    forbiddenFallback: 'Sin permisos para esta acción.',
    validationNotFound: 'Validación no encontrada.',
    interactionNotFound: 'Interacción no encontrada.',
    notFoundFallback: 'Recurso no encontrado.',
    validationConflict: 'Conflicto al guardar. Reintentá en unos segundos.',
    interactionNotPublished: 'Interacción aún no publicada para validación.',
    invalidVerdict: 'Elegí un veredicto válido.',
    nuanceCommentTooLong: 'Máximo 2000 caracteres.',
    invalidReviewDuration: 'Tiempo de revisión inválido; reintentá guardar.',
    peerReasonInvalidLength: 'El motivo debe tener entre 10 y 2000 caracteres.',
    invalidPeerEventType: 'Acción de moderación inválida.',
    invalidSeverityFilter: 'Filtro de severidad inválido.',
    invalidTargetTypeFilter: 'Filtro de tipo inválido.',
    invalidInteractionId: 'ID de interacción inválido.',
    invalidValidationId: 'ID de validación inválido.',
    invalidRequest: 'Revisá los datos e intentá de nuevo.',
    unexpected: 'Error inesperado en vademécum. Reintentá en unos minutos.',
  },
}

const PT_COPY: VademecumValidationCopy = {
  dateLocale: 'pt-BR',
  pageMetaTitle: 'Vademécum — Validação entre pares | Portal Médico | AutaMedica',
  pageMetaDescription:
    'Fila priorizada de interações publicadas (Goodman & Gilman 14e) para validação aberta entre médicos verificados.',
  portalTitle: 'Vademécum clínico',
  portalDescription:
    'Validação entre pares sobre interações publicadas (Goodman & Gilman 14e).',
  fallbackError: 'Não foi possível carregar a validação do vademécum. Tente novamente.',
  retryLabel: 'Tentar novamente',
  serviceUnavailableTitle: 'Validação indisponível agora',
  serviceUnavailableHint: 'Tente novamente em alguns minutos.',
  verificationRequiredTitle: 'Registro verificado obrigatório',
  verificationRequiredBody:
    'Você precisa de registro ativo e verificado (CRM/CFM ou SISA) para validar interações.',
  verificationRequiredCta: 'Revisar perfil e registro',
  kpis: {
    validatedTitle: 'Interações validadas',
    publishedCoverageSuffix: '% publicada',
    activeValidatorsTitle: 'Validadores ativos',
    activeValidatorsSubtitle: 'Revisão aberta entre pares',
    withDisagreementTitle: 'Com ressalva ou divergência',
    withDisagreementSubtitle: 'Visível no consenso',
    featuredPerInteractionTitle: 'Destaques por ficha',
    featuredPerInteractionSubtitle: 'Sem limite para consenso',
  },
  metrics: {
    title: 'Reconhecimento e plantão',
    ruleDescription: (maxVisibilityPoints, maxDispatchPct) =>
      `Presença ao vivo prevalece (plantão ativo + heartbeat ≤ 120s). Teto de bônus: +${maxVisibilityPoints} pts / +${maxDispatchPct}% no plantão. Revertidas ou com abuso: 0.`,
    livePresenceActive: 'Presença ativa',
    livePresenceInactive: 'Sem presença no plantão',
    myVisibilityBoostTitle: 'Meu bônus visibilidade',
    myVisibilityBoostMeta: (activeCount, criticalCount) =>
      `${activeCount} ativas · ${criticalCount} críticas`,
    myDispatchBoostTitle: 'Meu bônus plantão',
    avgDurationPrefix: 'Média:',
    denseConsensusTitle: 'Consenso denso (≥ 3)',
    globalAvgPrefix: 'Global:',
    controlSignalsTitle: 'Sinais de controle',
    controlSignalsValues: (abuseCount, revertedCount) =>
      `${abuseCount} abuso · ${revertedCount} rev.`,
    disputesRegisteredSuffix: 'contestações',
  },
  filters: {
    searchPlaceholder: 'Buscar fármaco, classe terapêutica ou ID (ex.: etanol, varfarina)...',
    severityAriaLabel: 'Filtrar por gravidade',
    allSeverities: 'Todas',
    severityContraindicated: 'Contraindicadas',
    severityMajor: 'Graves',
    severityModerate: 'Moderadas',
    severityMinor: 'Leves',
    targetTypeAriaLabel: 'Filtrar por tipo',
    allTypes: 'Todos',
    typeDrugToDrug: 'Fármaco ↔ Fármaco',
    typeDrugToFamily: 'Fármaco ↔ Classe terapêutica',
    onlyUnvalidatedLabel: 'Apenas sem minha validação',
  },
  queue: {
    loading: 'Carregando interações…',
    empty: 'Sem interações para esses filtros.',
    validatedByMeBadge: 'Validada por você',
    familyTag: '(classe terapêutica)',
    defaultFamilyName: 'Classe terapêutica',
    defaultDrugName: 'Fármaco',
    validationsCountLabel: (count) => `${count} validações`,
    featuredSlotsFreeLabel: (count) => `${count} vagas livres`,
    sourceFooter: (chapterId, pages) => `${chapterId} · ${pages} · Goodman & Gilman 14e`,
    breakdownLabel: (correct, nuance, incorrect) =>
      `Correta: ${correct} · Ressalva: ${nuance} · Incorreta: ${incorrect}`,
    showingRange: (start, end, total) => `${start}–${end} de ${total}`,
    previousPage: 'Anterior',
    nextPage: 'Próxima',
  },
  drawer: {
    dialogAriaLabel: 'Detalhes e validação da interação',
    defaultTitle: 'Revisar interação',
    closeAriaLabel: 'Fechar painel',
    loadingDetail: 'Carregando detalhes…',
    typeDrugToFamily: 'Fármaco ↔ Classe terapêutica',
    typeDrugToDrug: 'Fármaco ↔ Fármaco',
    clinicalConsequenceLabel: 'Consequência clínica',
    immediateActionLabel: 'Conduta imediata',
    monitoringLabel: 'Monitoramento',
    mechanismLabel: 'Mecanismo',
    sourcePrefix: 'Fonte:',
    consensusActiveLabel: 'Consenso',
    consensusCorrectLabel: 'Correta',
    consensusNuanceLabel: 'Com ressalva',
    consensusIncorrectLabel: 'Incorreta',
    updateValidationTitle: 'Atualizar validação',
    registerValidationTitle: 'Registrar validação',
    featuredSummary: (limit, remaining) => `Top ${limit} · ${remaining} vagas livres`,
    lockedNoticePrefix: 'Status:',
    lockedNoticeSuffix: 'Apenas quórum de pares ou edição podem restaurá-la.',
    verdictOptions: [
      {
        value: 'correct',
        label: 'Correta',
        description: 'Conteúdo, gravidade e conduta conforme a evidência.',
      },
      {
        value: 'correct_with_nuance',
        label: 'Correta com ressalva',
        description: 'Essencialmente correta, com esclarecimento clínico.',
      },
      {
        value: 'incorrect',
        label: 'Incorreta',
        description: 'Erro ou divergência clínica visível.',
      },
    ],
    nuanceLabel: 'Ressalva ou nota clínica (opcional, máx. 2000 caracteres)',
    nuancePlaceholder: 'Ex.: ajustar monitoramento conforme função renal ou alimentos.',
    publicAttributionNotice:
      'Ao validar, seu nome, CRM e foto ficam públicos na ficha e no seu perfil. Você pode desativar quando quiser no',
    publicAttributionProfileLink: 'seu perfil profissional',
    immediateRuleNote: 'Aplica ao salvar e fica no histórico.',
    saveButton: 'Salvar validação',
    abuseFlagSavedNotice: 'Salva no histórico; excluída do consenso até revisão.',
    validationSavedNotice: 'Validação salva.',
    peerValidationsTitle: (count) => `Validações de pares (${count})`,
    noPeerValidations: 'Sem validações registradas.',
    verifiedDoctorFallback: 'Médico verificado',
    abuseSignalBadge: 'Sinal de abuso',
    revisionPrefix: 'Rev.',
    consensusOnlyBadge: '· apenas consenso',
    disputeModerateButton: 'Contestar / moderar',
    moderationFormTitle: 'Evento entre pares',
    cancelButton: 'Cancelar',
    moderationReasonPlaceholder: 'Motivo clínico ou de abuso (mín. 10 caracteres).',
    submitEventButton: 'Registrar evento',
    peerEventOptions: [
      { value: 'peer_dispute', label: 'Contestar com comentário' },
      { value: 'peer_revert', label: 'Votar reversão' },
      { value: 'peer_restore', label: 'Votar restauração' },
      { value: 'abuse_flag', label: 'Marcar abuso' },
      { value: 'editor_revert', label: 'Reversão editorial (admin)', adminOnly: true },
      { value: 'editor_restore', label: 'Restauração editorial (admin)', adminOnly: true },
      { value: 'abuse_clear', label: 'Remover abuso (admin)', adminOnly: true },
    ],
    eventStateChangedNotice: (statusLabel) => `Status atualizado: ${statusLabel}.`,
    eventQuorumNotice: (quorumCount, quorumRequired) =>
      `Registrado (${quorumCount}/${quorumRequired} quórum).`,
    historyTitle: (count) => `Histórico (${count})`,
    noHistory: 'Sem movimentações anteriores.',
    historyRevisionPrefix: 'Rev.',
  },
  errors: {
    serviceUnavailable: 'Validação temporariamente indisponível. Tente mais tarde.',
    unauthenticated: 'Sessão expirada. Faça login para continuar.',
    doctorVerificationRequired:
      'Apenas médicos com registro ativo e verificado podem validar ou moderar.',
    validationLocked:
      'Validação revertida ou em revisão entre pares. Não pode ser reaberta aqui.',
    cannotModerateOwn: 'Você não pode moderar sua própria validação.',
    adminEditorRequired: 'Esta ação exige perfil administrador.',
    forbiddenFallback: 'Sem permissão para esta ação.',
    validationNotFound: 'Validação não encontrada.',
    interactionNotFound: 'Interação não encontrada.',
    notFoundFallback: 'Recurso não encontrado.',
    validationConflict: 'Conflito ao salvar. Tente em alguns segundos.',
    interactionNotPublished: 'Interação ainda não publicada para validação.',
    invalidVerdict: 'Selecione um parecer válido.',
    nuanceCommentTooLong: 'Máximo 2000 caracteres.',
    invalidReviewDuration: 'Tempo de revisão inválido; tente salvar novamente.',
    peerReasonInvalidLength: 'O motivo deve ter entre 10 e 2000 caracteres.',
    invalidPeerEventType: 'Ação de moderação inválida.',
    invalidSeverityFilter: 'Filtro de gravidade inválido.',
    invalidTargetTypeFilter: 'Filtro de tipo inválido.',
    invalidInteractionId: 'ID de interação inválido.',
    invalidValidationId: 'ID de validação inválido.',
    invalidRequest: 'Revise os dados e tente novamente.',
    unexpected: 'Erro inesperado no vademécum. Tente em alguns minutos.',
  },
}

const VALIDATION_STATUS_LABELS: Record<VademecumUiLocale, Record<string, string>> = {
  es: {
    active: 'Activa',
    reverted_by_peer: 'Revertida por pares',
    hidden_abuse: 'Oculta por revisión',
  },
  pt: {
    active: 'Ativa',
    reverted_by_peer: 'Revertida por pares',
    hidden_abuse: 'Oculta para revisão',
  },
}

const HISTORY_ACTION_LABELS: Record<VademecumUiLocale, Record<string, string>> = {
  es: {
    created: 'Validación registrada',
    updated: 'Validación actualizada',
    peer_disputed: 'Disputada por pares',
    peer_reverted: 'Revertida por pares',
    peer_restored: 'Restaurada por pares',
    abuse_flagged: 'Señal de abuso registrada',
    abuse_cleared: 'Señal de abuso retirada',
    editor_reverted: 'Revertida por edición',
    editor_restored: 'Restaurada por edición',
  },
  pt: {
    created: 'Validação registrada',
    updated: 'Validação atualizada',
    peer_disputed: 'Contestada por pares',
    peer_reverted: 'Revertida por pares',
    peer_restored: 'Restaurada por pares',
    abuse_flagged: 'Sinal de abuso registrado',
    abuse_cleared: 'Sinal de abuso removido',
    editor_reverted: 'Revertida pela equipe editorial',
    editor_restored: 'Restaurada pela equipe editorial',
  },
}

export function resolveVademecumLocale(locale?: string | null): VademecumUiLocale {
  if (typeof locale === 'string' && locale.trim()) {
    return locale.trim().toLowerCase().startsWith('pt') ? 'pt' : 'es'
  }
  if (typeof document !== 'undefined') {
    const docLang = document.documentElement?.lang?.trim().toLowerCase() ?? ''
    if (docLang.startsWith('pt')) {
      return 'pt'
    }
  }
  return 'es'
}

export function getVademecumValidationCopy(locale: VademecumUiLocale): VademecumValidationCopy {
  return locale === 'pt' ? PT_COPY : ES_COPY
}

export function formatSeverityBadge(
  tier: string,
  locale: VademecumUiLocale,
): { label: string; className: string } {
  const isPt = locale === 'pt'
  if (tier === 'contraindicated') {
    return { label: 'Contraindicada', className: 'border-red-200 bg-red-50 text-red-700' }
  }
  if (tier === 'major_action_required') {
    return { label: isPt ? 'Grave' : 'Mayor', className: 'border-red-300 bg-white text-red-700' }
  }
  if (tier === 'moderate_monitor') {
    return { label: 'Moderada', className: 'border-sky-200 bg-sky-50 text-[#0284C7]' }
  }
  return { label: isPt ? 'Leve' : 'Menor', className: 'border-slate-200 bg-slate-100 text-slate-700' }
}

export function formatVerdictLabel(
  verdict: string | null | undefined,
  locale: VademecumUiLocale,
): string {
  const isPt = locale === 'pt'
  if (verdict === 'correct') return isPt ? 'Correta' : 'Correcta'
  if (verdict === 'correct_with_nuance') return isPt ? 'Correta com ressalva' : 'Correcta con matiz'
  if (verdict === 'incorrect') return isPt ? 'Incorreta' : 'Incorrecta'
  return isPt ? 'Sem parecer' : 'Sin veredicto'
}

function lookupMappedLabel(
  map: Record<string, string>,
  key: string | null | undefined,
  fallback: string,
): string {
  if (key && Object.prototype.hasOwnProperty.call(map, key)) {
    return map[key] ?? fallback
  }
  return fallback
}

export function formatValidationStatusLabel(
  status: string | null | undefined,
  locale: VademecumUiLocale,
): string {
  return lookupMappedLabel(
    VALIDATION_STATUS_LABELS[locale],
    status,
    locale === 'pt' ? 'Em revisão' : 'En revisión',
  )
}

export function formatHistoryActionLabel(
  action: string | null | undefined,
  locale: VademecumUiLocale,
): string {
  return lookupMappedLabel(
    HISTORY_ACTION_LABELS[locale],
    action,
    locale === 'pt' ? 'Movimentação registrada' : 'Movimiento registrado',
  )
}

export function formatValidationDate(
  value: string | null | undefined,
  locale: VademecumUiLocale,
): string {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '—'
  return parsed.toLocaleString(getVademecumValidationCopy(locale).dateLocale, {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

export function resolveVademecumValidationUiError(
  error: unknown,
  locale: VademecumUiLocale,
): VademecumUiErrorResolution {
  const copy = getVademecumValidationCopy(locale)

  if (!(error instanceof ApiError)) {
    return {
      kind: 'error',
      message: copy.errors.unexpected,
      shouldReport: true,
      status: null,
      technicalCode: error instanceof Error ? error.name : 'unknown_error',
    }
  }

  const status = error.status
  const errorCode = error.code ?? null
  const rawMessage = error.message.trim()
  const technicalCode = errorCode ?? (rawMessage || `HTTP_${status}`)

  if (status === 403 && rawMessage === 'doctor_verification_required') {
    return {
      kind: 'verification_required',
      message: copy.errors.doctorVerificationRequired,
      shouldReport: false,
      status,
      technicalCode,
    }
  }

  if (
    status === 503
    || errorCode === 'SERVICE_UNAVAILABLE'
    || rawMessage === 'vademecum_validation_unavailable'
  ) {
    return {
      kind: 'service_unavailable',
      message: copy.errors.serviceUnavailable,
      shouldReport: true,
      status,
      technicalCode,
    }
  }

  if (status === 401 || errorCode === 'UNAUTHENTICATED') {
    return {
      kind: 'unauthenticated',
      message: copy.errors.unauthenticated,
      shouldReport: false,
      status,
      technicalCode,
    }
  }

  if (status === 403 || errorCode === 'FORBIDDEN') {
    const forbiddenMessages: Record<string, string> = {
      validation_locked_pending_peer_review: copy.errors.validationLocked,
      cannot_moderate_own_validation: copy.errors.cannotModerateOwn,
      admin_editor_role_required: copy.errors.adminEditorRequired,
      doctor_verification_required: copy.errors.doctorVerificationRequired,
    }
    return {
      kind: 'error',
      message: lookupMappedLabel(forbiddenMessages, rawMessage, copy.errors.forbiddenFallback),
      shouldReport: false,
      status,
      technicalCode,
    }
  }

  if (status === 404 || errorCode === 'NOT_FOUND') {
    const notFoundMessages: Record<string, string> = {
      validation_not_found: copy.errors.validationNotFound,
      interaction_not_found: copy.errors.interactionNotFound,
    }
    return {
      kind: 'error',
      message: lookupMappedLabel(notFoundMessages, rawMessage, copy.errors.notFoundFallback),
      shouldReport: false,
      status,
      technicalCode,
    }
  }

  if (status === 409 || errorCode === 'CONFLICT') {
    return {
      kind: 'error',
      message: copy.errors.validationConflict,
      shouldReport: false,
      status,
      technicalCode,
    }
  }

  if (status === 400 || errorCode === 'VALIDATION') {
    const badRequestMessages: Record<string, string> = {
      interaction_not_published: copy.errors.interactionNotPublished,
      invalid_verdict: copy.errors.invalidVerdict,
      nuance_comment_too_long: copy.errors.nuanceCommentTooLong,
      invalid_review_duration_ms: copy.errors.invalidReviewDuration,
      peer_event_reason_invalid_length: copy.errors.peerReasonInvalidLength,
      invalid_peer_event_type: copy.errors.invalidPeerEventType,
      invalid_severity_filter: copy.errors.invalidSeverityFilter,
      invalid_target_type_filter: copy.errors.invalidTargetTypeFilter,
      invalid_interaction_id: copy.errors.invalidInteractionId,
      invalid_validation_id: copy.errors.invalidValidationId,
    }
    return {
      kind: 'error',
      message: lookupMappedLabel(badRequestMessages, rawMessage, copy.errors.invalidRequest),
      shouldReport: false,
      status,
      technicalCode,
    }
  }

  return {
    kind: 'error',
    message: copy.errors.unexpected,
    shouldReport: true,
    status,
    technicalCode,
  }
}
