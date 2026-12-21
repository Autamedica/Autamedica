import { useEffect, useState } from 'react'
import { Fingerprint, ShieldCheck, Smartphone } from 'lucide-react'
import { startAuthentication, startRegistration } from '@simplewebauthn/browser'
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'
import { withErrorBoundary } from '@/components/ErrorBoundary'

interface Status {
  verified: boolean
  passkey: boolean
  totp: boolean
  canEnroll: boolean
  revoked: boolean
  admin: boolean
}
type Challenge = { id: string; qr?: string; options?: PublicKeyCredentialRequestOptionsJSON }
type Verified = { codes?: string[]; backup?: string }

async function send<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/auth/2fa', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

const primary = 'flex items-center justify-center gap-2 rounded-full bg-sky-600 px-5 py-3 font-semibold text-white hover:bg-sky-700 disabled:opacity-60'
const secondary = 'flex items-center justify-center gap-2 rounded-full border border-sky-200 px-5 py-3 font-semibold text-sky-800 hover:bg-sky-50'
const field = 'w-full rounded-xl border border-sky-300 p-3 text-center outline-sky-500'

function SecondFactorContent({ pt, returnTo }: { pt: boolean; returnTo: string }) {
  const [status, setStatus] = useState<Status>()
  const [challenge, setChallenge] = useState<Challenge>()
  const [backup, setBackup] = useState<string>()
  const [codes, setCodes] = useState<string[]>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const failed = pt ? 'Não foi possível confirmar. Tente novamente.' : 'No pudimos confirmar. Volvé a intentarlo.'
  const refresh = async () => setStatus(await send<Status>({ action: 'status' }))

  useEffect(() => {
    void refresh().catch(() => setMessage(failed))
    const clear = () => { setBackup(undefined); setCodes(undefined); setChallenge(undefined) }
    window.addEventListener('pagehide', clear)
    return () => window.removeEventListener('pagehide', clear)
  }, [failed])

  async function run(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      await task()
    } catch (err) {
      setChallenge(undefined)
      setMessage(err instanceof Error && err.message === '429'
        ? pt ? 'Muitas tentativas. Aguarde 5 minutos.' : 'Demasiados intentos. Esperá 5 minutos.'
        : failed)
    } finally {
      setBusy(false)
    }
  }

  async function finish(payload: Record<string, unknown>) {
    const result = await send<Verified>({ action: 'verify', ...payload })
    setChallenge(undefined)
    setBackup(result.backup)
    setCodes(result.codes)
    await refresh()
  }

  async function passkey() {
    if (!status?.passkey && !challenge) {
      const { id, options } = await send<{ id: string; options: PublicKeyCredentialCreationOptionsJSON }>({
        action: 'begin', op: 'register',
      })
      const credential = await startRegistration({ optionsJSON: options })
      setChallenge(await send<Challenge>({ action: 'verify', id, credential }))
      return
    }
    const request = challenge ?? await send<Challenge>({ action: 'begin', op: 'passkey' })
    if (!request.options) throw new Error('invalid')
    const credential = await startAuthentication({ optionsJSON: request.options })
    await finish({ id: request.id, credential })
  }

  const recovery = status?.revoked && !status.canEnroll
  const verify = pt ? 'Confirmar identidade' : 'Confirmar identidad'
  const signIn = pt ? 'Entre novamente para ativar' : 'Volvé a iniciar sesión para activar'
  return (
    <section className="grid w-full max-w-md gap-5 rounded-3xl border border-sky-100 bg-white p-6 text-sky-950 shadow-lg shadow-sky-100 sm:p-8">
      <div className="flex items-center gap-3 font-bold text-sky-700">
        <ShieldCheck className="size-10 rounded-xl bg-sky-50 p-2 text-sky-500" /> AutaMedica
      </div>
      <h1 className="text-2xl font-bold tracking-tight">
        {pt ? 'Verificação em duas etapas' : 'Verificación en dos pasos'}
      </h1>
      {message && <p role="alert" className="rounded-xl bg-sky-50 p-3">{message}</p>}
      {!status && !message && <p role="status">{pt ? 'Carregando…' : 'Cargando…'}</p>}
      {backup ? <>
        <p>{pt ? 'Peça a revogação ao administrador. Use este código em até 10 minutos e cadastre a nova chave.'
          : 'Pedí la revocación al administrador. Usá este código en los próximos 10 minutos y registrá la nueva llave.'}</p>
        <code className="break-all rounded-xl bg-sky-50 p-3 text-sm">{backup}</code>
        <button className={primary} onClick={() => { setBackup(undefined); void run(refresh) }}>
          {pt ? 'Já guardei' : 'Ya lo guardé'}
        </button>
      </> : codes ? <>
        <p>{pt ? 'Guarde estes códigos de recuperação em local seguro. Você só os verá agora.'
          : 'Guardá estos códigos de recuperación en un lugar seguro. Solo los verás ahora.'}</p>
        <div className="grid gap-1 rounded-xl bg-sky-50 p-3 font-mono text-xs">
          {codes.map(code => <span className="break-all" key={code}>{code}</span>)}
        </div>
        <button className={primary} onClick={() => setCodes(undefined)}>{pt ? 'Já guardei' : 'Ya los guardé'}</button>
      </> : status && <fieldset disabled={busy} className="grid min-w-0 gap-4">
        {recovery || (challenge && !challenge.options) ? (
          <form className="grid gap-4" onSubmit={e => {
            e.preventDefault()
            const code = String(new FormData(e.currentTarget).get('code') ?? '').trim()
            e.currentTarget.reset()
            void run(async () => {
              if (recovery) {
                await send({ action: 'recover', code })
                await refresh()
              } else await finish({ id: challenge?.id, code })
            })
          }}>
            {challenge?.qr && <>
              <p>{pt ? 'Escaneie no aplicativo autenticador.' : 'Escaneá el QR con tu app de autenticación.'}</p>
              <img className="mx-auto w-56" src={challenge.qr} alt="QR" />
            </>}
            <label className="grid gap-2">
              {recovery ? pt ? 'Código de recuperação' : 'Código de recuperación'
                : pt ? 'Código de 6 dígitos' : 'Código de 6 dígitos'}
              <input name="code" className={field} required type={recovery ? 'password' : 'text'}
                autoComplete={recovery ? 'off' : 'one-time-code'} inputMode={recovery ? 'text' : 'numeric'}
                pattern={recovery ? '[a-fA-F0-9]{32}' : '[0-9]{6}'} />
            </label>
            <button className={primary}>{verify}</button>
          </form>
        ) : <>
          {status.verified && <p role="status">{pt ? 'Identidade confirmada.' : 'Identidad confirmada.'}</p>}
          {!status.canEnroll && !status.totp && !status.passkey &&
            <a className={primary} href="/auth/logout">{signIn}</a>}
          {((status.canEnroll && !status.passkey) || (!status.verified && status.passkey)) && <>
            <p className="text-sm">{pt ? 'Use a chave de acesso. Sua digital fica no celular.'
              : 'Usá tu llave de acceso. Tu huella se queda en el teléfono.'}</p>
            <button className={primary} onClick={() => void run(passkey)}>
              <Fingerprint aria-hidden /> {challenge ? verify : status.passkey
                ? pt ? 'Usar chave de acesso' : 'Usar llave de acceso'
                : pt ? 'Criar chave de acesso' : 'Crear llave de acceso'}
            </button>
          </>}
          {!challenge && ((status.verified && !status.totp) || status.totp) &&
            <button className={secondary} onClick={() => void run(async () =>
              setChallenge(await send<Challenge>({ action: 'begin', op: status.totp ? 'totp' : 'setup' })))}>
              <Smartphone aria-hidden />{status.totp ? pt ? 'Trocar de celular com autenticador' : 'Cambiar de teléfono con autenticador'
                : pt ? 'Adicionar autenticador de reserva' : 'Agregar autenticador de respaldo'}
            </button>}
          {status.verified && !challenge && <a className={primary} href={returnTo}>Continuar</a>}
          {!status.revoked && (status.passkey || status.totp) && <details className="text-sm">
            <summary className="cursor-pointer font-semibold text-sky-700">{pt ? 'Trocar de celular' : 'Cambiar de teléfono'}</summary>
            <p className="mt-2">{pt
              ? 'Solicite a revogação a um administrador. Depois use um código de recuperação e cadastre o novo dispositivo.'
              : 'Pedí la revocación a un administrador. Después usá un código de recuperación y registrá el nuevo dispositivo.'}</p>
          </details>}
          {status.admin && <details>
            <summary className="cursor-pointer text-sm font-semibold text-sky-700">
              {pt ? 'Revogar dispositivos de outra conta' : 'Revocar dispositivos de otra cuenta'}
            </summary>
            <form className="mt-3 grid gap-3" onSubmit={e => {
              e.preventDefault()
              const target = String(new FormData(e.currentTarget).get('target') ?? '').trim()
              if (!window.confirm((pt ? 'Revogar os fatores de ' : '¿Revocar los factores de ') + target + '?')) return
              void run(async () => {
                await send({ action: 'revoke', target })
                setMessage(pt ? 'Dispositivos revogados.' : 'Dispositivos revocados.')
              })
            }}>
              <label>ID {pt ? 'do usuário' : 'del usuario'}<input className={field} name="target" required autoComplete="off" /></label>
              <button className={secondary}>{pt ? 'Revogar' : 'Revocar'}</button>
            </form>
          </details>}
        </>}
        {challenge && <button className={secondary} onClick={() => setChallenge(undefined)}>Cancelar</button>}
      </fieldset>}
      <a className="text-center text-sm text-sky-700" href="/auth/logout">{pt ? 'Sair' : 'Cerrar sesión'}</a>
    </section>
  )
}

export const SecondFactor = withErrorBoundary(SecondFactorContent, {
  surface: 'auth/2fa',
  variant: 'light',
  homeHref: '/',
})
