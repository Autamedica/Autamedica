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
): LicenseVerificationFeedback {
  const ref = correlationId ? ` (Ref: ${correlationId.slice(0, 8)})` : '';

  switch (code) {
    case 'LICENSE_PENDING_REVIEW':
      return {
        tone: 'info',
        retryable: true,
        manualReviewConfirmed: true,
        shouldRefreshDoctor: true,
        message:
          'No pudimos confirmar automáticamente tu matrícula en el registro oficial. ' +
          `La solicitud quedó confirmada para revisión manual y podés reintentar más tarde.${ref}`,
      };
    case 'LICENSE_DATA_MISMATCH':
      return {
        tone: 'warning',
        retryable: true,
        manualReviewConfirmed: true,
        shouldRefreshDoctor: true,
        message:
          'Tu documento figura en el registro oficial, pero la matrícula no coincide con la ingresada. ' +
          `Revisá el número guardado o aguardá la revisión manual confirmada.${ref}`,
      };
    case 'LICENSE_PROFILE_MISMATCH':
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: 'La matrícula no coincide con la guardada en tu perfil. Guardá el perfil y volvé a intentar.',
      };
    case 'LICENSE_PENDING_SETUP':
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: 'Primero guardá tu número de matrícula real en el perfil antes de verificar.',
      };
    case 'DOCTOR_PROFILE_REQUIRED':
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: `Primero guardá tus datos básicos de perfil médico antes de verificar la matrícula.${ref}`,
      };
    case 'RATE_LIMITED':
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: 'Se alcanzó el límite de intentos. Esperá un minuto antes de volver a verificar.',
      };
    case 'AUTH_REQUIRED':
    case 'AUTH_INVALID':
      return {
        tone: 'error',
        retryable: false,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message: 'La sesión venció. Volvé a iniciar sesión antes de verificar tu matrícula.',
      };
    case 'SSS_TIMEOUT':
      return {
        tone: 'info',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message:
          'El registro nacional no respondió a tiempo. Podés guardar tu perfil ahora; ' +
          `la verificación sigue pendiente para reintentarla después.${ref}`,
      };
    case 'SSS_UNAVAILABLE':
      return {
        tone: 'info',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message:
          'El servicio oficial de verificación no está disponible temporalmente. No se confirmó revisión manual; ' +
          `podés guardar tu perfil y reintentar la verificación más tarde.${ref}`,
      };
    default:
      return {
        tone: 'error',
        retryable: true,
        manualReviewConfirmed: false,
        shouldRefreshDoctor: false,
        message:
          'Ocurrió un error interno al verificar la matrícula (no necesariamente de conexión). ' +
          `Podés guardar tu perfil y reintentar o contactar soporte.${ref}`,
      };
  }
}

export function getLicenseVerificationStatusBadge(status: string): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'valid':
      return { label: 'Matrícula verificada', toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'exempt':
      return { label: 'Verificación exenta', toneClass: 'bg-sky-50 text-sky-700 border-sky-200' };
    case 'pending_review':
      return { label: 'Pendiente de revisión manual', toneClass: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'rejected':
      return { label: 'Validación rechazada', toneClass: 'bg-red-50 text-red-700 border-red-200' };
    default:
      return { label: 'Pendiente de verificación automática', toneClass: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}
