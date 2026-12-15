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
    'Validación abierta entre pares verificados sobre interacciones publicadas (fuente Goodman & Gilman 14e).',
  fallbackError: 'No pudimos mostrar el módulo de validación del vademécum. Reintentá en unos instantes.',
  retryLabel: 'Reintentar',
  serviceUnavailableTitle: 'Validación entre pares disponible pronto',
  serviceUnavailableHint:
    'Podés volver a intentar en unos minutos mientras terminamos de habilitar el servicio.',
  verificationRequiredTitle: 'Matrícula verificada requerida',
  verificationRequiredBody:
    'Para validar interacciones del vademécum entre pares necesitás contar con matrícula activa y verificada (MN/MP validada en SISA o CRM validado en CFM).',
  verificationRequiredCta: 'Revisar mi perfil y matrícula',
  kpis: {
    validatedTitle: 'Interacciones validadas',
    publishedCoverageSuffix: '% de cobertura publicada',
    activeValidatorsTitle: 'Validadores activos',
    activeValidatorsSubtitle: 'Modelo Wikipedia sin aprobador central',
    withDisagreementTitle: 'Con matiz o desacuerdo',
    withDisagreementSubtitle: 'El desacuerdo permanece visible',
    featuredPerInteractionTitle: 'Destacados por interacción',
    featuredPerInteractionSubtitle: 'Validación abierta sin cupo para consenso',
  },
  metrics: {
    title: 'Reconocimiento interno y guardia (regla pública)',
    ruleDescription: (maxVisibilityPoints, maxDispatchPct) =>
      `La presencia viva (guardia activa + heartbeat ≤ 120s) siempre manda: validar nunca asigna ofertas a médicos ausentes y el boost está explícitamente topeado (+${maxVisibilityPoints} pts en ranking interno / +${maxDispatchPct}% en fila de guardia) para no deformar la distribución. Las validaciones revertidas o marcadas por abuso aportan 0.`,
    livePresenceActive: 'Presencia viva activa',
    livePresenceInactive: 'Sin presencia viva en guardia',
    myVisibilityBoostTitle: 'Mi boost visibilidad',
    myVisibilityBoostMeta: (activeCount, criticalCount) =>
      `${activeCount} activas · ${criticalCount} críticas`,
    myDispatchBoostTitle: 'Mi boost guardia',
    avgDurationPrefix: 'Tiempo medio:',
    denseConsensusTitle: 'Consenso denso (≥ 3)',
    globalAvgPrefix: 'Promedio global:',
    controlSignalsTitle: 'Señales de control',
    controlSignalsValues: (abuseCount, revertedCount) =>
      `${abuseCount} abuso · ${revertedCount} rev.`,
    disputesRegisteredSuffix: 'disputas registradas',
  },
  filters: {
    searchPlaceholder: 'Buscar fármaco, familia o ID (ej.: etanol, warfarina)...',
    severityAriaLabel: 'Filtrar por severidad',
    allSeverities: 'Todas las severidades',
    severityContraindicated: 'Contraindicadas',
    severityMajor: 'Mayores',
    severityModerate: 'Moderadas',
    severityMinor: 'Menores',
    targetTypeAriaLabel: 'Filtrar por tipo',
    allTypes: 'Fármaco y familia',
    typeDrugToDrug: 'Fármaco ↔ Fármaco',
    typeDrugToFamily: 'Fármaco ↔ Familia',
    onlyUnvalidatedLabel: 'Mostrar solo interacciones sin mi validación',
  },
  queue: {
    loading: 'Cargando interacciones publicadas…',
    empty: 'No se encontraron interacciones publicadas con estos filtros.',
    validatedByMeBadge: 'Validada por vos',
    familyTag: '(familia)',
    defaultFamilyName: 'Familia',
    defaultDrugName: 'Fármaco',
    validationsCountLabel: (count) => `${count} validaciones`,
    featuredSlotsFreeLabel: (count) => `${count} cupos destacados libres`,
    sourceFooter: (chapterId, pages) => `${chapterId} · ${pages} · Goodman & Gilman 14e`,
    breakdownLabel: (correct, nuance, incorrect) =>
      `Correcta: ${correct} · Matiz: ${nuance} · Incorrecta: ${incorrect}`,
    showingRange: (start, end, total) => `Mostrando ${start}–${end} de ${total}`,
    previousPage: 'Anterior',
    nextPage: 'Siguiente',
  },
  drawer: {
    dialogAriaLabel: 'Detalle y validación de interacción',
    defaultTitle: 'Revisar interacción',
    closeAriaLabel: 'Cerrar panel',
    loadingDetail: 'Cargando detalle clínico e historial…',
    typeDrugToFamily: 'Fármaco ↔ Familia',
    typeDrugToDrug: 'Fármaco ↔ Fármaco',
    clinicalConsequenceLabel: 'Consecuencia clínica',
    immediateActionLabel: 'Acción inmediata',
    monitoringLabel: 'Monitoreo',
    mechanismLabel: 'Mecanismo',
    sourcePrefix: 'Fuente:',
    consensusActiveLabel: 'Consenso activo',
    consensusCorrectLabel: 'Correcta',
    consensusNuanceLabel: 'Con matiz',
    consensusIncorrectLabel: 'Incorrecta',
    updateValidationTitle: 'Actualizar tu validación',
    registerValidationTitle: 'Registrar tu validación',
    featuredSummary: (limit, remaining) =>
      `Top ${limit} destacados · ${remaining} cupos libres`,
    lockedNoticePrefix: 'Estado actual:',
    lockedNoticeSuffix:
      'Solo otros pares (por quórum) o intervención editorial pueden restaurar esta validación.',
    verdictOptions: [
      {
        value: 'correct',
        label: 'Correcta',
        description: 'El contenido, severidad y conducta coinciden con la evidencia.',
      },
      {
        value: 'correct_with_nuance',
        label: 'Correcta con matiz',
        description: 'Correcta en lo esencial, con aclaración clínica útil.',
      },
      {
        value: 'incorrect',
        label: 'Incorrecta',
        description: 'Presenta un error o desacuerdo clínico que debe quedar visible.',
      },
    ],
    nuanceLabel: 'Matiz o nota clínica (opcional, máx. 2000 caracteres)',
    nuancePlaceholder: 'Ej.: ajustar monitoreo según función renal, interacción con alimentos, etc.',
    immediateRuleNote: 'Vale al guardarse (sin aprobación central). Cada cambio queda en el historial.',
    saveButton: 'Guardar validación',
    abuseFlagSavedNotice:
      'Validación guardada en historial con señal automática anti-abuso: queda excluida del consenso hasta revisión entre pares.',
    validationSavedNotice: 'Validación guardada y aplicada inmediatamente al consenso.',
    peerValidationsTitle: (count) => `Validaciones de pares (${count})`,
    noPeerValidations: 'Todavía no hay validaciones registradas para esta interacción.',
    verifiedDoctorFallback: 'Médico verificado',
    abuseSignalBadge: 'Señal abuso',
    revisionPrefix: 'Rev.',
    consensusOnlyBadge: '· solo consenso numérico',
    disputeModerateButton: 'Disputar / moderar',
    moderationFormTitle: 'Registrar evento de pares (no sobrescribe el voto original)',
    cancelButton: 'Cancelar',
    moderationReasonPlaceholder: 'Explicá el motivo clínico o de abuso (mín. 10 caracteres).',
    submitEventButton: 'Registrar evento',
    peerEventOptions: [
      { value: 'peer_dispute', label: 'Disputar con comentario' },
      { value: 'peer_revert', label: 'Votar reversión entre pares' },
      { value: 'peer_restore', label: 'Votar restauración entre pares' },
      { value: 'abuse_flag', label: 'Marcar señal de abuso' },
      { value: 'editor_revert', label: 'Reversión editorial (admin)', adminOnly: true },
      { value: 'editor_restore', label: 'Restauración editorial (admin)', adminOnly: true },
      { value: 'abuse_clear', label: 'Limpiar bandera de abuso (admin)', adminOnly: true },
    ],
    eventStateChangedNotice: (statusLabel) =>
      `Evento registrado. Estado actualizado a: ${statusLabel}.`,
    eventQuorumNotice: (quorumCount, quorumRequired) =>
      `Evento registrado (${quorumCount}/${quorumRequired} votos de quórum).`,
    historyTitle: (count) => `Historial inmutable (${count})`,
    noHistory: 'Sin movimientos previos.',
    historyRevisionPrefix: 'Rev.',
  },
  errors: {
    serviceUnavailable:
      'La validación entre pares del vademécum estará disponible pronto. Estamos completando la activación de esta sección; podés reintentar más tarde.',
    unauthenticated:
      'Tu sesión venció o no está activa. Volvé a iniciar sesión para continuar.',
    doctorVerificationRequired:
      'Solo médicos con matrícula verificada y activa pueden validar o moderar.',
    validationLocked:
      'Tu validación está revertida o marcada para revisión entre pares y no puede reabrirse desde acá.',
    cannotModerateOwn: 'No podés disputar ni revertir tu propia validación.',
    adminEditorRequired: 'Esta acción editorial requiere rol administrador.',
    forbiddenFallback: 'No tenés permisos para realizar esta acción en el vademécum.',
    validationNotFound: 'No encontramos la validación solicitada.',
    interactionNotFound: 'No encontramos la interacción solicitada en el vademécum.',
    notFoundFallback: 'No encontramos el recurso solicitado en el vademécum.',
    validationConflict: 'Se registró un conflicto al guardar la validación. Reintentá en unos segundos.',
    interactionNotPublished: 'Esta interacción todavía no está publicada para validación entre pares.',
    invalidVerdict: 'Elegí un veredicto clínico válido antes de guardar.',
    nuanceCommentTooLong: 'El matiz o nota clínica no puede superar los 2000 caracteres.',
    invalidReviewDuration: 'No pudimos registrar el tiempo de revisión; reintentá guardar.',
    peerReasonInvalidLength: 'El motivo debe tener entre 10 y 2000 caracteres.',
    invalidPeerEventType: 'Seleccioná una acción de moderación entre pares válida.',
    invalidSeverityFilter: 'El filtro de severidad seleccionado no es válido.',
    invalidTargetTypeFilter: 'El filtro de tipo seleccionado no es válido.',
    invalidInteractionId: 'El identificador de la interacción no es válido.',
    invalidValidationId: 'El identificador de la validación no es válido.',
    invalidRequest: 'Revisá los datos ingresados e intentá nuevamente.',
    unexpected:
      'No pudimos completar esta operación en el vademécum en este momento. Ya registramos el inconveniente; reintentá en unos minutos.',
  },
}

const PT_COPY: VademecumValidationCopy = {
  dateLocale: 'pt-BR',
  pageMetaTitle: 'Vademécum — Validação entre pares | Portal Médico | AutaMedica',
  pageMetaDescription:
    'Fila priorizada de interações publicadas (Goodman & Gilman 14e) para validação aberta entre médicos verificados.',
  portalTitle: 'Vademécum clínico',
  portalDescription:
    'Validação aberta entre pares verificados sobre interações publicadas (fonte Goodman & Gilman 14e).',
  fallbackError:
    'Não foi possível exibir o módulo de validação do vademécum. Tente novamente em alguns instantes.',
  retryLabel: 'Tentar novamente',
  serviceUnavailableTitle: 'Validação entre pares disponível em breve',
  serviceUnavailableHint:
    'Você pode tentar novamente em alguns minutos enquanto concluímos a ativação deste serviço.',
  verificationRequiredTitle: 'Registro profissional verificado obrigatório',
  verificationRequiredBody:
    'Para validar interações do vademécum entre pares, você precisa ter registro profissional ativo e verificado (CRM validado no CFM ou matrícula validada no SISA).',
  verificationRequiredCta: 'Revisar meu perfil e registro',
  kpis: {
    validatedTitle: 'Interações validadas',
    publishedCoverageSuffix: '% de cobertura publicada',
    activeValidatorsTitle: 'Validadores ativos',
    activeValidatorsSubtitle: 'Modelo Wikipédia sem aprovador central',
    withDisagreementTitle: 'Com ressalva ou divergência',
    withDisagreementSubtitle: 'A divergência permanece visível',
    featuredPerInteractionTitle: 'Destaques por interação',
    featuredPerInteractionSubtitle: 'Validação aberta sem limite para consenso',
  },
  metrics: {
    title: 'Reconhecimento interno e plantão (regra pública)',
    ruleDescription: (maxVisibilityPoints, maxDispatchPct) =>
      `A presença ao vivo (plantão ativo + heartbeat ≤ 120s) sempre prevalece: validar nunca envia atendimentos para médicos ausentes, e o bônus tem teto explícito (+${maxVisibilityPoints} pts no ranking interno / +${maxDispatchPct}% na fila do plantão) para não distorcer a distribuição. Validações revertidas ou marcadas por abuso contam 0.`,
    livePresenceActive: 'Presença ao vivo ativa',
    livePresenceInactive: 'Sem presença ao vivo no plantão',
    myVisibilityBoostTitle: 'Meu bônus de visibilidade',
    myVisibilityBoostMeta: (activeCount, criticalCount) =>
      `${activeCount} ativas · ${criticalCount} críticas`,
    myDispatchBoostTitle: 'Meu bônus no plantão',
    avgDurationPrefix: 'Tempo médio:',
    denseConsensusTitle: 'Consenso denso (≥ 3)',
    globalAvgPrefix: 'Média global:',
    controlSignalsTitle: 'Sinais de controle',
    controlSignalsValues: (abuseCount, revertedCount) =>
      `${abuseCount} abuso · ${revertedCount} rev.`,
    disputesRegisteredSuffix: 'contestações registradas',
  },
  filters: {
    searchPlaceholder: 'Buscar fármaco, classe terapêutica ou ID (ex.: etanol, varfarina)...',
    severityAriaLabel: 'Filtrar por gravidade',
    allSeverities: 'Todas as gravidades',
    severityContraindicated: 'Contraindicadas',
    severityMajor: 'Graves',
    severityModerate: 'Moderadas',
    severityMinor: 'Leves',
    targetTypeAriaLabel: 'Filtrar por tipo',
    allTypes: 'Fármaco e classe terapêutica',
    typeDrugToDrug: 'Fármaco ↔ Fármaco',
    typeDrugToFamily: 'Fármaco ↔ Classe terapêutica',
    onlyUnvalidatedLabel: 'Mostrar apenas interações sem minha validação',
  },
  queue: {
    loading: 'Carregando interações publicadas…',
    empty: 'Nenhuma interação publicada foi encontrada com esses filtros.',
    validatedByMeBadge: 'Validada por você',
    familyTag: '(classe terapêutica)',
    defaultFamilyName: 'Classe terapêutica',
    defaultDrugName: 'Fármaco',
    validationsCountLabel: (count) => `${count} validações`,
    featuredSlotsFreeLabel: (count) => `${count} vagas em destaque disponíveis`,
    sourceFooter: (chapterId, pages) => `${chapterId} · ${pages} · Goodman & Gilman 14e`,
    breakdownLabel: (correct, nuance, incorrect) =>
      `Correta: ${correct} · Ressalva: ${nuance} · Incorreta: ${incorrect}`,
    showingRange: (start, end, total) => `Exibindo ${start}–${end} de ${total}`,
    previousPage: 'Anterior',
    nextPage: 'Próxima',
  },
  drawer: {
    dialogAriaLabel: 'Detalhes e validação da interação',
    defaultTitle: 'Revisar interação',
    closeAriaLabel: 'Fechar painel',
    loadingDetail: 'Carregando detalhes clínicos e histórico…',
    typeDrugToFamily: 'Fármaco ↔ Classe terapêutica',
    typeDrugToDrug: 'Fármaco ↔ Fármaco',
    clinicalConsequenceLabel: 'Consequência clínica',
    immediateActionLabel: 'Conduta imediata',
    monitoringLabel: 'Monitoramento',
    mechanismLabel: 'Mecanismo',
    sourcePrefix: 'Fonte:',
    consensusActiveLabel: 'Consenso ativo',
    consensusCorrectLabel: 'Correta',
    consensusNuanceLabel: 'Com ressalva',
    consensusIncorrectLabel: 'Incorreta',
    updateValidationTitle: 'Atualizar sua validação',
    registerValidationTitle: 'Registrar sua validação',
    featuredSummary: (limit, remaining) =>
      `Top ${limit} destaques · ${remaining} vagas livres`,
    lockedNoticePrefix: 'Status atual:',
    lockedNoticeSuffix:
      'Apenas outros pares (por quórum) ou intervenção editorial podem restaurar esta validação.',
    verdictOptions: [
      {
        value: 'correct',
        label: 'Correta',
        description: 'O conteúdo, a gravidade e a conduta coincidem com a evidência.',
      },
      {
        value: 'correct_with_nuance',
        label: 'Correta com ressalva',
        description: 'Correta no essencial, com esclarecimento clínico útil.',
      },
      {
        value: 'incorrect',
        label: 'Incorreta',
        description: 'Apresenta erro ou divergência clínica que deve permanecer visível.',
      },
    ],
    nuanceLabel: 'Ressalva ou observação clínica (opcional, máx. 2000 caracteres)',
    nuancePlaceholder:
      'Ex.: ajustar monitoramento conforme função renal, interação com alimentos etc.',
    immediateRuleNote:
      'Entra em vigor ao salvar (sem aprovação central). Cada alteração fica registrada no histórico.',
    saveButton: 'Salvar validação',
    abuseFlagSavedNotice:
      'Validação salva no histórico com sinalização automática antiabuso: permanece excluída do consenso até revisão entre pares.',
    validationSavedNotice: 'Validação salva e aplicada imediatamente ao consenso.',
    peerValidationsTitle: (count) => `Validações de pares (${count})`,
    noPeerValidations: 'Ainda não há validações registradas para esta interação.',
    verifiedDoctorFallback: 'Médico verificado',
    abuseSignalBadge: 'Sinal de abuso',
    revisionPrefix: 'Rev.',
    consensusOnlyBadge: '· apenas consenso numérico',
    disputeModerateButton: 'Contestar / moderar',
    moderationFormTitle: 'Registrar evento entre pares (não sobrescreve o parecer original)',
    cancelButton: 'Cancelar',
    moderationReasonPlaceholder: 'Explique o motivo clínico ou de abuso (mín. 10 caracteres).',
    submitEventButton: 'Registrar evento',
    peerEventOptions: [
      { value: 'peer_dispute', label: 'Contestar com comentário' },
      { value: 'peer_revert', label: 'Votar reversão entre pares' },
      { value: 'peer_restore', label: 'Votar restauração entre pares' },
      { value: 'abuse_flag', label: 'Marcar sinal de abuso' },
      { value: 'editor_revert', label: 'Reversão editorial (admin)', adminOnly: true },
      { value: 'editor_restore', label: 'Restauração editorial (admin)', adminOnly: true },
      { value: 'abuse_clear', label: 'Remover sinal de abuso (admin)', adminOnly: true },
    ],
    eventStateChangedNotice: (statusLabel) =>
      `Evento registrado. Status atualizado para: ${statusLabel}.`,
    eventQuorumNotice: (quorumCount, quorumRequired) =>
      `Evento registrado (${quorumCount}/${quorumRequired} votos de quórum).`,
    historyTitle: (count) => `Histórico imutável (${count})`,
    noHistory: 'Sem movimentações anteriores.',
    historyRevisionPrefix: 'Rev.',
  },
  errors: {
    serviceUnavailable:
      'A validação entre pares do vademécum estará disponível em breve. Estamos concluindo a ativação desta seção; você pode tentar novamente mais tarde.',
    unauthenticated:
      'Sua sessão expirou ou não está ativa. Faça login novamente para continuar.',
    doctorVerificationRequired:
      'Apenas médicos com registro profissional ativo e verificado podem validar ou moderar.',
    validationLocked:
      'Sua validação foi revertida ou marcada para revisão entre pares e não pode ser reaberta por aqui.',
    cannotModerateOwn: 'Você não pode contestar nem reverter sua própria validação.',
    adminEditorRequired: 'Esta ação editorial exige perfil de administrador.',
    forbiddenFallback: 'Você não tem permissão para executar esta ação no vademécum.',
    validationNotFound: 'Não encontramos a validação solicitada.',
    interactionNotFound: 'Não encontramos a interação solicitada no vademécum.',
    notFoundFallback: 'Não encontramos o recurso solicitado no vademécum.',
    validationConflict:
      'Houve um conflito ao salvar a validação. Tente novamente em alguns segundos.',
    interactionNotPublished:
      'Esta interação ainda não está publicada para validação entre pares.',
    invalidVerdict: 'Selecione um parecer clínico válido antes de salvar.',
    nuanceCommentTooLong: 'A ressalva ou observação clínica não pode ultrapassar 2000 caracteres.',
    invalidReviewDuration: 'Não foi possível registrar o tempo de revisão; tente salvar novamente.',
    peerReasonInvalidLength: 'O motivo deve ter entre 10 e 2000 caracteres.',
    invalidPeerEventType: 'Selecione uma ação de moderação entre pares válida.',
    invalidSeverityFilter: 'O filtro de gravidade selecionado não é válido.',
    invalidTargetTypeFilter: 'O filtro de tipo selecionado não é válido.',
    invalidInteractionId: 'O identificador da interação não é válido.',
    invalidValidationId: 'O identificador da validação não é válido.',
    invalidRequest: 'Revise os dados informados e tente novamente.',
    unexpected:
      'Não foi possível concluir esta operação no vademécum neste momento. Já registramos o problema; tente novamente em alguns minutos.',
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
    return { label: isPt ? 'Grave' : 'Mayor', className: 'border-amber-200 bg-amber-50 text-amber-800' }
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
