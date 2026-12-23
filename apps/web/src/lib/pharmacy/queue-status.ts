export interface PharmacyQueueStatus {
  found: true
  request_id: string
  status: string
  care_country: 'AR' | 'BR' | null
  tier_requested: string
  queue_position: number
  requests_ahead: number
  position_basis: string
  present_doctors_count: number
  attending_doctors_count: number
  free_doctors_count: number
  assumed_avg_minutes: number
  estimated_minutes: number
  estimate_basis: string
  computed_at: string | null
}

export type QueueDisplayMode = 'confirmed' | 'calculating' | 'unavailable'

export type QueueStateKind =
  | 'pending_payment'
  | 'no_doctors'
  | 'searching'
  | 'assigned'
  | 'expired'
  | 'error'

export interface QueueStatusPresentation {
  stateKind: QueueStateKind
  statusLabel: string
  statusDetail: string
  positionHeading: string
  positionMode: QueueDisplayMode
  positionLabel: string
  positionBasisLabel: string
  estimateHeading: string
  estimateMode: QueueDisplayMode
  estimateLabel: string
  estimateBasisLabel: string
  doctorsSummaryLabel: string | null
}

function asNonNegativeInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.trunc(value)
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.trunc(parsed)
    }
  }
  return null
}

/**
 * Validates and normalizes the server-side `queueStatus` payload returned by
 * `GET /api/pharmacy/dispatch/[id]` (`get_my_pharmacy_dispatch_queue_status`).
 * Never fabricates queue rank or wait minutes from missing fields.
 */
export function parsePharmacyQueueStatus(raw: unknown): PharmacyQueueStatus | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (record.found !== true) return null

  const requestId = typeof record.request_id === 'string' ? record.request_id.trim() : ''
  const status = typeof record.status === 'string' ? record.status.trim() : ''
  const queuePosition = asNonNegativeInt(record.queue_position)
  const estimatedMinutes = asNonNegativeInt(record.estimated_minutes)
  if (!requestId || !status || queuePosition === null || estimatedMinutes === null) {
    return null
  }

  const rawCountry = typeof record.care_country === 'string'
    ? record.care_country.trim().toUpperCase()
    : ''
  const careCountry: 'AR' | 'BR' | null =
    rawCountry === 'AR' || rawCountry === 'BR' ? rawCountry : null

  const requestsAhead = asNonNegativeInt(record.requests_ahead) ?? Math.max(queuePosition - 1, 0)
  const presentDoctorsCount = asNonNegativeInt(record.present_doctors_count) ?? 0
  const attendingDoctorsCount = asNonNegativeInt(record.attending_doctors_count) ?? 0
  const freeDoctorsCount = asNonNegativeInt(record.free_doctors_count) ?? 0
  const assumedAvgMinutes = Math.max(asNonNegativeInt(record.assumed_avg_minutes) ?? 8, 1)

  return {
    found: true,
    request_id: requestId,
    status,
    care_country: careCountry,
    tier_requested: typeof record.tier_requested === 'string' && record.tier_requested.trim()
      ? record.tier_requested.trim()
      : 'general',
    queue_position: queuePosition,
    requests_ahead: requestsAhead,
    position_basis: typeof record.position_basis === 'string' && record.position_basis.trim()
      ? record.position_basis.trim()
      : 'searching_fifo',
    present_doctors_count: presentDoctorsCount,
    attending_doctors_count: attendingDoctorsCount,
    free_doctors_count: freeDoctorsCount,
    assumed_avg_minutes: assumedAvgMinutes,
    estimated_minutes: estimatedMinutes,
    estimate_basis: typeof record.estimate_basis === 'string' && record.estimate_basis.trim()
      ? record.estimate_basis.trim()
      : 'present_doctors_formula',
    computed_at: typeof record.computed_at === 'string' && record.computed_at.trim()
      ? record.computed_at.trim()
      : null,
  }
}

export function resolveQueueDisplayMode(
  confirmedValue: number,
  isUnavailable: boolean,
): QueueDisplayMode {
  if (confirmedValue > 0) return 'confirmed'
  if (isUnavailable) return 'unavailable'
  return 'calculating'
}

export function formatQueuePosition(confirmedPosition: number): string {
  return confirmedPosition > 0 ? `#${confirmedPosition}` : '—'
}

export function formatEstimatedWait(confirmedMinutes: number): string {
  return confirmedMinutes > 0 ? `~${confirmedMinutes} min` : '—'
}

function resolveCountryLabel(careCountry: 'AR' | 'BR' | '' | null, isPortuguese: boolean): string {
  if (careCountry === 'BR') return 'Brasil'
  if (careCountry === 'AR') return 'Argentina'
  return isPortuguese ? 'país selecionado' : 'país seleccionado'
}

export interface BuildQueueStatusPresentationInput {
  queueStatus: PharmacyQueueStatus | null
  requestStatus: string | null
  careCountry: 'AR' | 'BR' | '' | null
  onDutyDoctorCount: number | null
  isLoaded: boolean
  hasError: boolean
  isPortuguese: boolean
}

export function buildQueueStatusPresentation({
  queueStatus,
  requestStatus,
  careCountry,
  onDutyDoctorCount,
  isLoaded,
  hasError,
  isPortuguese,
}: BuildQueueStatusPresentationInput): QueueStatusPresentation {
  const effectiveStatus = queueStatus?.status ?? requestStatus ?? 'searching'
  const effectiveCountry = queueStatus?.care_country ?? careCountry
  const countryName = resolveCountryLabel(effectiveCountry, isPortuguese)

  const confirmedPosition = queueStatus?.queue_position ?? 0
  const confirmedMinutes = queueStatus?.estimated_minutes ?? 0
  const isWaitingActive =
    effectiveStatus === 'searching' ||
    effectiveStatus === 'pending_payment' ||
    effectiveStatus === 'matched'

  const isUnavailable =
    hasError ||
    (isLoaded && isWaitingActive && (queueStatus === null || confirmedPosition <= 0))

  const positionMode = resolveQueueDisplayMode(confirmedPosition, isUnavailable)
  const estimateMode = resolveQueueDisplayMode(
    confirmedMinutes,
    hasError || (isLoaded && isWaitingActive && (queueStatus === null || confirmedMinutes <= 0)),
  )

  const positionHeading = isPortuguese ? 'Posição na fila' : 'Posición en fila'
  const estimateHeading = isPortuguese ? 'Tempo estimado' : 'Tiempo estimado'

  const positionLabel =
    positionMode === 'confirmed'
      ? formatQueuePosition(confirmedPosition)
      : positionMode === 'unavailable'
        ? (isPortuguese ? 'Indisponível' : 'No disponible')
        : 'Calculando…'

  const estimateLabel =
    estimateMode === 'confirmed'
      ? formatEstimatedWait(confirmedMinutes)
      : estimateMode === 'unavailable'
        ? (isPortuguese ? 'Indisponível' : 'No disponible')
        : 'Calculando…'

  let positionBasisLabel: string
  if (positionMode === 'confirmed') {
    const basis = queueStatus?.position_basis
    if (basis === 'pending_payment_projected') {
      positionBasisLabel = isPortuguese
        ? `Prevista após pagamento · ${countryName}`
        : `Proyectada tras pago · ${countryName}`
    } else if (basis === 'matched_assigned') {
      positionBasisLabel = isPortuguese ? 'Médico aceitou' : 'Médico aceptó'
    } else {
      positionBasisLabel = `Fila real · ${countryName}`
    }
  } else if (positionMode === 'unavailable') {
    positionBasisLabel = isPortuguese
      ? 'Tentando ler do servidor novamente'
      : 'Reintentando lectura del servidor'
  } else {
    positionBasisLabel = 'Consultando fila real'
  }

  let estimateBasisLabel: string
  if (estimateMode === 'confirmed' && queueStatus) {
    const safePos = Math.max(queueStatus.queue_position, 1)
    const avg = queueStatus.assumed_avg_minutes
    if (queueStatus.estimate_basis === 'matched_connecting') {
      estimateBasisLabel = isPortuguese
        ? 'Preparando videochamada'
        : 'Preparando videollamada'
    } else if (queueStatus.estimate_basis === 'free_doctor_available') {
      estimateBasisLabel = isPortuguese
        ? `Base: ${queueStatus.free_doctors_count} livre(s) · ~${avg} min/consulta`
        : `Base: ${queueStatus.free_doctors_count} libre(s) · ~${avg} min/consulta`
    } else if (queueStatus.estimate_basis === 'no_present_doctors_baseline') {
      estimateBasisLabel = isPortuguese
        ? `Base: sem médico em plantão · #${safePos} × ${avg} min`
        : `Base: sin médico en guardia · #${safePos} × ${avg} min`
    } else {
      estimateBasisLabel = isPortuguese
        ? `Base: #${safePos} · ${queueStatus.present_doctors_count} em plantão (${queueStatus.attending_doctors_count} atend.) · ~${avg} min`
        : `Base: #${safePos} · ${queueStatus.present_doctors_count} en guardia (${queueStatus.attending_doctors_count} atend.) · ~${avg} min`
    }
  } else if (estimateMode === 'unavailable') {
    estimateBasisLabel = isPortuguese
      ? 'Tentando ler do servidor novamente'
      : 'Reintentando lectura del servidor'
  } else {
    estimateBasisLabel = 'Consultando fila real'
  }

  const doctorsSummaryLabel = queueStatus
    ? isPortuguese
      ? `${queueStatus.present_doctors_count} em plantão · ${queueStatus.attending_doctors_count} atendendo · ${queueStatus.free_doctors_count} livre(s)`
      : `${queueStatus.present_doctors_count} en guardia · ${queueStatus.attending_doctors_count} atendiendo · ${queueStatus.free_doctors_count} libre(s)`
    : null

  let stateKind: QueueStateKind
  let statusLabel: string
  let statusDetail: string

  if (effectiveStatus === 'expired') {
    stateKind = 'expired'
    statusLabel = isPortuguese ? 'Busca local encerrada' : 'Búsqueda local finalizada'
    statusDetail = isPortuguese
      ? 'A busca atingiu 15 minutos sem médico disponível. Você pode cancelar a solicitação.'
      : 'La búsqueda alcanzó 15 minutos sin médico disponible. Podés cancelar la solicitud.'
  } else if (
    effectiveStatus === 'matched' ||
    queueStatus?.position_basis === 'matched_assigned'
  ) {
    stateKind = 'assigned'
    statusLabel = isPortuguese ? 'Médico designado' : 'Médico asignado'
    statusDetail = isPortuguese
      ? 'O médico aceitou. Preparando a videochamada.'
      : 'El médico aceptó. Preparando videollamada.'
  } else if (effectiveStatus === 'pending_payment') {
    stateKind = 'pending_payment'
    statusLabel = isPortuguese
      ? 'Aguardando confirmação do pagamento'
      : 'Esperando confirmación del pago'
    statusDetail = queueStatus && confirmedPosition > 0
      ? (isPortuguese
          ? `Posição prevista na fila de ${countryName} assim que o pagamento for confirmado.`
          : `Posición proyectada en la fila de ${countryName} apenas se confirme el pago.`)
      : (isPortuguese
          ? `Conclua o pagamento para confirmar sua entrada na fila de ${countryName}.`
          : `Completá el pago para confirmar tu ingreso a la fila de ${countryName}.`)
  } else if (hasError && !queueStatus) {
    stateKind = 'error'
    statusLabel = isPortuguese
      ? 'Erro técnico ao atualizar a fila'
      : 'Error técnico al actualizar la fila'
    statusDetail = isPortuguese
      ? 'Não foi possível ler o status no servidor agora. Tentando reconectar automaticamente.'
      : 'No pudimos leer el estado en el servidor ahora. Reintentando conexión automáticamente.'
  } else if (
    queueStatus?.estimate_basis === 'no_present_doctors_baseline' ||
    queueStatus?.present_doctors_count === 0 ||
    (queueStatus === null && onDutyDoctorCount === 0)
  ) {
    stateKind = 'no_doctors'
    statusLabel = isPortuguese
      ? 'Sem médicos em plantão agora'
      : 'Sin médicos en guardia ahora'
    statusDetail = isPortuguese
      ? `Sua solicitação continua na fila real (${countryName}). Assim que um médico entrar, você será chamado.`
      : `Tu solicitud sigue en la fila real (${countryName}). Apenas ingrese un médico, te conectamos.`
  } else {
    stateKind = 'searching'
    statusLabel = isPortuguese
      ? 'Você está na fila de atendimento'
      : 'Estás en la fila de atención'
    const freeCount = queueStatus?.free_doctors_count ?? 0
    const presentCount = queueStatus?.present_doctors_count ?? 0
    const attendingCount = queueStatus?.attending_doctors_count ?? 0
    if (freeCount > 0) {
      statusDetail = isPortuguese
        ? `${freeCount} médico(s) livre(s) em plantão (${countryName}).`
        : `${freeCount} médico(s) libre(s) en guardia (${countryName}).`
    } else if (presentCount > 0) {
      statusDetail = isPortuguese
        ? `${presentCount} médico(s) em plantão (${attendingCount} em atendimento) · ${countryName}.`
        : `${presentCount} médico(s) en guardia (${attendingCount} atendiendo) · ${countryName}.`
    } else {
      statusDetail = isPortuguese
        ? `Solicitação ativa · ${countryName}.`
        : `Solicitud activa · ${countryName}.`
    }
  }

  return {
    stateKind,
    statusLabel,
    statusDetail,
    positionHeading,
    positionMode,
    positionLabel,
    positionBasisLabel,
    estimateHeading,
    estimateMode,
    estimateLabel,
    estimateBasisLabel,
    doctorsSummaryLabel,
  }
}
