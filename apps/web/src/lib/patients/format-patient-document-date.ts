import { isValidIanaTimeZone } from '@/i18n/patient-localization'

export function formatPatientDocumentDate(
  value: string | null,
  locale: string,
  timeZone?: string,
): string {
  const emptyLabel = locale === 'pt-BR' ? 'Sem data' : 'Sin fecha'
  if (!value) return emptyLabel

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)

  if (dateOnly) {
    // Clinical document dates are calendar days, not UTC instants.
    // Anchoring at UTC noon and formatting in UTC prevents YYYY-MM-DD from
    // shifting across day boundaries in any timezone.
    const year = Number(dateOnly[1])
    const month = Number(dateOnly[2])
    const day = Number(dateOnly[3])
    const parsed = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return emptyLabel
    }
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed)
  }

  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return emptyLabel
  const options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    options.timeZone = timeZone
  }
  return new Intl.DateTimeFormat(locale, options).format(parsed)
}
