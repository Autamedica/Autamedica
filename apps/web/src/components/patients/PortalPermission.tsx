import type { Locale } from '@/i18n'
import { permissionText, type PrivacyScope } from '@/lib/patients/data/portal-privacy'
import type { usePortalPrivacy } from '@/hooks/patients/usePortalPrivacy'

interface Props {
  privacy: ReturnType<typeof usePortalPrivacy>
  scope: PrivacyScope
  locale: Locale
}

export function PortalPermission({ privacy, scope, locale }: Props) {
  const pt = locale === 'pt'
  const receipt = privacy.snapshot?.receipts.find(item => item.scope === scope)
  const allowed = privacy.allowed(scope)
  return (
    <label className="flex items-start gap-3 rounded-xl border border-sky-100 bg-white p-3 text-sm leading-6 text-neutral-800">
      <input
        type="checkbox" checked={allowed}
        disabled={!privacy.snapshot || Boolean(privacy.saving)}
        onChange={event => void privacy.setPermission(scope, event.target.checked)}
        className="mt-1 size-4 shrink-0 accent-[#0EA5E9]"
      />
      <span>
        {permissionText[locale][scope]}
        {receipt && (
          <small className="mt-1 block text-neutral-600">
            {allowed ? (pt ? 'Autorizado' : 'Autorizado') : (pt ? 'Inativo' : 'Inactivo')}
            {' · '}{new Date(receipt.revokedAt ?? receipt.signedAt).toLocaleDateString(pt ? 'pt-BR' : 'es-AR')}
            {' · '}{receipt.version} · {receipt.locale.toUpperCase()}
          </small>
        )}
      </span>
    </label>
  )
}

export function PermissionError({ privacy, locale }: Omit<Props, 'scope'>) {
  if (!privacy.failed) return null
  return (
    <p className="text-sm text-neutral-800" role="alert">
      {locale === 'pt' ? 'Não foi possível confirmar as permissões.' : 'No se pudieron confirmar los permisos.'}
      {' '}<button type="button" className="font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2 hover:text-neutral-700" onClick={() => void privacy.refresh()}>
        {locale === 'pt' ? 'Tentar novamente' : 'Reintentar'}
      </button>
    </p>
  )
}
