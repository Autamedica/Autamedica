import type { Locale } from '@/i18n'

/** Change the version with any change to the meaning of an authorization. */
export const PRIVACY_VERSION = 'portal-1'
export const privacyScopes = [
  'community', 'identity', 'communications', 'prevention', 'mental', 'reproductive', 'voice',
] as const
export type PrivacyScope = typeof privacyScopes[number]

export const permissionText: Record<Locale, Record<PrivacyScope, string>> = {
  es: {
    community: 'Quiero participar en la comunidad. Quienes tienen acceso al grupo podrán ver lo que publique. Puedo ocultar mis aportes al retirar este permiso.',
    identity: 'Quiero poder mostrar mi nombre de perfil en los aportes que elija. Si retiro este permiso, mis aportes anteriores pasan a ser anónimos.',
    communications: 'Quiero recibir avisos discretos de actividad de la comunidad por correo, si tengo ese canal habilitado.',
    prevention: 'Quiero ver recordatorios privados de controles pendientes en mi portal, como máximo una vez por semana.',
    mental: 'Permito que el profesional autorizado para mi atención consulte mi evaluación de salud mental mientras me atiende.',
    reproductive: 'Permito que el especialista asignado a mi consulta acceda a los datos de esa consulta de salud reproductiva mientras me atiende.',
    voice: 'Quiero usar la voz en mi evaluación. El servicio de voz del navegador y Google Gemini podrán procesar audio, texto y contexto de la evaluación. Puedo seguir por escrito sin activar este permiso.',
  },
  pt: {
    community: 'Quero participar da comunidade. Quem tiver acesso ao grupo poderá ver o que eu publicar. Posso ocultar minhas contribuições ao retirar esta permissão.',
    identity: 'Quero poder mostrar meu nome de perfil nas contribuições que eu escolher. Se retirar esta permissão, minhas contribuições anteriores ficarão anônimas.',
    communications: 'Quero receber avisos discretos de atividade da comunidade por e-mail, se esse canal estiver ativado.',
    prevention: 'Quero ver lembretes privados de exames pendentes no meu portal, no máximo uma vez por semana.',
    mental: 'Permito que o profissional autorizado para o meu atendimento consulte minha avaliação de saúde mental durante o atendimento.',
    reproductive: 'Permito que o especialista responsável pela minha consulta acesse os dados dessa consulta de saúde reprodutiva durante o atendimento.',
    voice: 'Quero usar a voz na avaliação. O serviço de voz do navegador e o Google Gemini poderão processar áudio, texto e contexto da avaliação. Posso continuar por escrito sem ativar esta permissão.',
  },
}

export interface ConsentReceipt {
  scope: PrivacyScope
  version: string
  locale: Locale
  signedAt: string
  revokedAt: string | null
  expiresAt: string | null
}

export function hasPermission(receipts: ConsentReceipt[], scope: PrivacyScope, now = Date.now()): boolean {
  return receipts.some(receipt =>
    receipt.scope === scope && receipt.version === PRIVACY_VERSION && !receipt.revokedAt &&
    (!receipt.expiresAt || Date.parse(receipt.expiresAt) > now),
  )
}

export const requestKinds = ['export', 'correction', 'deletion'] as const
export type RequestKind = typeof requestKinds[number]
export type DataRequest = {
  id: string
  kind: RequestKind
  status: 'received' | 'reviewing' | 'completed' | 'declined'
  created_at: string
  updated_at: string
  due_at: string | null
}
export type AccessSession = { started_at: string; last_active: string }
export interface PrivacySnapshot {
  receipts: ConsentReceipt[]
  requests: DataRequest[]
}
