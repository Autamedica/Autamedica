export function getGenderOptions(locale: 'es' | 'pt' = 'es') {
  const isPt = locale === 'pt';
  return [
    { value: '', label: isPt ? 'Selecionar' : 'Seleccionar' },
    { value: 'female', label: isPt ? 'Feminino' : 'Femenino' },
    { value: 'male', label: 'Masculino' },
    { value: 'other', label: isPt ? 'Outro' : 'Otro' },
    { value: 'prefer_not_to_say', label: isPt ? 'Prefiro não informar' : 'Prefiero no decirlo' },
  ] as const;
}

export const GENDER_OPTIONS = getGenderOptions('es');

export function getBloodTypeOptions(locale: 'es' | 'pt' = 'es') {
  const isPt = locale === 'pt';
  return [
    { value: '', label: isPt ? 'Selecionar' : 'Seleccionar' },
    { value: 'A+', label: 'A+' },
    { value: 'A-', label: 'A-' },
    { value: 'B+', label: 'B+' },
    { value: 'B-', label: 'B-' },
    { value: 'AB+', label: 'AB+' },
    { value: 'AB-', label: 'AB-' },
    { value: 'O+', label: 'O+' },
    { value: 'O-', label: 'O-' },
  ] as const;
}

export const BLOOD_TYPE_OPTIONS = getBloodTypeOptions('es');

export function formatTimestamp(value: string | null, locale: 'es' | 'pt' = 'es'): string {
  const fallback = locale === 'pt' ? 'Sem atualizações recentes' : 'Sin actualizaciones recientes';
  if (!value) {
    return fallback;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }

  return new Intl.DateTimeFormat(locale === 'pt' ? 'pt-BR' : 'es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatCompactDate(value: string | null, locale: 'es' | 'pt' = 'es'): string {
  const fallback = locale === 'pt' ? 'Sem data' : 'Sin fecha';
  if (!value) {
    return fallback;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }

  return new Intl.DateTimeFormat(locale === 'pt' ? 'pt-BR' : 'es-AR', {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

export function getCompletionTone(value: number): string {
  if (value >= 85) return 'text-[var(--au-success-text,#15803d)]';
  if (value >= 60) return 'text-[var(--au-text-primary,#050505)]';
  return 'text-[var(--au-text-secondary,#334155)]';
}
