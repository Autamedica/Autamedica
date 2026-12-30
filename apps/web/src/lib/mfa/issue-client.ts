import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'
import { bodyDigest, isExternalPrescription } from './issuance'

async function prompt(scope: string): Promise<string> {
  const pt = document.documentElement.lang.startsWith('pt')
  const send = async (body: Record<string, unknown>) => {
    const response = await fetch('/api/auth/2fa', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    if (response.status === 429) throw new Error('limited')
    if (!response.ok) throw new Error('denied')
    return response.json()
  }
  try {
    const { startAuthentication } = await import('@simplewebauthn/browser')
    const { id, options }: { id: string; options: PublicKeyCredentialRequestOptionsJSON } =
      await send({ action: 'begin', op: 'passkey', scope })
    const credential = await startAuthentication({ optionsJSON: options })
    const { proof } = await send({ action: 'verify', id, credential })
    if (!proof) throw new Error('denied')
    return proof
  } catch (error) {
    if (error instanceof Error && error.message === 'limited') {
      throw new Error(pt ? 'Muitas tentativas. Aguarde 5 minutos.' : 'Demasiados intentos. Esperá 5 minutos.')
    }
    window.dispatchEvent(new Event('autamedica:mfa'))
    throw new Error(pt ? 'Confirme com sua chave de acesso. Para ativar, acesse /auth/2fa.'
      : 'Confirmá con tu llave de acceso. Para activarla, entrá en /auth/2fa.')
  }
}

// Never cache a confirmation or retry a signing request. Restrict proof
// headers to the same-origin endpoints that need them.
export const issueFetch: typeof fetch = async (url, init: RequestInit = {}) => {
  if (typeof url !== 'string') return fetch(url, init)
  const method = init.method?.toUpperCase()
  if (method !== 'POST' && method !== 'PATCH') return fetch(url, init)
  const route = /^\/api\/doctors\/(prescriptions|certificates|medical-orders)(?:\/([a-f0-9-]{36}))?(?:\/(issue|recover-farmalink|firmar|memed-token|memed-event))?$/.exec(url)
  if (!route) return fetch(url, init)
  const [, resource, id, action] = route
  const body = typeof init.body === 'string' ? init.body : ''
  let scope: string | undefined
  if (action === 'issue' && id) {
    if (resource === 'medical-orders') scope = 'order:' + id
    if (resource === 'certificates') scope = 'certificate:' + id + ':' + JSON.parse(body).snapshotHash
  } else if (action === 'firmar') scope = 'firmar:' + id
  else if (action === 'recover-farmalink') scope = 'recovery:' + id
  else if (action === 'memed-token' || action === 'memed-event') {
    const event = action === 'memed-event'
    const payload = JSON.parse(body)
    if (isExternalPrescription(payload, event) || (event && payload.action !== 'issued')) return fetch(url, init)
    scope = (event ? 'external_issue:' : 'external_launch:') + await bodyDigest(body)
  } else if (resource === 'medical-orders' && body && JSON.parse(body).status === 'signed') {
    scope = (id ? 'order_update:' + id + ':' : 'order_create:') + await bodyDigest(body)
  }
  if (!scope) return fetch(url, init)
  const headers = new Headers(init.headers)
  headers.set('x-issuance-proof', await prompt(scope))
  return fetch(url, { ...init, headers, redirect: 'error' })
}
