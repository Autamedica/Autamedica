import type { CareCountry } from './care-country'

export type CareCountrySwitchBlockReason =
  | 'dispatch_pending_payment'
  | 'appointment_payment_pending'
  | 'appointment_in_progress'
  | 'guardia_in_progress'
  | 'country_changed_concurrently'
  | 'unknown'

export interface CareCountrySwitchErrorCopy {
  title: string
  message: string
  canCancelPendingDispatch: boolean
  cancelActionLabel: string | null
}

const KNOWN_REASONS = new Set<CareCountrySwitchBlockReason>([
  'dispatch_pending_payment',
  'appointment_payment_pending',
  'appointment_in_progress',
  'guardia_in_progress',
  'country_changed_concurrently',
  'unknown',
])

export function isCareCountrySwitchBlockReason(
  value: unknown,
): value is CareCountrySwitchBlockReason {
  return typeof value === 'string' && KNOWN_REASONS.has(value as CareCountrySwitchBlockReason)
}

export function parseCareCountrySwitchError(
  rawMessage: string | null | undefined,
): CareCountrySwitchBlockReason {
  const normalized = (rawMessage ?? '').trim().toLowerCase()
  if (
    normalized.includes('care_country_dispatch_pending_payment') ||
    normalized.includes('pending_payment_dispatch')
  ) {
    return 'dispatch_pending_payment'
  }
  if (
    normalized.includes('care_country_appointment_payment_pending') ||
    normalized.includes('pending_appointment_payment')
  ) {
    return 'appointment_payment_pending'
  }
  if (
    normalized.includes('care_country_appointment_in_progress') ||
    normalized.includes('appointment_in_progress')
  ) {
    return 'appointment_in_progress'
  }
  if (
    normalized.includes('care_country_visit_active') ||
    normalized.includes('active_dispatch_live')
  ) {
    return 'guardia_in_progress'
  }
  if (normalized.includes('care_country_changed')) {
    return 'country_changed_concurrently'
  }
  return 'unknown'
}

export function resolveCareCountryMarketLocale(
  careCountry: CareCountry | null | undefined,
  fallbackLocale: 'es' | 'pt',
): 'es' | 'pt' {
  if (careCountry === 'BR') return 'pt'
  if (careCountry === 'AR') return 'es'
  return fallbackLocale
}

export function getCareCountrySwitchErrorCopy(
  reason: CareCountrySwitchBlockReason,
  locale: 'es' | 'pt',
): CareCountrySwitchErrorCopy {
  const isPt = locale === 'pt'

  switch (reason) {
    case 'dispatch_pending_payment':
      return isPt
        ? {
            title: 'Você tem um plantão aguardando pagamento',
            message:
              'Há uma solicitação de plantão aguardando confirmação de pagamento. Você pode concluir o pagamento ou cancelá-la agora para alterar o país. Pagamentos aprovados e créditos não são apagados.',
            canCancelPendingDispatch: true,
            cancelActionLabel: 'Cancelar solicitação e alterar país',
          }
        : {
            title: 'Tenés una guardia pendiente de pago',
            message:
              'Hay una solicitud de guardia esperando confirmación de pago. Podés completar el pago o cancelarla ahora para cambiar de país. No se borran pagos aprobados ni créditos.',
            canCancelPendingDispatch: true,
            cancelActionLabel: 'Cancelar solicitud y cambiar país',
          }

    case 'appointment_payment_pending':
      return isPt
        ? {
            title: 'Você tem uma consulta futura aguardando pagamento',
            message:
              'Conclua o pagamento ou cancele a consulta pendente na sua agenda antes de alterar o país de atendimento.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }
        : {
            title: 'Tenés un turno futuro pendiente de pago',
            message:
              'Completá el pago o cancelá el turno pendiente desde tu agenda antes de cambiar tu país de atención.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }

    case 'appointment_in_progress':
      return isPt
        ? {
            title: 'Você tem uma consulta em andamento',
            message:
              'Finalize a consulta atual antes de alterar o país de atendimento.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }
        : {
            title: 'Tenés una consulta en curso',
            message:
              'Finalizá tu consulta actual antes de cambiar el país de atención.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }

    case 'guardia_in_progress':
      return isPt
        ? {
            title: 'Você tem um plantão ativo',
            message:
              'Sua solicitação de plantão está buscando médico ou em atendimento. Finalize ou cancele o plantão antes de alterar o país de atendimento.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }
        : {
            title: 'Tenés una consulta de guardia activa',
            message:
              'Tu solicitud de guardia está buscando médico o en atención. Finalizala o cancelala antes de cambiar el país de atención.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }

    case 'country_changed_concurrently':
      return isPt
        ? {
            title: 'Seu país de atendimento já foi alterado',
            message:
              'Atualizamos seu país de atendimento a partir de outra sessão. Tente novamente se desejar escolher outro mercado.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }
        : {
            title: 'Tu país de atención ya cambió',
            message:
              'Actualizamos tu país de atención desde otra sesión. Volvé a intentarlo si querés seleccionar otro mercado.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }

    default:
      return isPt
        ? {
            title: 'Não foi possível alterar o país de atendimento',
            message:
              'Ocorreu um erro ao salvar a alteração. Verifique sua conexão e tente novamente.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }
        : {
            title: 'No se pudo cambiar el país de atención',
            message:
              'Ocurrió un error al guardar el cambio. Verificá tu conexión e intentá nuevamente.',
            canCancelPendingDispatch: false,
            cancelActionLabel: null,
          }
  }
}

export function getCareCountryCurrencyNotice(
  currentCountry: CareCountry | null | undefined,
  locale: 'es' | 'pt',
): string {
  const isPt = locale === 'pt'
  const originCurrency = currentCountry === 'BR' ? 'BRL' : 'ARS'

  if (isPt) {
    const returnPhrase =
      currentCountry === 'BR' ? 'ao retornar ao Brasil' : 'ao retornar à Argentina'
    return `Seus créditos e saldo da carteira em ${originCurrency} permanecem na moeda de origem sem conversão e voltam a ficar disponíveis ${returnPhrase}.`
  }

  const originCountryName = currentCountry === 'BR' ? 'Brasil' : 'Argentina'
  return `Tus créditos y saldo de billetera en ${originCurrency} se conservan en su moneda original sin conversión y vuelven a estar disponibles al regresar a ${originCountryName}.`
}

export function getCareCountrySwitchSuccessMessage(
  previousCountry: CareCountry | null | undefined,
  nextCountry: CareCountry,
  locale: 'es' | 'pt',
): string {
  const isPt = locale === 'pt'
  const targetLabel = nextCountry === 'BR' ? 'Brasil (BRL)' : 'Argentina (ARS)'

  if (!previousCountry || previousCountry === nextCountry) {
    return isPt
      ? `País de atendimento atualizado para ${targetLabel}.`
      : `País de atención actualizado a ${targetLabel}.`
  }

  const originCurrency = previousCountry === 'BR' ? 'BRL' : 'ARS'
  const originCountry = previousCountry === 'BR' ? 'Brasil' : 'Argentina'

  if (isPt) {
    const returnPhrase =
      originCountry === 'Brasil' ? 'ao retornar ao Brasil' : 'ao retornar à Argentina'
    return `País de atendimento atualizado para ${targetLabel}. Seus créditos e saldo da carteira em ${originCurrency} permanecem na moeda de origem sem conversão e voltam a ficar disponíveis ${returnPhrase}.`
  }

  return `País de atención actualizado a ${targetLabel}. Tus créditos y saldo de billetera en ${originCurrency} permanecen en su moneda original sin conversión y vuelven a estar disponibles al regresar a ${originCountry}.`
}
