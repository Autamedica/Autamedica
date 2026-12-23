import { useEffect, useState, type FormEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useSupabase } from '@autamedica/auth/react'
import type { Locale } from '@/i18n'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { PRIVACY_API, usePortalPrivacy } from '@/hooks/patients/usePortalPrivacy'
import { fetchApi } from '@/lib/api-client'
import { privacyScopes, requestKinds, type AccessSession, type DataRequest, type RequestKind } from '@/lib/patients/data/portal-privacy'
import { PermissionError, PortalPermission } from './PortalPermission'

const link = 'font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2 hover:text-neutral-700'
const button = 'rounded-full border border-sky-200 bg-white px-4 py-2 text-sm font-semibold text-neutral-900 hover:border-[#0EA5E9] hover:bg-sky-50 disabled:opacity-50'

function AccountSecurity({ locale }: { locale: Locale }) {
  const pt = locale === 'pt'
  const supabase = useSupabase()
  const [sessions, setSessions] = useState<AccessSession[] | null>(null)
  const [email, setEmail] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const error = pt ? 'Não foi possível concluir a operação.' : 'No se pudo completar la operación.'
  useEffect(() => {
    void fetchApi<AccessSession[]>(PRIVACY_API + '?activity=sessions')
      .then(setSessions).catch(() => setNotice(error))
  }, [error])

  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !email.trim()) return
    setBusy(true)
    try {
      const result = await supabase.auth.updateUser({ email: email.trim() })
      if (result.error) throw result.error
      setNotice(pt ? 'Verifique seu e-mail para confirmar a alteração.' : 'Revisá tu correo para confirmar el cambio.')
      setEmail('')
    } catch {
      setNotice(error)
    } finally {
      setBusy(false)
    }
  }

  async function closeOtherSessions() {
    if (!supabase) return
    setBusy(true)
    try {
      const result = await supabase.auth.signOut({ scope: 'others' })
      if (result.error) throw result.error
      setSessions(await fetchApi<AccessSession[]>(PRIVACY_API + '?activity=sessions'))
      setNotice(pt ? 'Saída solicitada nos outros dispositivos.' : 'Se solicitó cerrar las otras sesiones.')
    } catch {
      setNotice(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <a className={link} href="/patients/settings">{pt ? 'Alterar senha' : 'Cambiar contraseña'}</a>
        <a className={link} href="/auth/2fa?returnTo=/patients/profile">{pt ? 'Verificação em duas etapas' : 'Verificación en dos pasos'}</a>
      </div>
      <form onSubmit={changeEmail} className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          {pt ? 'Novo e-mail de acesso' : 'Nuevo correo de acceso'}
          <input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)}
            className="mt-2 block w-full rounded-xl border border-sky-200 bg-white p-2" />
        </label>
        <button className={button} disabled={!email || busy || !supabase}>{pt ? 'Confirmar alteração' : 'Confirmar cambio'}</button>
      </form>
      <p className="font-semibold">{pt ? 'Sessões ativas e último acesso' : 'Sesiones activas y último acceso'}</p>
      <ul className="space-y-1">
        {sessions?.map((session, index) => (
          <li key={session.started_at + index}>
            {new Date(session.started_at).toLocaleString(pt ? 'pt-BR' : 'es-AR')} → {new Date(session.last_active).toLocaleString(pt ? 'pt-BR' : 'es-AR')}
          </li>
        ))}
      </ul>
      <p>{pt ? 'Se não reconhecer um acesso, encerre as outras sessões e altere a senha.' : 'Si no reconocés un acceso, cerrá las otras sesiones y cambiá la contraseña.'}</p>
      <button className={button} type="button" disabled={busy || !supabase} onClick={() => void closeOtherSessions()}>
        {pt ? 'Encerrar as outras sessões' : 'Cerrar las otras sesiones'}
      </button>
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}

export function PatientPrivacy({ locale }: { locale: Locale }) {
  const pt = locale === 'pt'
  const privacy = usePortalPrivacy(locale)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [notice, setNotice] = useState('')
  const [securityOpen, setSecurityOpen] = useState(false)
  const labels = pt
    ? { export: 'Exportar meus dados', correction: 'Pedir correção', deletion: 'Pedir eliminação' }
    : { export: 'Exportar mis datos', correction: 'Pedir corrección', deletion: 'Pedir eliminación' }
  const statuses = pt
    ? { received: 'Recebido', reviewing: 'Em análise', completed: 'Concluído', declined: 'Recusado' }
    : { received: 'Recibido', reviewing: 'En revisión', completed: 'Completado', declined: 'Rechazado' }
  const date = (value: string) => new Date(value).toLocaleDateString(pt ? 'pt-BR' : 'es-AR')

  async function submit(kind: RequestKind) {
    if (kind === 'deletion' && !confirm) {
      setConfirm(true)
      return
    }
    setBusy(true)
    setNotice('')
    try {
      const result = await fetchApi<{ request: DataRequest; copy: unknown }>(PRIVACY_API, {
        method: 'POST', body: { kind },
      })
      if (result.copy) {
        const url = URL.createObjectURL(new Blob([JSON.stringify(result.copy, null, 2)], { type: 'application/json' }))
        const download = document.createElement('a')
        download.href = url
        download.download = 'autamedica.json'
        download.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      setNotice(statuses[result.request.status] + ' · ' + result.request.id.slice(0, 8))
      setConfirm(false)
      await privacy.refresh()
    } catch {
      setNotice(pt ? 'Não foi possível registrar o pedido.' : 'No se pudo registrar la solicitud.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section id="privacy" className="scroll-mt-20 space-y-4 rounded-3xl border border-sky-200 bg-white p-5 text-sm leading-6 text-neutral-800 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-neutral-900">
          <ShieldCheck className="size-5 text-[#0EA5E9]" />{pt ? 'Privacidade e idioma' : 'Privacidad e idioma'}
        </h2>
        <LanguageSwitcher currentLocale={locale} saveToProfile />
      </header>
      <p>{pt
        ? 'Seus dados de contato são privados. O prontuário fica separado da comunidade. Nenhuma foto, documento ou resposta clínica é publicada automaticamente.'
        : 'Tus datos de contacto son privados. La historia clínica está separada de la comunidad. Ninguna foto, documento ni respuesta clínica se publica automáticamente.'}</p>
      <div className="rounded-2xl border border-sky-100 bg-sky-50 p-3 text-xs leading-5 text-neutral-800 space-y-1">
        <p><strong>{pt ? 'Separação de dados:' : 'Separación de datos:'}</strong> {pt
          ? 'Perfil privado (e-mail, telefone, documentos) só para sua conta · Prontuário clínico (saúde mental, prevenção, saúde reprodutiva) só para você e o profissional autorizado · Comunidade mostra apenas o nome permitido por você ou Anônimo.'
          : 'Perfil privado (correo, teléfono, documentos) solo para tu cuenta · Historia clínica (salud mental, prevención, salud reproductiva) solo para vos y el profesional autorizado · Comunidad muestra solo el nombre que habilites o Anónimo.'}</p>
        <p><strong>{pt ? 'Menores e dependentes:' : 'Menores y dependientes:'}</strong> {pt
          ? 'Menores de idade só participam com autorização verificada do responsável legal, conforme a legislação do país (LGPD/ECA no Brasil e Ley 26.529/CCyC na Argentina).'
          : 'Menores de edad solo participan con consentimiento verificado de su representante legal, según la normativa del país (Ley 26.529/CCyC en Argentina y LGPD/ECA en Brasil).'}</p>
      </div>
      <details>
        <summary className="cursor-pointer font-semibold text-neutral-900 hover:text-neutral-700">{pt ? 'Quem pode ver e usar meus dados' : 'Quién puede ver y usar mis datos'}</summary>
        <div className="mt-3 space-y-2">
          <p>{pt ? 'Desmarque para revogar a qualquer momento.' : 'Desmarcá para revocar cuando quieras.'}</p>
          {privacyScopes.map(scope => <PortalPermission key={scope} scope={scope} privacy={privacy} locale={locale} />)}
          <PermissionError privacy={privacy} locale={locale} />
          <a className={link} href="/patients/settings#notifications">{pt ? 'Canais de notificação' : 'Canales de notificación'}</a>
        </div>
      </details>
      <details>
        <summary className="cursor-pointer font-semibold text-neutral-900 hover:text-neutral-700">{pt ? 'Meus dados e solicitações' : 'Mis datos y solicitudes'}</summary>
        <div className="mt-3 space-y-3">
          <p>{pt
            ? 'A cópia inclui perfil, permissões, avaliação, prevenção, consultas reprodutivas e suas publicações. Salve em um lugar privado.'
            : 'La copia incluye perfil, permisos, evaluación, prevención, consultas reproductivas y tus publicaciones. Guardala en un lugar privado.'}</p>
          <div className="flex flex-wrap gap-2">
            <a href="#profile-contact" className={link}>{pt ? 'Editar dados privados' : 'Editar datos privados'}</a>
            <a href="/eliminacion-de-datos" className={link}>{pt ? 'Como funciona a eliminação' : 'Cómo funciona la eliminación'}</a>
          </div>
          <div className="flex flex-wrap gap-2">
            {requestKinds.map(kind => (
              <button className={button} type="button" key={kind} disabled={busy || !privacy.snapshot || privacy.snapshot.requests.some(item =>
                item.kind === kind && (item.status === 'received' || item.status === 'reviewing'))}
                onClick={() => void submit(kind)}>
                {kind === 'deletion' && confirm ? (pt ? 'Confirmar pedido' : 'Confirmar solicitud') : labels[kind]}
              </button>
            ))}
          </div>
          {confirm && <p>{pt
            ? 'Isso envia um pedido para análise. A conta não será apagada agora.'
            : 'Esto envía una solicitud para revisión. La cuenta no se borra ahora.'}
            {' '}<button className={link} type="button" onClick={() => setConfirm(false)}>{pt ? 'Cancelar' : 'Cancelar'}</button></p>}
          {notice && <p role="status">{notice}</p>}
          <PermissionError privacy={privacy} locale={locale} />
          <ul>{privacy.snapshot?.requests.map(item => (
            <li className="border-t border-sky-100 py-2" key={item.id}>
              <strong>{labels[item.kind]}</strong> · {item.id.slice(0, 8)} · {date(item.created_at)}
              <p>{statuses[item.status]} · {date(item.updated_at)}</p>
              {(item.status === 'received' || item.status === 'reviewing') && (
                <p>{pt ? 'Prazo de resposta' : 'Plazo de respuesta'} · {item.due_at ? date(item.due_at) : (pt ? 'A confirmar' : 'A confirmar')}</p>
              )}
            </li>
          ))}</ul>
          <button type="button" className={link} onClick={() => void privacy.refresh()}>{pt ? 'Atualizar pedidos' : 'Actualizar solicitudes'}</button>
        </div>
      </details>
      <details onToggle={event => setSecurityOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer font-semibold text-neutral-900 hover:text-neutral-700">{pt ? 'Segurança e acessos' : 'Seguridad y accesos'}</summary>
        {securityOpen && <AccountSecurity locale={locale} />}
      </details>
    </section>
  )
}
