import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { fetchAdminJson } from '@/lib/admin/admin-fetch'
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences'
import type { Locale } from '@/i18n/index'
import {
  formatMinorAmount,
  PAYOUT_COUNTRY_CONFIG,
  type JordanCareCountry,
  type PayoutRail,
  type PayoutVerificationMethod,
} from '@/lib/admin/jordan-qr-helpers'

type JordanReferralsSummary = {
  partner: string
  partnerName: string
  currency: string
  referredRequests: number
  providerVerifiedEligiblePayments: number
  reversals: number
  eligibleAmountCents: number
  actualTransferCents: number | null
  transfersAutomated: boolean
  providerConfirmedIsNotBankSettled: boolean
  indicativeUnitEconomics: {
    consultationPriceCents: number
    jordanCommissionCents: number
    doctorFeeCents: number
    marginBeforeProcessingTaxSupportCents: number
    doctorFeeIsNotAccruedPayout: boolean
  }
  reportGeneratedAt: string
}

type PayoutDestinationSummary = {
  id: string
  partner_code: string
  partner_name: string
  care_country: JordanCareCountry
  currency: 'ARS' | 'BRL'
  payout_rail: PayoutRail
  destination_reference_masked: string
  account_holder_name: string
  tax_id_masked: string
  active: boolean
  verified_at: string | null
  verification_method: PayoutVerificationMethod | null
  created_at: string
}

type ReconciliationStatusRow = {
  allocation_id: string
  movement_id: string
  care_country: JordanCareCountry
  currency: 'ARS' | 'BRL'
  local_entity_type: string
  local_entity_id: string
  expected_amount_minor: number
  allocated_amount_minor: number
  reconciliation_status: 'settled' | 'reconciled' | 'pending' | 'observed'
  source_kind: 'provider_statement' | 'bank_statement'
  provider_code: string
  provider_site: 'MLA' | 'MLB' | 'BANK'
  source_verified: boolean
  external_movement_id: string
  external_payment_id: string | null
  external_reference: string | null
  created_at: string
}

type ReconcileSingleResult = {
  providerMatchedPayments: number
  verifiedStatus?: string
  eligibleCommissionCreated: boolean
  reason?: string
  paidOut: boolean
}

const STATUS_BADGE: Record<string, string> = {
  settled: 'bg-emerald-100 text-emerald-800',
  reconciled: 'bg-sky-100 text-sky-800',
  pending: 'bg-amber-100 text-amber-800',
  observed: 'bg-rose-100 text-rose-800',
}

export function JordanReconciliationPanel({ initialLocale }: { initialLocale?: Locale } = {}) {
  const { defaultCountry } = useAdminPreferences({ initialLocale })
  const [referrals, setReferrals] = useState<JordanReferralsSummary | null>(null)
  const [destinations, setDestinations] = useState<PayoutDestinationSummary[]>([])
  const [rows, setRows] = useState<ReconciliationStatusRow[]>([])
  const [countryFilter, setCountryFilter] = useState<'ALL' | JordanCareCountry>(() =>
    defaultCountry === 'AR' || defaultCountry === 'BR' ? defaultCountry : 'ALL',
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Payout destination form state
  const [destCountry, setDestCountry] = useState<JordanCareCountry>('BR')
  const [payoutRail, setPayoutRail] = useState<PayoutRail>('pix')
  const [destinationRef, setDestinationRef] = useState('')
  const [holderName, setHolderName] = useState('')
  const [taxId, setTaxId] = useState('')
  const [verificationMethod, setVerificationMethod] = useState<PayoutVerificationMethod>('provider_account_readback')
  const [verificationReference, setVerificationReference] = useState('')

  // Single webhook recovery reconciliation state
  const [reconcileRequestId, setReconcileRequestId] = useState('')
  const [reconcileResult, setReconcileResult] = useState<ReconcileSingleResult | null>(null)

  const load = useCallback(async () => {
    try {
      const countryQuery = countryFilter === 'ALL' ? '' : `&country=${countryFilter}`
      const [refSummary, reconciliation] = await Promise.all([
        fetchAdminJson<JordanReferralsSummary>('/api/admin/finance/jordan-referrals'),
        fetchAdminJson<{
          rows: ReconciliationStatusRow[]
          destinations?: PayoutDestinationSummary[]
        }>(`/api/admin/finance/jordan-reconciliation?include_destinations=1${countryQuery}`),
      ])
      setReferrals(refSummary)
      setRows(reconciliation.rows ?? [])
      setDestinations(reconciliation.destinations ?? [])
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar conciliación Jordan.')
    }
  }, [countryFilter])

  useEffect(() => {
    void load()
  }, [load])

  const handleDestCountryChange = (nextCountry: JordanCareCountry) => {
    setDestCountry(nextCountry)
    setPayoutRail(PAYOUT_COUNTRY_CONFIG[nextCountry].rails[0].value)
  }

  const handleRegisterDestination = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const cfg = PAYOUT_COUNTRY_CONFIG[destCountry]
      await fetchAdminJson('/api/admin/finance/jordan-reconciliation', {
        method: 'POST',
        body: JSON.stringify({
          action: 'register_partner_payout_destination',
          destination: {
            partner_code: 'JORDAN',
            care_country: cfg.country,
            currency: cfg.currency,
            payout_rail: payoutRail,
            destination_reference: destinationRef.trim(),
            account_holder_name: holderName.trim(),
            tax_id: taxId.trim(),
            verification_method: verificationMethod,
            verification_reference: verificationReference.trim(),
          },
        }),
      })
      setDestinationRef('')
      setTaxId('')
      setVerificationReference('')
      setNotice(`Destino de pago Jordan (${cfg.country} · ${cfg.currency}) registrado y verificado.`)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el destino de pago.')
    } finally {
      setBusy(false)
    }
  }

  const handleRecoverPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const requestId = reconcileRequestId.trim()
    if (!requestId) return
    setBusy(true)
    setError('')
    setNotice('')
    setReconcileResult(null)
    try {
      const result = await fetchAdminJson<ReconcileSingleResult>('/api/admin/finance/jordan-reconcile', {
        method: 'POST',
        body: JSON.stringify({ requestId }),
      })
      setReconcileResult(result)
      setNotice('Consulta al PSP completada.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo conciliar el despacho.')
    } finally {
      setBusy(false)
    }
  }

  const activeDestinationsCount = destinations.filter((d) => d.active).length
  const countryConfig = PAYOUT_COUNTRY_CONFIG[destCountry]

  return (
    <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Jordan · Referidos, Destinos de Pago y Conciliación</h2>
          <p className="text-sm text-slate-500">
            Supervisa elegibilidad comercial, destinos verificados AR/BR y evidencia bancaria Day 7 sin generar liquidaciones falsas.
          </p>
        </div>
        <div className="flex items-center gap-1 text-xs">
          {(['ALL', 'BR', 'AR'] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setCountryFilter(code)}
              className={`rounded-md px-2.5 py-1 font-semibold ${
                countryFilter === code ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {code === 'ALL' ? 'Todos' : code}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      {referrals && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-medium text-slate-500">Solicitudes referidas</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{referrals.referredRequests}</p>
              <p className="text-xs text-slate-500">{referrals.partnerName}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-medium text-slate-500">Pagos elegibles verificados PSP</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{referrals.providerVerifiedEligiblePayments}</p>
              <p className="text-xs text-slate-500">Reversiones: {referrals.reversals}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-medium text-slate-500">Comisión elegible acumulada</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {formatMinorAmount(referrals.eligibleAmountCents, referrals.currency)}
              </p>
              <p className="text-xs text-slate-500">
                Base indicativa BR: {formatMinorAmount(referrals.indicativeUnitEconomics.jordanCommissionCents, 'BRL')} / consulta
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-medium text-slate-500">Destinos de pago activos</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{activeDestinationsCount}</p>
              <p className="text-xs text-slate-500">
                Transferencias automáticas: {referrals.transfersAutomated ? 'Sí' : 'No (manual con comprobante)'}
              </p>
            </div>
          </div>

          {referrals.providerConfirmedIsNotBankSettled && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Separación financiera estricta: un pago confirmado en MercadoPago acredita elegibilidad en el proveedor, no acreditación bancaria en cuenta propia.
            </p>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Destinos de pago del partner (enmascarados)</h3>
            <span className="text-xs text-slate-500">{activeDestinationsCount} activos</span>
          </div>

          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="p-2">País</th>
                  <th className="p-2">Riel</th>
                  <th className="p-2">Titular</th>
                  <th className="p-2">Destino / ID fiscal</th>
                  <th className="p-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {destinations.map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="p-2 font-semibold">{d.care_country} · {d.currency}</td>
                    <td className="p-2 uppercase">{d.payout_rail}</td>
                    <td className="p-2">{d.account_holder_name}</td>
                    <td className="p-2 font-mono">
                      {d.destination_reference_masked} · Tax {d.tax_id_masked}
                    </td>
                    <td className="p-2">
                      {d.active ? (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                          Activo · {d.verification_method ?? 'verificado'}
                        </span>
                      ) : (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-slate-700">Histórico</span>
                      )}
                    </td>
                  </tr>
                ))}
                {destinations.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-3 text-center text-slate-500">
                      Aún no hay destinos de pago Jordan registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <form onSubmit={(e) => void handleRegisterDestination(e)} className="grid gap-2.5 pt-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block text-xs font-semibold text-slate-700">Jurisdicción / Moneda</span>
              <select
                value={destCountry}
                onChange={(e) => handleDestCountryChange(e.target.value as JordanCareCountry)}
                disabled={busy}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="BR">BR · BRL</option>
                <option value="AR">AR · ARS</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-semibold text-slate-700">Riel de pago</span>
              <select
                value={payoutRail}
                onChange={(e) => setPayoutRail(e.target.value as PayoutRail)}
                disabled={busy}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {countryConfig.rails.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-semibold text-slate-700">Titular de la cuenta</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
                disabled={busy}
                placeholder="Razón social o titular"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-semibold text-slate-700">CUIT / CNPJ / CPF</span>
              <input
                type="text"
                required
                minLength={8}
                maxLength={32}
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                disabled={busy}
                placeholder="Identificación fiscal (8-32)"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="block text-xs font-semibold text-slate-700">Clave PIX / CBU / Alias / Cuenta</span>
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={destinationRef}
                onChange={(e) => setDestinationRef(e.target.value)}
                disabled={busy}
                placeholder={destCountry === 'BR' ? 'Chave PIX o cuenta bancaria' : 'CBU / CVU / Alias'}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-semibold text-slate-700">Método de verificación</span>
              <select
                value={verificationMethod}
                onChange={(e) => setVerificationMethod(e.target.value as PayoutVerificationMethod)}
                disabled={busy}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="provider_account_readback">Lectura de cuenta en proveedor</option>
                <option value="signed_payout_mandate">Mandato de pago firmado</option>
                <option value="bank_microdeposit">Microdepósito bancario</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-semibold text-slate-700">Referencia de evidencia</span>
              <input
                type="text"
                required
                minLength={4}
                maxLength={300}
                value={verificationReference}
                onChange={(e) => setVerificationReference(e.target.value)}
                disabled={busy}
                placeholder="ID acta / microdepósito / ticket"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </label>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Registrar / actualizar destino verificado
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-4 rounded-lg border border-slate-200 p-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Recuperación puntual de webhook MercadoPago</h3>
            <p className="mt-1 text-xs text-slate-500">
              Consulta <code className="rounded bg-slate-100 px-1">/api/admin/finance/jordan-reconcile</code> para recuperar un pago Jordan cuyo webhook se perdió o retrasó.
            </p>
          </div>

          <form onSubmit={(e) => void handleRecoverPayment(e)} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={reconcileRequestId}
              onChange={(e) => setReconcileRequestId(e.target.value)}
              disabled={busy}
              required
              pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}"
              placeholder="UUID de dispatch_request_id"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <button
              type="submit"
              disabled={busy || !reconcileRequestId.trim()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Verificar en PSP
            </button>
          </form>

          {reconcileResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <p>Pagos coincidentes en PSP: <strong>{reconcileResult.providerMatchedPayments}</strong></p>
              {reconcileResult.verifiedStatus && <p>Estado verificado: <strong>{reconcileResult.verifiedStatus}</strong></p>}
              <p>Comisión Jordan elegible: <strong>{reconcileResult.eligibleCommissionCreated ? 'Sí' : 'No'}</strong></p>
              {reconcileResult.reason && <p>Detalle: <code className="font-mono">{reconcileResult.reason}</code></p>}
            </div>
          )}

          <div className="space-y-2 pt-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Asignaciones de conciliación Day 7 ({rows.length})
            </h4>
            <div className="max-h-64 overflow-y-auto rounded border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="p-2">País</th>
                    <th className="p-2">Estado</th>
                    <th className="p-2">Entidad</th>
                    <th className="p-2">Asignado / Esperado</th>
                    <th className="p-2">Fuente</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.allocation_id} className="border-t">
                      <td className="p-2 font-semibold">{row.care_country}</td>
                      <td className="p-2">
                        <span className={`rounded px-2 py-0.5 font-semibold ${STATUS_BADGE[row.reconciliation_status] ?? 'bg-slate-100 text-slate-700'}`}>
                          {row.reconciliation_status}
                        </span>
                      </td>
                      <td className="p-2 font-mono">{row.local_entity_type} · {row.local_entity_id.slice(0, 8)}</td>
                      <td className="p-2">
                        {formatMinorAmount(row.allocated_amount_minor, row.currency)} / {formatMinorAmount(row.expected_amount_minor, row.currency)}
                      </td>
                      <td className="p-2">{row.provider_site} · {row.source_verified ? 'Verificada' : 'Sin verificar'}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-3 text-center text-slate-500">
                        Sin movimientos bancarios o de proveedor conciliados todavía.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
