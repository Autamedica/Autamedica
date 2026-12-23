import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import QRCode from 'qrcode'
import { fetchAdminJson } from '@/lib/admin/admin-fetch'
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences'
import { AdminTimestamp } from './AdminTimestamp'
import { AdminConfirmDialog } from './AdminConfirmDialog'
import type { Locale } from '@/i18n/index'
import {
  buildAcrylicQrPrintDocument,
  buildPharmacyQrSolicitudUrl,
  type JordanCareCountry,
} from '@/lib/admin/jordan-qr-helpers'

type PharmacyOption = {
  id: string
  name: string
  license_number: string
  care_country: JordanCareCountry | null
  active: boolean
  created_at: string
}

type AcrylicQrRecord = {
  id: string
  pharmacy_id: string
  label: string
  source_code: string
  active: boolean
  created_at: string
  revoked_at: string | null
}

type CreatedQrPreview = {
  qrId: string
  pharmacyName: string
  label: string
  careCountry: JordanCareCountry
  partnerCode: string | null
  url: string
  pngDataUrl: string
  svgMarkup: string
}

function sanitizeFileSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'qr'
}

export function PharmacyAcrylicQrManager({ initialLocale }: { initialLocale?: Locale } = {}) {
  const { locale, dict, isPt } = useAdminPreferences({ initialLocale })
  const [pendingRevoke, setPendingRevoke] = useState<AcrylicQrRecord | null>(null)
  const [pharmacies, setPharmacies] = useState<PharmacyOption[]>([])
  const [qrs, setQrs] = useState<AcrylicQrRecord[]>([])
  const [pharmacyId, setPharmacyId] = useState('')
  const [careCountry, setCareCountry] = useState<JordanCareCountry>('BR')
  const [partnerCode, setPartnerCode] = useState<'JORDAN' | ''>('JORDAN')
  const [label, setLabel] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'revoked'>('all')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState(false)
  const [createdPreview, setCreatedPreview] = useState<CreatedQrPreview | null>(null)

  const activePharmacies = useMemo(
    () => pharmacies.filter((p) => p.active),
    [pharmacies],
  )

  const pharmacyById = useMemo(
    () => new Map(pharmacies.map((p) => [p.id, p])),
    [pharmacies],
  )

  const filteredQrs = useMemo(() => {
    if (statusFilter === 'active') return qrs.filter((item) => item.active)
    if (statusFilter === 'revoked') return qrs.filter((item) => !item.active)
    return qrs
  }, [qrs, statusFilter])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [pharmacyList, qrList] = await Promise.all([
        fetchAdminJson<PharmacyOption[]>('/api/admin/pharmacy/pharmacies'),
        fetchAdminJson<AcrylicQrRecord[]>('/api/admin/pharmacy/acrylic-qr'),
      ])
      setPharmacies(pharmacyList)
      setQrs(qrList)
      setPharmacyId((current) => {
        if (current && pharmacyList.some((p) => p.id === current && p.active)) return current
        const firstActive = pharmacyList.find((p) => p.active)
        if (firstActive?.care_country === 'AR' || firstActive?.care_country === 'BR') {
          setCareCountry(firstActive.care_country)
        }
        return firstActive?.id ?? ''
      })
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el registro de QR.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handlePharmacyChange = (nextId: string) => {
    setPharmacyId(nextId)
    const selected = pharmacyById.get(nextId)
    if (selected?.care_country === 'AR' || selected?.care_country === 'BR') {
      setCareCountry(selected.care_country)
    }
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedLabel = label.trim()
    if (!pharmacyId) {
      setError('Seleccioná una farmacia activa para asociar el QR.')
      return
    }
    if (trimmedLabel.length < 2 || trimmedLabel.length > 100) {
      setError('La etiqueta debe tener entre 2 y 100 caracteres.')
      return
    }

    setBusy(true)
    setError('')
    setNotice('')
    setCopied(false)

    try {
      const created = await fetchAdminJson<{
        qr: AcrylicQrRecord
        token: string
        qrParam: string
      }>('/api/admin/pharmacy/acrylic-qr', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          pharmacy_id: pharmacyId,
          label: trimmedLabel,
        }),
      })

      const url = buildPharmacyQrSolicitudUrl({
        token: created.token,
        careCountry,
        partnerCode: partnerCode || null,
      })

      const [pngDataUrl, svgMarkup] = await Promise.all([
        QRCode.toDataURL(url, {
          width: 512,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#0f172a', light: '#ffffff' },
        }),
        QRCode.toString(url, {
          type: 'svg',
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#0f172a', light: '#ffffff' },
        }),
      ])

      const pharmacyName = pharmacyById.get(pharmacyId)?.name ?? 'Farmacia AutaMedica'
      setCreatedPreview({
        qrId: created.qr.id,
        pharmacyName,
        label: created.qr.label,
        careCountry,
        partnerCode: partnerCode || null,
        url,
        pngDataUrl,
        svgMarkup,
      })
      setLabel('')
      setNotice('QR acrílico generado. Descargá o imprimí ahora: el token no se vuelve a mostrar.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el QR.')
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async (qr: AcrylicQrRecord) => {
    if (!window.confirm(`¿Revocar el QR "${qr.label}"? Los escaneos con este token dejarán de abrir solicitudes.`)) {
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await fetchAdminJson<AcrylicQrRecord>('/api/admin/pharmacy/acrylic-qr', {
        method: 'POST',
        body: JSON.stringify({ action: 'revoke', qr_id: qr.id }),
      })
      if (createdPreview?.qrId === qr.id) {
        setCreatedPreview(null)
      }
      setNotice(`QR "${qr.label}" revocado.`)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo revocar el QR.')
    } finally {
      setBusy(false)
    }
  }

  const copyUrl = async () => {
    if (!createdPreview) return
    try {
      await navigator.clipboard.writeText(createdPreview.url)
      setCopied(true)
      setNotice('Enlace copiado al portapapeles.')
    } catch {
      setError('No se pudo copiar automáticamente; copiá la URL desde el cuadro de texto.')
    }
  }

  const downloadPng = () => {
    if (!createdPreview) return
    const link = document.createElement('a')
    link.href = createdPreview.pngDataUrl
    link.download = `qr-${createdPreview.careCountry.toLowerCase()}-${sanitizeFileSlug(createdPreview.label)}.png`
    link.click()
  }

  const downloadSvg = () => {
    if (!createdPreview) return
    const blob = new Blob([createdPreview.svgMarkup], { type: 'image/svg+xml;charset=utf-8' })
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = `qr-${createdPreview.careCountry.toLowerCase()}-${sanitizeFileSlug(createdPreview.label)}.svg`
    link.click()
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }

  const printAcrylicCard = () => {
    if (!createdPreview) return
    const html = buildAcrylicQrPrintDocument({
      pharmacyName: createdPreview.pharmacyName,
      label: createdPreview.label,
      careCountry: createdPreview.careCountry,
      partnerCode: createdPreview.partnerCode,
      url: createdPreview.url,
      svgMarkup: createdPreview.svgMarkup,
    })
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    iframe.srcdoc = html
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus()
        iframe.contentWindow?.print()
      } finally {
        setTimeout(() => iframe.remove(), 1500)
      }
    }
    document.body.appendChild(iframe)
  }

  const activeCount = qrs.filter((item) => item.active).length

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">QR Acrílicos · Farmacia Express &amp; Jordan</h2>
          <p className="text-sm text-slate-500">
            Genera credenciales opacas SHA-256 sobre <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">/api/admin/pharmacy/acrylic-qr</code> para puntos físicos AR/BR.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700">
            Farmacias activas: {activePharmacies.length}
          </span>
          <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-800">
            QRs activos: {activeCount}
          </span>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      <form onSubmit={(e) => void handleCreate(e)} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-12">
        <label className="space-y-1 md:col-span-4">
          <span className="block text-xs font-semibold text-slate-700">Farmacia origen</span>
          <select
            value={pharmacyId}
            onChange={(e) => handlePharmacyChange(e.target.value)}
            disabled={loading || busy || activePharmacies.length === 0}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {activePharmacies.length === 0 && <option value="">Sin farmacias activas registradas</option>}
            {activePharmacies.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.care_country ? `(${p.care_country})` : ''} · {p.license_number}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 md:col-span-2">
          <span className="block text-xs font-semibold text-slate-700">País destino</span>
          <select
            value={careCountry}
            onChange={(e) => setCareCountry(e.target.value as JordanCareCountry)}
            disabled={busy}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="BR">BR · Brasil</option>
            <option value="AR">AR · Argentina</option>
          </select>
        </label>

        <label className="space-y-1 md:col-span-2">
          <span className="block text-xs font-semibold text-slate-700">Partner</span>
          <select
            value={partnerCode}
            onChange={(e) => setPartnerCode(e.target.value as 'JORDAN' | '')}
            disabled={busy}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="JORDAN">JORDAN (ref=JORDAN)</option>
            <option value="">Directo (sin ref)</option>
          </select>
        </label>

        <label className="space-y-1 md:col-span-4">
          <span className="block text-xs font-semibold text-slate-700">Etiqueta del mostrador / QR</span>
          <div className="flex gap-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              disabled={busy || activePharmacies.length === 0}
              minLength={2}
              maxLength={100}
              required
              placeholder="Ej.: Mostrador Jordan BR 01"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy || activePharmacies.length === 0 || label.trim().length < 2}
              className="shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? 'Generando…' : 'Crear QR'}
            </button>
          </div>
        </label>
      </form>

      {createdPreview && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50/60 p-4">
          <div className="flex flex-wrap items-start gap-5">
            <div className="rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
              <img
                src={createdPreview.pngDataUrl}
                alt={`QR ${createdPreview.label}`}
                className="h-44 w-44"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <span className="inline-block rounded bg-amber-200 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-950">
                  Credencial única · Guardar ahora
                </span>
                <h3 className="mt-1 text-base font-semibold text-slate-900">
                  {createdPreview.pharmacyName} · {createdPreview.label}
                </h3>
                <p className="text-xs text-slate-600">
                  País: <strong>{createdPreview.careCountry}</strong> · Partner:{' '}
                  <strong>{createdPreview.partnerCode ?? 'Directo'}</strong>. El backend almacena únicamente el hash SHA-256; al cerrar o recargar no se podrá recuperar este token plano.
                </p>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700" htmlFor="generated-qr-url">
                  URL codificada en el QR
                </label>
                <input
                  id="generated-qr-url"
                  type="text"
                  readOnly
                  value={createdPreview.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyUrl()}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {copied ? 'Copiado' : 'Copiar enlace'}
                </button>
                <button
                  type="button"
                  onClick={downloadPng}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Descargar PNG
                </button>
                <button
                  type="button"
                  onClick={downloadSvg}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Descargar SVG
                </button>
                <button
                  type="button"
                  onClick={printAcrylicCard}
                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Imprimir tarjeta acrílica
                </button>
                <button
                  type="button"
                  onClick={() => setCreatedPreview(null)}
                  className="ml-auto rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800"
                >
                  Ocultar vista previa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800">Registro histórico de QRs</h3>
          <div className="flex gap-1 text-xs">
            {([
              ['all', 'Todos'],
              ['active', 'Activos'],
              ['revoked', 'Revocados'],
            ] as const).map(([value, text]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  statusFilter === value ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {text}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="p-2.5">Etiqueta</th>
                <th className="p-2.5">Farmacia</th>
                <th className="p-2.5">Source code</th>
                <th className="p-2.5">Estado</th>
                <th className="p-2.5">Creado</th>
                <th className="p-2.5">Acción</th>
              </tr>
            </thead>
            <tbody>
              {filteredQrs.map((item) => {
                const pharmacy = pharmacyById.get(item.pharmacy_id)
                return (
                  <tr key={item.id} className="border-t">
                    <td className="p-2.5 font-medium text-slate-900">{item.label}</td>
                    <td className="p-2.5 text-slate-700">
                      {pharmacy?.name ?? item.pharmacy_id.slice(0, 8)}
                      {pharmacy?.care_country ? ` (${pharmacy.care_country})` : ''}
                    </td>
                    <td className="p-2.5 font-mono text-slate-500">{item.source_code.slice(0, 10)}…</td>
                    <td className="p-2.5">
                      {item.active ? (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">{dict.admin.statuses.active}</span>
                      ) : (
                        <span className="rounded bg-slate-200 px-2 py-0.5 font-semibold text-slate-700">
                          {dict.admin.statuses.revoked}{' '}
                          {item.revoked_at ? (
                            <>
                              · <AdminTimestamp value={item.revoked_at} mode="date" recordCountry={pharmacy?.care_country ?? null} initialLocale={locale} />
                            </>
                          ) : ''}
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 text-slate-500">
                      <AdminTimestamp value={item.created_at} recordCountry={pharmacy?.care_country ?? null} initialLocale={locale} />
                    </td>
                    <td className="p-2.5">
                      {item.active ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setPendingRevoke(item)}
                          className="rounded border border-rose-300 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          {isPt ? 'Revogar' : 'Revocar'}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
              {!loading && filteredQrs.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-slate-500">
                    {dict.admin.common.noResults}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <AdminConfirmDialog
        open={pendingRevoke !== null}
        title={dict.admin.pharmacyQr.revokeConfirmTitle}
        recordLabel={pendingRevoke?.label ?? ''}
        recordId={pendingRevoke?.id ?? null}
        country={pendingRevoke ? (pharmacyById.get(pendingRevoke.pharmacy_id)?.care_country ?? null) : null}
        impact={dict.admin.pharmacyQr.revokeConfirmImpact}
        requireReason={false}
        destructive={true}
        busy={busy}
        initialLocale={locale}
        onCancel={() => setPendingRevoke(null)}
        onConfirm={async () => {
          if (!pendingRevoke) return
          const target = pendingRevoke
          setPendingRevoke(null)
          await handleRevoke(target)
        }}
      />
    </section>
  )
}
