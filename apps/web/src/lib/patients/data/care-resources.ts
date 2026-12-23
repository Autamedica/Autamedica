import { normalizeCareCountry } from '@/i18n/patient-localization'

/** Administrative contacts, independent of the language used to render them.
 * Dates refer to source checks, never to a clinical sign-off. */
export const careResources = {
  AR: {
    country: 'Argentina',
    emergency: '911',
    emergencySource: 'https://www.argentina.gob.ar/tema/emergencias',
    support: '0800 999 0091',
    supportSource: 'https://www.argentina.gob.ar/noticias/orientacion-y-apoyo-en-la-urgencia-de-salud-mental',
    reproductive: '0800-222-3444',
    reproductiveSource: 'https://www.argentina.gob.ar/salud/saludsexual/lineasaludsexual',
    checkedAt: '2026-12-23',
  },
  BR: {
    country: 'Brasil',
    emergency: '192',
    emergencySource: 'https://www.gov.br/saude/pt-br/composicao/saes/samu-192',
    support: '188',
    supportSource: 'https://www.cvv.org.br/',
    reproductive: '136',
    reproductiveSource: 'https://www.gov.br/saude/pt-br/canais-de-atendimento/ouvsus',
    checkedAt: '2026-12-23',
  },
} as const

export function getCareResources(country: string | null | undefined) {
  const code = normalizeCareCountry(country)
  return code ? careResources[code] : null
}

export function phoneHref(number: string): string {
  return 'tel:' + number.replace(/\D/g, '')
}
