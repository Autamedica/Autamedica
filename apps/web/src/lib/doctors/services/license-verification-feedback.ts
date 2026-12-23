import type { Locale } from '@/i18n/index';

export interface LicenseVerificationFeedback {
  tone: 'error' | 'info' | 'warning';
  message: string;
  retryable: boolean;
  manualReviewConfirmed: boolean;
  shouldRefreshDoctor: boolean;
}

export function resolveLicenseVerificationFeedback(
  code: string | undefined,
  correlationId?: string | null,
  locale: Locale = 'es',
): LicenseVerificationFeedback {
  const ref = correlationId ? ` (Ref: ${correlationId.slice(0, 8)})` : '';
  const isPt = locale === 'pt';

  switch (code) {
    case 'LICENSE_PENDING_REVIEW':
      return {
        tone: 'info',
        retryable: true,
        manualReviewConfirmed: true,
        shouldRefreshDoctor: true,
        message: isPt
          ? 'Não foi possível confirmar automaticamente sua matrícula no registro oficial. ' +
            `Sua solicitação foi confirmada para revisão manual pela equipe e você pode tentar novamente mais tarde.${ref}`
          : 'No pudimos confirmar automáticamente tu matrícula en el registro oficial. ' +
            `La solicitud quedó confirmada para revisión manual y podés reintentar más tarde.${ref}`,
      };
    case 'LICENSE_DATA_MISMATCH':
      return {
        tone: 'warning',
        retryable: true,
        manualReviewConfirmed: true,
        shouldRefreshDoctor: true,
        message: isPt
          ? 'Seu documento consta no registro oficial, mas a matrícula não coincide com a informada. ' +
            `Revise o número salvo ou aguarde a revisão manual confirmada.${ref}`
          : 'Tu documento figura en el registro oficial, pero la matrícula no coincide con la ingresada. ' +
            `Revisá el número guardado o aguardá la revisión manual confirmada.${ref}`,
      };
    case 'LICENSE_PROFILE_MISMATCH':
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: isPt
          ? 'A matrícula informada não coincide com a salva no seu perfil. Salve o perfil e tente novamente.'
          : 'La matrícula no coincide con la guardada en tu perfil. Guardá el perfil y volvé a intentar.',
      };
    case 'LICENSE_PENDING_SETUP':
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: isPt
          ? 'Primeiro salve o número real da sua matrícula no perfil antes de verificar.'
          : 'Primero guardá tu número de matrícula real en el perfil antes de verificar.',
      };
    case 'DOCTOR_PROFILE_REQUIRED':
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: isPt
          ? `Primeiro salve seus dados básicos de perfil médico antes de verificar a matrícula.${ref}`
          : `Primero guardá tus datos básicos de perfil médico antes de verificar la matrícula.${ref}`,
      };
    case 'RATE_LIMITED':
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: isPt
          ? 'Limite de tentativas atingido. Aguarde um minuto antes de verificar novamente.'
          : 'Se alcanzó el límite de intentos. Esperá un minuto antes de volver a verificar.',
      };
    case 'AUTH_REQUIRED':
    case 'AUTH_INVALID':
      return {
        tone: 'error',
        retryable: false,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: isPt
          ? 'Sua sessão expirou. Faça login novamente antes de verificar sua matrícula.'
          : 'La sesión venció. Volvé a iniciar sesión antes de verificar tu matrícula.',
      };
    case 'SSS_TIMEOUT':
      return {
        tone: 'info',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: isPt
          ? 'O registro nacional não respondeu a tempo. Você pode salvar seu perfil agora; ' +
            `a verificação continua pendente para nova tentativa mais tarde.${ref}`
          : 'El registro nacional no respondió a tiempo. Podés guardar tu perfil ahora; ' +
            `la verificación sigue pendiente para reintentarla después.${ref}`,
      };
    case 'SSS_UNAVAILABLE':
      return {
        tone: 'info',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: isPt
          ? 'O serviço oficial de verificação está temporariamente indisponível. Nenhuma revisão manual foi confirmada; ' +
            `você pode salvar seu perfil e tentar novamente mais tarde.${ref}`
          : 'El servicio oficial de verificación no está disponible temporalmente. No se confirmó revisión manual; ' +
            `podés guardar tu perfil y reintentar la verificación más tarde.${ref}`,
      };
    default:
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: isPt
          ? 'Ocorreu um erro interno ao verificar a matrícula (não necessariamente de conexão). ' +
            `Você pode salvar seu perfil e tentar novamente ou falar com o suporte.${ref}`
          : 'Ocurrió un error interno al verificar la matrícula (no necesariamente de conexión). ' +
            `Podés guardar tu perfil y reintentar o contactar soporte.${ref}`,
      };
  }
}

export function getLicenseVerificationStatusBadge(
  status: string,
  locale: Locale = 'es',
): {
  label: string;
  toneClass: string;
} {
  const isPt = locale === 'pt';

  switch (status) {
    case 'valid':
    case 'verified':
      return {
        label: isPt ? 'Matrícula verificada' : 'Matrícula verificada',
        toneClass: 'bg-sky-50 text-[#0284C7] border-sky-200',
      };
    case 'exempt':
      return {
        label: isPt ? 'Verificação isenta' : 'Verificación exenta',
        toneClass: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    case 'pending_review':
      return {
        label: isPt ? 'Pendente de revisão manual' : 'Pendiente de revisión manual',
        toneClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'rejected':
      return {
        label: isPt ? 'Validação rejeitada' : 'Validación rechazada',
        toneClass: 'bg-red-50 text-red-700 border-red-200',
      };
    case 'suspended':
      return {
        label: isPt ? 'Matrícula suspensa' : 'Matrícula suspendida',
        toneClass: 'bg-red-50 text-red-700 border-red-200',
      };
    default:
      return {
        label: isPt ? 'Pendente de verificação automática' : 'Pendiente de verificación automática',
        toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}
