import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { isManualPilotApprovalEligible } from '@/lib/payments/manual-payment-governance'
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences'
import { AdminTimestamp } from './AdminTimestamp'
import { AdminConfirmDialog } from './AdminConfirmDialog'
import { buildAdminContextHeaders } from '@/lib/admin/admin-fetch'
import type { Locale } from '@/i18n/index'
import {
  DEFAULT_OVERRIDE_POLICIES,
  type AuthorizationQueueCounts,
  type AuthorizationQueueItem,
  type AuthorizationQueueStatus,
  type FinanceCountryFilter,
  type FinanceDataScope,
  type OverrideReasonCategory,
} from '@/lib/admin/finance-coherence'

type Switches = {
  jordan_qr_payments_enabled: boolean
  pharmacy_express_payments_enabled: boolean
  global_pix_mp_payments_enabled: boolean
  dispatch_engine_enabled: boolean
  whatsapp_send_enabled: boolean
  email_send_enabled: boolean
  dry_run_enabled: boolean
  updated_by: string | null
  updated_at: string | null
  switch_audit?: Record<
    string,
    {
      updated_by: string
      updated_by_name?: string | null
      updated_at: string
      reason: string | null
    }
  >
}

type PharmacyPayment = {
  id: string
  request_id: string
  care_country?: string | null
  amount_minor: number
  currency: string
  status: string
  provider: string
  payment_mode: string | null
  manual_approval_pending: boolean
  request_status: string | null
  provider_payment_id: string | null
  metadata?: Record<string, unknown> | null
  assigned_doctor_id: string | null
  jordan_commission_minor: number | null
  commission_explanation_es?: string
  commission_explanation_pt?: string
  is_test_data?: boolean
  manual_override_details?: {
    by: string
    at: string | null
    reason: string | null
    evidence_reference: string | null
  } | null
  created_at: string
}

type SwitchKey = Exclude<keyof Switches, 'updated_by' | 'updated_at' | 'switch_audit'>

const SWITCHES: {
  key: SwitchKey
  labelEs: string
  labelPt: string
  descriptionEs: string
  descriptionPt: string
  flows: string
  inFlight: string
}[] = [
  {
    key: 'jordan_qr_payments_enabled',
    labelEs: 'Pagos QR Jordan',
    labelPt: 'Pagamentos QR Jordan',
    descriptionEs: 'Autoriza la creación de nuevos checkouts QR del partner JORDAN.',
    descriptionPt: 'Autoriza a criação de novos checkouts QR do parceiro JORDAN.',
    flows: 'POST /api/pharmacy/dispatch/payment/create (AR/BR + partner JORDAN).',
    inFlight: 'Los pagos existentes mantienen su estado; apagarlo solo bloquea nuevos checkouts.',
  },
  {
    key: 'pharmacy_express_payments_enabled',
    labelEs: 'Pagos Farmacias Express',
    labelPt: 'Pagamentos Farmácia Express',
    descriptionEs: 'Habilita la creación de cobros del flujo de despacho farmacéutico.',
    descriptionPt: 'Habilita a criação de cobranças do fluxo de despacho farmacêutico.',
    flows: 'POST /api/pharmacy/dispatch/payment/create para solicitudes AR y BR.',
    inFlight: 'No cancela preferencias existentes ni consultas ya asignadas.',
  },
  {
    key: 'global_pix_mp_payments_enabled',
    labelEs: 'Pasarela Global PIX / MercadoPago',
    labelPt: 'Gateway Global PIX / MercadoPago',
    descriptionEs: 'Habilita la creación de nuevas preferencias MercadoPago del checkout.',
    descriptionPt: 'Habilita a criação de novas preferências MercadoPago no checkout.',
    flows: 'Checkout MLB (BR) y broker MLA (AR).',
    inFlight: 'No revierte pagos confirmados ni cancela preferencias ya creadas.',
  },
  {
    key: 'dispatch_engine_enabled',
    labelEs: 'Motor de Despacho de Guardia',
    labelPt: 'Motor de Despacho de Plantão',
    descriptionEs: 'Pausa o reanuda la emisión de nuevas ofertas a médicos de guardia.',
    descriptionPt: 'Pausa ou retoma a emissão de novas ofertas a médicos de plantão.',
    flows: 'public.match_dispatch_doctors valida este interruptor antes de emitir ofertas.',
    inFlight: 'No cancela consultas asignadas ni ofertas ya emitidas.',
  },
  {
    key: 'whatsapp_send_enabled',
    labelEs: 'Envío WhatsApp',
    labelPt: 'Envio WhatsApp',
    descriptionEs: 'Autoriza entregas salientes de Growth por WhatsApp.',
    descriptionPt: 'Autoriza entregas de Growth por WhatsApp.',
    flows: 'apps/reminder-worker/src/growth-agent-worker.ts.',
    inFlight: 'Detiene nuevos envíos; mensajes ya aceptados por OpenClaw continúan.',
  },
  {
    key: 'email_send_enabled',
    labelEs: 'Envío email',
    labelPt: 'Envio de e-mail',
    descriptionEs: 'Autoriza campañas de newsletter (no afecta correos transaccionales clínicos).',
    descriptionPt: 'Autoriza campanhas de newsletter (não afeta e-mails transacionais clínicos).',
    flows: 'apps/newsletter-worker/src/index.ts (Resend/Brevo).',
    inFlight: 'Los correos transaccionales quedan fuera de este interruptor.',
  },
  {
    key: 'dry_run_enabled',
    labelEs: 'Dry run',
    labelPt: 'Dry run',
    descriptionEs: 'Growth Agent simula entregas y Newsletter Worker bloquea envíos externos.',
    descriptionPt: 'Growth Agent simula entregas e Newsletter Worker bloqueia envios externos.',
    flows: 'apps/reminder-worker y apps/newsletter-worker.',
    inFlight: 'No revierte trabajos ya procesados.',
  },
]

const REASON_CATEGORIES: Array<{ value: OverrideReasonCategory; labelEs: string; labelPt: string }> = [
  { value: 'webhook_delay', labelEs: 'Retraso o pérdida de webhook PSP', labelPt: 'Atraso ou perda de webhook PSP' },
  { value: 'manual_pix_receipt', labelEs: 'Comprobante PIX verificado manualmente', labelPt: 'Comprovante PIX verificado manualmente' },
  { value: 'psp_timeout', labelEs: 'Timeout del proveedor de pagos', labelPt: 'Timeout do provedor de pagamentos' },
  { value: 'provider_mismatch', labelEs: 'Divergencia de estado con PSP', labelPt: 'Divergência de estado com o PSP' },
  { value: 'operational_exception', labelEs: 'Excepción operativa autorizada', labelPt: 'Exceção operacional autorizada' },
  { value: 'other', labelEs: 'Otro motivo auditado', labelPt: 'Outro motivo auditado' },
]

export interface PaymentGovernancePanelProps {
  initialLocale?: Locale
  dataScope?: FinanceDataScope
  countryFilter?: FinanceCountryFilter
}

export function PaymentGovernancePanel({
  initialLocale,
  dataScope = 'production',
  countryFilter = 'ALL',
}: PaymentGovernancePanelProps = {}) {
  const { locale, timeZone, dict, isPt, formatCurrencyMinor, translateStatus, translateError } =
    useAdminPreferences({ initialLocale })

  const [switches, setSwitches] = useState<Switches | null>(null)
  const [approvals, setApprovals] = useState<AuthorizationQueueItem[]>([])
  const [approvalCounts, setApprovalCounts] = useState<AuthorizationQueueCounts>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    expired: 0,
    revoked: 0,
    slaBreached: 0,
    unassigned: 0,
    qaExcluded: 0,
  })
  const [pharmacyPayments, setPharmacyPayments] = useState<PharmacyPayment[]>([])
  const [overrideThresholds, setOverrideThresholds] = useState<Record<string, number>>({
    BRL: DEFAULT_OVERRIDE_POLICIES.BRL.dualApprovalThresholdMinor,
    ARS: DEFAULT_OVERRIDE_POLICIES.ARS.dualApprovalThresholdMinor,
    USD: DEFAULT_OVERRIDE_POLICIES.USD.dualApprovalThresholdMinor,
  })

  // Authorization queue filter state
  const [queueStatus, setQueueStatus] = useState<AuthorizationQueueStatus | 'all'>('pending')
  const [queueDomain, setQueueDomain] = useState<string>('ALL')
  const [queuePriority, setQueuePriority] = useState<string>('all')
  const [queueSort, setQueueSort] = useState<'urgency' | 'oldest' | 'newest'>('urgency')
  const [queueSearch, setQueueSearch] = useState<string>('')
  const [localScope, setLocalScope] = useState<FinanceDataScope>(dataScope)

  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  // Audited manual override modal state (before/after + mandatory reason + evidence reference)
  const [overrideTarget, setOverrideTarget] = useState<PharmacyPayment | null>(null)
  const [overrideCategory, setOverrideCategory] = useState<OverrideReasonCategory>('webhook_delay')
  const [overrideReason, setOverrideReason] = useState('')
  const [overrideEvidenceRef, setOverrideEvidenceRef] = useState('')
  const [overrideSubmitting, setOverrideSubmitting] = useState(false)

  const [confirmState, setConfirmState] = useState<null | {
    kind: 'toggle' | 'decide' | 'revoke'
    title: string
    recordLabel: string
    recordId: string
    country: string | null
    impact: string
    minReasonLength: number
    destructive?: boolean
    onExecute: (reason: string) => Promise<void>
  }>(null)
  const [confirmBusy, setConfirmBusy] = useState(false)

  useEffect(() => {
    setLocalScope(dataScope)
  }, [dataScope])

  const readJson = useCallback(
    async (url: string, init?: RequestInit) => {
      const res = await fetch(url, {
        credentials: 'include',
        ...init,
        headers: {
          ...buildAdminContextHeaders({ locale, timeZone }),
          ...(init?.headers ?? {}),
        },
      })
      return res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }))
    },
    [locale, timeZone],
  )

  const load = useCallback(async () => {
    try {
      const queueParams = new URLSearchParams({
        format: 'queue',
        status: queueStatus,
        domain: queueDomain,
        country: countryFilter,
        priority: queuePriority,
        sort: queueSort,
        dataScope: localScope,
      })
      if (queueSearch.trim()) queueParams.set('q', queueSearch.trim())

      const pharmParams = new URLSearchParams({
        dataScope: localScope,
        country: countryFilter,
      })

      const [s, a, p, o] = await Promise.all([
        readJson('/api/admin/payments/toggle'),
        readJson(`/api/admin/approvals?${queueParams.toString()}`),
        readJson(`/api/admin/finance/pharmacy-payments?${pharmParams.toString()}`),
        readJson('/api/admin/finance/overrides'),
      ])
      if (!s.success) throw s.error ?? s
      if (!a.success) throw a.error ?? a
      if (!p.success) throw p.error ?? p

      setSwitches(s.data)
      if (a.data && Array.isArray(a.data.items)) {
        setApprovals(a.data.items)
        if (a.data.counts) setApprovalCounts(a.data.counts)
      }
      setPharmacyPayments(Array.isArray(p.data) ? p.data : [])
      if (o?.success && o?.data?.policies) {
        setOverrideThresholds((prev) => {
          const nextThresholds: Record<string, number> = { ...prev }
          for (const [curr, pol] of Object.entries(
            o.data.policies as Record<string, { dualApprovalThresholdMinor?: number }>,
          )) {
            if (typeof pol.dualApprovalThresholdMinor === 'number') {
              nextThresholds[curr] = pol.dualApprovalThresholdMinor
            }
          }
          return nextThresholds
        })
      }
      setError('')
    } catch (err) {
      setError(translateError(err))
    }
  }, [
    countryFilter,
    localScope,
    queueDomain,
    queuePriority,
    queueSearch,
    queueSort,
    queueStatus,
    readJson,
    translateError,
  ])

  useEffect(() => {
    void load()
    const refresh = setInterval(() => void load(), 20000)
    return () => clearInterval(refresh)
  }, [load])

  const toggle = async (key: SwitchKey, enabled: boolean) => {
    const meta = SWITCHES.find((s) => s.key === key)
    setConfirmState({
      kind: 'toggle',
      title: dict.admin.finance.switchToggleTitle,
      recordLabel: `${isPt ? (meta?.labelPt ?? key) : (meta?.labelEs ?? key)} → ${enabled ? dict.admin.statuses.enabled : dict.admin.statuses.disabled}`,
      recordId: key,
      country: null,
      impact: dict.admin.finance.switchToggleImpact,
      minReasonLength: 12,
      destructive: true,
      onExecute: async (reason) => {
        const r = await fetch('/api/admin/payments/toggle', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...buildAdminContextHeaders({ locale, timeZone }),
          },
          body: JSON.stringify({ key, enabled, reason }),
        })
        const j = await r.json().catch(() => null)
        if (!r.ok || !j?.success) {
          setError(translateError(j?.error ?? j ?? `HTTP ${r.status}`))
          return
        }
        setNotice(
          isPt
            ? 'Interruptor atualizado e auditoria registrada.'
            : 'Interruptor actualizado y auditoría registrada.',
        )
        await load()
      },
    })
  }

  const handleAssignToMe = async (approval: AuthorizationQueueItem) => {
    setBusyId(approval.id)
    setError('')
    try {
      const r = await fetch('/api/admin/approvals', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildAdminContextHeaders({ locale, timeZone }),
        },
        body: JSON.stringify({ id: approval.id, action: 'assign' }),
      })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) {
        setError(translateError(j?.error ?? j ?? `HTTP ${r.status}`))
        return
      }
      setNotice(
        isPt
          ? 'Responsável atribuído à solicitação.'
          : 'Responsable asignado a la solicitud.',
      )
      await load()
    } finally {
      setBusyId(null)
    }
  }

  const decide = (
    approval: AuthorizationQueueItem,
    status: 'APPROVED' | 'REJECTED',
    resolutionAction?: 'reopen' | 'refund',
  ) => {
    setConfirmState({
      kind: 'decide',
      title: dict.admin.finance.approvalDecisionTitle,
      recordLabel: `${approval.summary} (${status}${resolutionAction ? ` · ${resolutionAction}` : ''})`,
      recordId: approval.id,
      country: approval.countryCode === 'UNKNOWN' ? null : approval.countryCode,
      impact:
        status === 'REJECTED'
          ? isPt
            ? 'Rejeitará a autorização com motivo obrigatório e notificará o solicitante na trilha de auditoria.'
            : 'Rechazará la autorización con motivo obligatorio y notificará al solicitante en la trilha de auditoría.'
          : dict.admin.finance.approvalDecisionImpact,
      minReasonLength: 4,
      destructive: status === 'REJECTED',
      onExecute: async (notes) => {
        const r = await fetch('/api/admin/approvals', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...buildAdminContextHeaders({ locale, timeZone }),
          },
          body: JSON.stringify({
            id: approval.id,
            decision: status,
            notes,
            ...(resolutionAction ? { resolution_action: resolutionAction } : {}),
          }),
        })
        const j = await r.json().catch(() => null)
        if (!r.ok || !j?.success) {
          setError(translateError(j?.error ?? j ?? `HTTP ${r.status}`))
          await load()
          return
        }
        const effectMsg = j?.data?.effect_summary
        setNotice(
          effectMsg ||
            (isPt
              ? 'Decisão registrada com efeito auditado.'
              : 'Decisión registrada con efecto auditado.'),
        )
        await load()
      },
    })
  }

  const revoke = (approval: AuthorizationQueueItem) => {
    setConfirmState({
      kind: 'revoke',
      title: isPt ? 'Revogar autorização aprovada' : 'Revocar autorización aprobada',
      recordLabel: approval.summary,
      recordId: approval.id,
      country: approval.countryCode === 'UNKNOWN' ? null : approval.countryCode,
      impact: isPt
        ? 'Marcará a autorização como REVOGADA, registrará o motivo e notificará o solicitante.'
        : 'Marcará la autorización como REVOCADA, registrará el motivo y notificará al solicitante.',
      minReasonLength: 6,
      destructive: true,
      onExecute: async (notes) => {
        const r = await fetch('/api/admin/approvals', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...buildAdminContextHeaders({ locale, timeZone }),
          },
          body: JSON.stringify({ id: approval.id, action: 'revoke', notes }),
        })
        const j = await r.json().catch(() => null)
        if (!r.ok || !j?.success) {
          setError(translateError(j?.error ?? j ?? `HTTP ${r.status}`))
          return
        }
        setNotice(
          isPt
            ? 'Autorização revogada e registrada em auditoria.'
            : 'Autorización revocada y registrada en auditoría.',
        )
        await load()
      },
    })
  }

  const submitManualOverride = async (event: FormEvent) => {
    event.preventDefault()
    if (!overrideTarget) return
    const reason = overrideReason.trim()
    const evidenceRef = overrideEvidenceRef.trim()
    if (reason.length < 10 || evidenceRef.length < 4) {
      setError(
        isPt
          ? 'Informe um motivo detalhado (mín. 10 caracteres) e a referência externa verificável (mín. 4 caracteres).'
          : 'Ingresá un motivo detallado (mín. 10 caracteres) y la referencia externa verificable (mín. 4 caracteres).',
      )
      return
    }
    setOverrideSubmitting(true)
    setError('')
    setNotice('')
    try {
      const r = await fetch('/api/admin/finance/pharmacy-payments', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildAdminContextHeaders({ locale, timeZone }),
        },
        body: JSON.stringify({
          action: 'manual_approve',
          payment_id: overrideTarget.id,
          reason,
          evidence_reference: evidenceRef,
          reason_category: overrideCategory,
        }),
      })
      const j = await r.json().catch(() => null)
      const result = j?.data ?? j
      if (!r.ok || !j?.success) {
        setError(translateError(j?.error ?? j ?? `HTTP ${r.status}`))
        await load()
        return
      }
      if (result?.dualApprovalRequired) {
        setNotice(
          isPt
            ? `Dupla aprovação exigida (acima de ${formatCurrencyMinor(result.thresholdMinor, result.currency)}). Solicitação criada na Fila de Autorizações para outro administrador aprovar.`
            : `Doble aprobación requerida (por encima de ${formatCurrencyMinor(result.thresholdMinor, result.currency)}). Solicitud creada en la Fila de Autorizaciones para que otro administrador la apruebe.`,
        )
      } else if (result?.status === 'approved_pending_dispatch_resolution') {
        setNotice(
          isPt
            ? 'Cobrança aprovada por exceção auditada. O despacho requer decisão na Fila de Autorizações.'
            : 'Cobro aprobado por excepción auditada. El despacho requiere decisión en la Fila de Autorizaciones.',
        )
      } else {
        setNotice(
          isPt
            ? 'Manual override auditado registrado com ajuste imutável no livro razão e despacho ativado.'
            : 'Manual override auditado registrado con asiento inmutable en libro mayor y despacho activado.',
        )
      }
      setOverrideTarget(null)
      setOverrideReason('')
      setOverrideEvidenceRef('')
      await load()
    } finally {
      setOverrideSubmitting(false)
    }
  }

  const statusBadgeClass = (status: AuthorizationQueueStatus): string => {
    switch (status) {
      case 'approved':
        return 'bg-sky-50 text-sky-800 border border-sky-200'
      case 'pending':
        return 'bg-sky-100 text-[#0284C7] border border-sky-300'
      case 'rejected':
        return 'bg-rose-50 text-rose-800 border border-rose-200'
      case 'expired':
        return 'bg-slate-100 text-slate-600 border border-slate-300'
      case 'revoked':
        return 'bg-rose-50 text-rose-700 border border-rose-200'
    }
  }

  const slaBadgeClass = (sla: AuthorizationQueueItem['slaStatus']): string => {
    if (sla === 'breached') return 'bg-rose-50 text-rose-800 border border-rose-200'
    if (sla === 'due_soon') return 'bg-sky-100 text-[#0284C7] border border-sky-300'
    if (sla === 'on_track') return 'bg-sky-50 text-sky-700 border border-sky-200'
    return 'bg-slate-100 text-slate-600 border border-slate-200'
  }

  const formatAge = (minutes: number): string => {
    if (minutes < 60) return `${minutes} min`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} h`
    return `${Math.floor(hours / 24)} d`
  }

  const overrideThresholdForTarget = overrideTarget
    ? (overrideThresholds[overrideTarget.currency.toUpperCase()] ?? 20_000)
    : 20_000
  const overrideNeedsDual =
    overrideTarget !== null && overrideTarget.amount_minor >= overrideThresholdForTarget

  return (
    <section className="space-y-6 rounded-xl border border-sky-100 bg-white p-5 shadow-xs">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          {dict.admin.finance.paymentGovernanceTitle}
        </h2>
        <p className="text-sm text-slate-600">
          {isPt
            ? 'Estado central no Supabase. Cada alteração registra operador, data/fuso e motivo.'
            : 'Estado central en Supabase. Cada cambio registra actor, fecha/huso y motivo.'}
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-[#0284C7]">
          {notice}
        </p>
      )}

      {/* Operational Switches */}
      <div className="grid gap-3 md:grid-cols-2">
        {SWITCHES.map((item) => (
          <article key={item.key} className="rounded-lg border border-slate-200 bg-white p-4">
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-slate-900">
                {isPt ? item.labelPt : item.labelEs}
              </span>
              <input
                type="checkbox"
                checked={switches?.[item.key] ?? false}
                disabled={!switches}
                onChange={(e) => void toggle(item.key, e.target.checked)}
                className="h-5 w-5 accent-[#0EA5E9]"
              />
            </label>
            <p className="mt-2 text-sm text-slate-600">
              {isPt ? item.descriptionPt : item.descriptionEs}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              <strong>{isPt ? 'Endpoints e fluxos:' : 'Endpoints y flujos:'}</strong> {item.flows}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              <strong>{isPt ? 'Operações em curso:' : 'Operaciones en curso:'}</strong> {item.inFlight}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              <strong>{isPt ? 'Última alteração:' : 'Último cambio:'}</strong>{' '}
              {switches?.switch_audit?.[item.key]?.updated_by_name ??
                switches?.switch_audit?.[item.key]?.updated_by ??
                (isPt ? 'Sem registro' : 'Sin registro')}{' '}
              ·{' '}
              <AdminTimestamp
                value={switches?.switch_audit?.[item.key]?.updated_at}
                emptyLabel={isPt ? 'Sem data' : 'Sin fecha'}
                initialLocale={locale}
              />
            </p>
          </article>
        ))}
      </div>

      {/* Authorizations Work Queue (Issue #1068) */}
      <div className="space-y-4 rounded-xl border border-sky-200 bg-sky-50/40 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {dict.admin.finance.approvalQueueTitle}
            </h2>
            <p className="text-xs text-slate-600">
              {dict.admin.finance.approvalQueueSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-sky-200 bg-white px-2.5 py-1 font-semibold text-slate-700">
              {isPt ? 'Total filtrado:' : 'Total filtrado:'} {approvalCounts.total}
            </span>
            {approvalCounts.slaBreached > 0 && (
              <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-800">
                {isPt ? 'SLA vencido:' : 'SLA vencido:'} {approvalCounts.slaBreached}
              </span>
            )}
            {approvalCounts.qaExcluded > 0 && localScope === 'production' && (
              <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 font-medium text-[#0284C7]">
                {approvalCounts.qaExcluded} QA {isPt ? 'excluídas' : 'excluidas'}
              </span>
            )}
          </div>
        </div>

        {/* Exact state counters matching the filtered queue */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['pending', isPt ? 'Pendentes' : 'Pendientes', approvalCounts.pending],
              ['approved', isPt ? 'Aprovadas' : 'Aprobadas', approvalCounts.approved],
              ['rejected', isPt ? 'Rejeitadas' : 'Rechazadas', approvalCounts.rejected],
              ['expired', isPt ? 'Expiradas' : 'Expiradas', approvalCounts.expired],
              ['revoked', isPt ? 'Revogadas' : 'Revocadas', approvalCounts.revoked],
              ['all', isPt ? 'Todas' : 'Todas', approvalCounts.total],
            ] as const
          ).map(([statusKey, label, count]) => (
            <button
              key={statusKey}
              type="button"
              onClick={() => setQueueStatus(statusKey)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                queueStatus === statusKey
                  ? 'bg-[#0EA5E9] text-white shadow-xs'
                  : 'border border-sky-200 bg-white text-slate-700 hover:bg-sky-50'
              }`}
            >
              {label} ({count})
            </button>
          ))}
        </div>

        {/* Queue filter & triage controls */}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="text"
            value={queueSearch}
            onChange={(e) => setQueueSearch(e.target.value)}
            placeholder={isPt ? 'Buscar objeto, solicitante ou ID…' : 'Buscar objeto, solicitante o ID…'}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
          />
          <select
            value={queueDomain}
            onChange={(e) => setQueueDomain(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
          >
            <option value="ALL">{isPt ? 'Todos os domínios' : 'Todos los dominios'}</option>
            <option value="money">{isPt ? 'Dinheiro / Pagamentos' : 'Dinero / Pagos'}</option>
            <option value="operations">{isPt ? 'Operações' : 'Operaciones'}</option>
            <option value="clinical">{isPt ? 'Clínico' : 'Clínico'}</option>
            <option value="infra">Infra</option>
            <option value="data">{isPt ? 'Dados' : 'Datos'}</option>
            <option value="comms">{isPt ? 'Comunicações' : 'Comunicaciones'}</option>
          </select>
          <select
            value={queuePriority}
            onChange={(e) => setQueuePriority(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
          >
            <option value="all">{isPt ? 'Todas as prioridades' : 'Todas las prioridades'}</option>
            <option value="urgent">{isPt ? 'Urgente' : 'Urgente'}</option>
            <option value="high">{isPt ? 'Alta' : 'Alta'}</option>
            <option value="normal">{isPt ? 'Normal' : 'Normal'}</option>
            <option value="low">{isPt ? 'Baixa' : 'Baja'}</option>
          </select>
          <select
            value={queueSort}
            onChange={(e) => setQueueSort(e.target.value as 'urgency' | 'oldest' | 'newest')}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
          >
            <option value="urgency">{isPt ? 'Ordenar: Urgência / SLA' : 'Ordenar: Urgencia / SLA'}</option>
            <option value="oldest">{isPt ? 'Mais antigas primeiro' : 'Más antiguas primero'}</option>
            <option value="newest">{isPt ? 'Mais recentes primeiro' : 'Más recientes primero'}</option>
          </select>
          <select
            value={localScope}
            onChange={(e) => setLocalScope(e.target.value as FinanceDataScope)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
          >
            <option value="production">{dict.admin.finance.dataScopeProduction}</option>
            <option value="qa_only">{dict.admin.finance.dataScopeQaOnly}</option>
            <option value="all">{dict.admin.finance.dataScopeAll}</option>
          </select>
        </div>

        {/* Queue list */}
        {approvals.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
            {isPt
              ? 'Nenhuma autorização encontrada para os filtros selecionados.'
              : 'No se encontraron autorizaciones para los filtros seleccionados.'}
          </p>
        ) : (
          <div className="space-y-3">
            {approvals.map((a) => {
              const payload = a.payload
              const actionType = typeof payload.action_type === 'string' ? payload.action_type : null
              const careCountry = a.countryCode === 'UNKNOWN' ? null : a.countryCode
              const isAiEval = payload.source === 'openai-governance-engine'

              return (
                <article
                  key={a.id}
                  className="rounded-lg border border-slate-200 bg-white p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${statusBadgeClass(a.status)}`}
                        >
                          {a.status}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                          {a.domain} · {a.objectType}
                        </span>
                        {careCountry && (
                          <span className="rounded bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-[#0284C7]">
                            {careCountry}
                          </span>
                        )}
                        {a.isTestData && (
                          <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            QA / TEST
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-slate-950">{a.summary}</h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${slaBadgeClass(a.slaStatus)}`}
                      >
                        {a.slaStatus === 'breached'
                          ? isPt
                            ? `SLA vencido · ${formatAge(a.ageMinutes)}`
                            : `SLA vencido · ${formatAge(a.ageMinutes)}`
                          : a.slaStatus === 'due_soon'
                            ? isPt
                              ? `SLA por vencer · ${formatAge(a.ageMinutes)}`
                              : `SLA por vencer · ${formatAge(a.ageMinutes)}`
                            : a.slaStatus === 'on_track'
                              ? isPt
                                ? `No prazo · ${formatAge(a.ageMinutes)}`
                                : `En plazo · ${formatAge(a.ageMinutes)}`
                              : isPt
                                ? 'Encerrada'
                                : 'Cerrada'}
                      </span>
                      {a.amountMinor !== null && a.currency && (
                        <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 font-semibold text-slate-900">
                          {formatCurrencyMinor(a.amountMinor, a.currency)}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="mt-2 text-xs text-slate-700">
                    <strong>{isPt ? 'Critério / Risco:' : 'Criterio / Riesgo:'}</strong> {a.riskReason}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    <strong>{isPt ? 'Solicitante:' : 'Solicitante:'}</strong> {a.proposedBy} ·{' '}
                    <strong>{isPt ? 'Responsável:' : 'Responsable:'}</strong>{' '}
                    {a.assignedToName ?? (isPt ? 'Não atribuído' : 'Sin asignar')} ·{' '}
                    <strong>{isPt ? 'Objeto:' : 'Objeto:'}</strong>{' '}
                    <span className="font-mono">{a.objectId ?? a.id.slice(0, 8)}</span> ·{' '}
                    <AdminTimestamp value={a.createdAt} recordCountry={careCountry} initialLocale={locale} />
                  </p>
                  {a.expiresAt && (
                    <p className="mt-1 text-xs text-slate-500">
                      <strong>{isPt ? 'Validade:' : 'Vigencia:'}</strong>{' '}
                      <AdminTimestamp value={a.expiresAt} recordCountry={careCountry} initialLocale={locale} /> ·{' '}
                      {a.expiryConsequence}
                    </p>
                  )}

                  {a.effectSummary && (
                    <p className="mt-2 rounded-lg border border-sky-100 bg-sky-50 px-3 py-1.5 text-xs text-slate-700">
                      <strong>{isPt ? 'Efeito verificável:' : 'Efecto verificable:'}</strong>{' '}
                      {a.effectSummary}
                    </p>
                  )}

                  {a.reviewNotes && (
                    <p className="mt-1 text-xs text-slate-600">
                      <strong>{isPt ? 'Notas de revisão:' : 'Notas de revisión:'}</strong>{' '}
                      {a.reviewNotes} ({a.reviewedByName ?? a.reviewedBy ?? 'Admin'})
                    </p>
                  )}

                  {/* Actions */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {a.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === a.id}
                          onClick={() => void handleAssignToMe(a)}
                          className="rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-50 disabled:opacity-50"
                        >
                          {a.assignedTo
                            ? isPt
                              ? 'Reatribuir para mim'
                              : 'Reasignarme'
                            : isPt
                              ? 'Assumir responsável'
                              : 'Asignarme'}
                        </button>

                        {actionType === 'expired_paid_dispatch' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => decide(a, 'APPROVED', 'reopen')}
                              className="rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0284C7]"
                            >
                              {isPt ? 'Aprovar e reabrir 15 min' : 'Aprobar y reabrir 15 min'}
                            </button>
                            {['BR', 'AR'].includes(careCountry ?? '') && (
                              <button
                                type="button"
                                onClick={() => decide(a, 'APPROVED', 'refund')}
                                className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                              >
                                {isPt ? 'Aprovar reembolso' : 'Aprobar reembolso'}
                              </button>
                            )}
                          </>
                        ) : actionType === 'cancelled_paid_dispatch' ? (
                          ['BR', 'AR'].includes(careCountry ?? '') ? (
                            <button
                              type="button"
                              onClick={() => decide(a, 'APPROVED', 'refund')}
                              className="rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0284C7]"
                            >
                              {isPt ? 'Aprovar reembolso' : 'Aprobar reembolso'}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">
                              {isPt
                                ? 'País não suportado para reembolso automático.'
                                : 'País no soportado para reembolso automático.'}
                            </span>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => decide(a, 'APPROVED')}
                            className="rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0284C7]"
                          >
                            {isAiEval
                              ? isPt
                                ? 'Aprovar avaliação'
                                : 'Aprobar evaluación'
                              : isPt
                                ? 'Autorizar e executar'
                                : 'Autorizar y ejecutar'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => decide(a, 'REJECTED')}
                          className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          {isPt ? 'Rejeitar com motivo' : 'Rechazar con motivo'}
                        </button>
                      </>
                    )}

                    {a.status === 'approved' && (
                      <button
                        type="button"
                        onClick={() => revoke(a)}
                        className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        {isPt ? 'Revogar autorização' : 'Revocar autorización'}
                      </button>
                    )}

                    {a.status === 'expired' && (
                      <span className="text-xs font-medium text-slate-500">
                        {isPt
                          ? 'Expirada — bloqueada para execução sem efeito operacional.'
                          : 'Expirada — bloqueada para ejecución sin efecto operativo.'}
                      </span>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {/* Pharmacy Express / Jordan Payments + Audited Manual Override */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {isPt ? 'Cobranças Farmácia Express / Jordan' : 'Cobros de Farmacia Express / Jordan'}
            </h2>
            <p className="text-xs text-slate-500">
              {isPt
                ? 'Override manual restrito a admin/platform_admin com motivo obrigatório, evidência externa e dupla aprovação acima do limite.'
                : 'Manual override restringido a admin/platform_admin con motivo obligatorio, evidencia externa y doble aprobación sobre el límite.'}
            </p>
          </div>
          <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#0284C7]">
            {pharmacyPayments.length} {isPt ? 'registros' : 'registros'}
          </span>
        </div>

        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-slate-50 uppercase text-slate-600">
                <th className="p-2.5">{isPt ? 'Estado / Exceção' : 'Estado / Excepción'}</th>
                <th className="p-2.5">{isPt ? 'País / Moeda' : 'País / Moneda'}</th>
                <th className="p-2.5">{isPt ? 'Valor' : 'Monto'}</th>
                <th className="p-2.5">{isPt ? 'Comissão / Regra' : 'Comisión / Regla'}</th>
                <th className="p-2.5">Request ID</th>
                <th className="p-2.5">{isPt ? 'Médico' : 'Médico'}</th>
                <th className="p-2.5">{isPt ? 'Data e hora' : 'Fecha'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pharmacyPayments.map((p) => {
                const commNote = isPt ? p.commission_explanation_pt : p.commission_explanation_es
                return (
                  <tr key={p.id} className="hover:bg-sky-50/30">
                    <td className="p-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <span className="font-semibold text-slate-900">
                          {translateStatus(p.status)}
                        </span>
                        {p.is_test_data && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            QA / TEST
                          </span>
                        )}
                        {(p.metadata?.manual_override_by || p.manual_override_details) && (
                          <span
                            title={p.manual_override_details?.reason ?? undefined}
                            className="rounded border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#0284C7]"
                          >
                            MANUAL OVERRIDE
                          </span>
                        )}
                        {isManualPilotApprovalEligible({
                          provider: p.provider,
                          payment_mode: p.payment_mode,
                          manual_approval_pending: p.manual_approval_pending,
                          status: p.status,
                          request_status: p.request_status,
                        }) && (
                          <button
                            type="button"
                            onClick={() => {
                              setOverrideTarget(p)
                              setOverrideCategory('webhook_delay')
                              setOverrideReason('')
                              setOverrideEvidenceRef('')
                            }}
                            className="rounded border border-sky-300 bg-white px-2 py-1 text-[11px] font-semibold text-[#0284C7] hover:bg-sky-50"
                          >
                            {isPt ? 'Override Auditado' : 'Override Auditado'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="p-2.5 font-semibold text-slate-700">
                      {p.care_country ?? (p.currency === 'BRL' ? 'BR' : 'AR')} · {p.currency}
                    </td>
                    <td className="p-2.5 font-semibold text-slate-900">
                      {formatCurrencyMinor(p.amount_minor, p.currency)}
                    </td>
                    <td className="p-2.5">
                      <p className="font-semibold text-slate-900">
                        {p.jordan_commission_minor === null
                          ? '—'
                          : formatCurrencyMinor(p.jordan_commission_minor, p.currency)}
                      </p>
                      {commNote && (
                        <p className="mt-0.5 max-w-xs text-[11px] text-slate-500">{commNote}</p>
                      )}
                    </td>
                    <td className="p-2.5 font-mono text-[11px] text-slate-600">
                      {p.request_id.slice(0, 12)}…
                    </td>
                    <td className="p-2.5 text-slate-700">
                      {p.assigned_doctor_id
                        ? `${p.assigned_doctor_id.slice(0, 8)}…`
                        : isPt
                          ? 'Não atribuído'
                          : 'Sin asignar'}
                    </td>
                    <td className="p-2.5 text-slate-600">
                      <AdminTimestamp
                        value={p.created_at}
                        recordCountry={p.currency === 'BRL' ? 'BR' : p.currency === 'ARS' ? 'AR' : null}
                        initialLocale={locale}
                      />
                    </td>
                  </tr>
                )
              })}
              {pharmacyPayments.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-slate-500">
                    {isPt
                      ? 'Sem pagamentos de farmácia registrados para os filtros atuais.'
                      : 'Sin pagos de farmacia registrados para los filtros actuales.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audited Manual Override Modal (Before/After + Mandatory Reason + Evidence Reference + Dual Approval Notice) */}
      {overrideTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="audited-override-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-xl rounded-xl border border-sky-200 bg-white p-6 shadow-xl">
            <h3 id="audited-override-title" className="text-lg font-semibold text-slate-950">
              {dict.admin.finance.manualOverrideTitle}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              {dict.admin.finance.manualOverrideImpact}
            </p>

            {/* Before / After Diff Preview */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="font-bold uppercase tracking-wide text-slate-500">
                  {isPt ? 'Antes (Original preservado)' : 'Antes (Original preservado)'}
                </p>
                <p className="mt-1 text-slate-800">
                  {isPt ? 'Estado:' : 'Estado:'} <strong>{overrideTarget.status}</strong>
                </p>
                <p className="text-slate-800">
                  {isPt ? 'Valor:' : 'Importe:'}{' '}
                  <strong>{formatCurrencyMinor(overrideTarget.amount_minor, overrideTarget.currency)}</strong>
                </p>
                <p className="font-mono text-[11px] text-slate-500">
                  PSP ID: {overrideTarget.provider_payment_id ?? 'null'}
                </p>
              </div>
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs">
                <p className="font-bold uppercase tracking-wide text-[#0284C7]">
                  {isPt ? 'Depois (Ajuste no livro razão)' : 'Después (Ajuste en libro mayor)'}
                </p>
                <p className="mt-1 text-slate-900">
                  {isPt ? 'Estado:' : 'Estado:'}{' '}
                  <strong>
                    {overrideNeedsDual
                      ? isPt
                        ? 'pending_second_approval'
                        : 'pending_second_approval'
                      : 'approved'}
                  </strong>
                </p>
                <p className="text-slate-900">
                  {isPt ? 'Lançamento:' : 'Asiento:'}{' '}
                  <strong>adjustment_compensating</strong>
                </p>
                <p className="text-[11px] text-[#0284C7]">
                  {isPt ? 'Registro original nunca é apagado.' : 'El registro original nunca se elimina.'}
                </p>
              </div>
            </div>

            {overrideNeedsDual && (
              <div className="mt-3 rounded-lg border border-sky-300 bg-sky-50 p-3 text-xs text-slate-800">
                <strong className="text-[#0284C7]">
                  {isPt ? 'Dupla aprovação obrigatória:' : 'Doble aprobación obligatoria:'}
                </strong>{' '}
                {isPt
                  ? `Este valor atinge o limite de ${formatCurrencyMinor(overrideThresholdForTarget, overrideTarget.currency)}. Ao confirmar, será criada uma solicitação pendente para outro administrador aprovar.`
                  : `Este importe alcanza el límite de ${formatCurrencyMinor(overrideThresholdForTarget, overrideTarget.currency)}. Al confirmar, se creará una solicitud pendiente para que otro administrador la apruebe.`}
              </div>
            )}

            <form onSubmit={(e) => void submitManualOverride(e)} className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                {isPt ? 'Categoria do motivo *' : 'Categoría del motivo *'}
                <select
                  value={overrideCategory}
                  onChange={(e) => setOverrideCategory(e.target.value as OverrideReasonCategory)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  {REASON_CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {isPt ? cat.labelPt : cat.labelEs}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                {isPt ? 'Referência externa verificável (E2E PIX / Recibo / Ticket PSP) *' : 'Referencia externa verificable (E2E PIX / Recibo / Ticket PSP) *'}
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={300}
                  value={overrideEvidenceRef}
                  onChange={(e) => setOverrideEvidenceRef(e.target.value)}
                  placeholder={isPt ? 'Ex.: E2E-PIX-20261223-9981 ou MP-TICKET-442' : 'Ej.: E2E-PIX-20261223-9981 o MP-TICKET-442'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                {isPt ? 'Motivo detalhado para auditoria imutável (mín. 10 caracteres) *' : 'Motivo detallado para auditoría inmutable (mín. 10 caracteres) *'}
                <textarea
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={3}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder={
                    isPt
                      ? 'Explique por que o fluxo automático não concluiu e qual evidência comprova o pagamento.'
                      : 'Explicá por qué el flujo automático no completó y qué evidencia comprueba el pago.'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
                />
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={overrideSubmitting}
                  onClick={() => setOverrideTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {isPt ? 'Cancelar' : 'Cancelar'}
                </button>
                <button
                  type="submit"
                  disabled={
                    overrideSubmitting ||
                    overrideReason.trim().length < 10 ||
                    overrideEvidenceRef.trim().length < 4
                  }
                  className="rounded-lg bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
                >
                  {overrideSubmitting
                    ? isPt
                      ? 'Registrando…'
                      : 'Registrando…'
                    : overrideNeedsDual
                      ? isPt
                        ? 'Enviar para dupla aprovação'
                        : 'Enviar a doble aprobación'
                      : isPt
                        ? 'Confirmar Override Auditado'
                        : 'Confirmar Override Auditado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AdminConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title ?? ''}
        recordLabel={confirmState?.recordLabel ?? ''}
        recordId={confirmState?.recordId ?? null}
        country={confirmState?.country ?? null}
        impact={confirmState?.impact ?? ''}
        requireReason={true}
        minReasonLength={confirmState?.minReasonLength ?? 10}
        destructive={confirmState?.destructive}
        busy={confirmBusy}
        initialLocale={locale}
        onCancel={() => !confirmBusy && setConfirmState(null)}
        onConfirm={async (reason) => {
          if (!confirmState) return
          setConfirmBusy(true)
          try {
            await confirmState.onExecute(reason)
            setConfirmState(null)
          } finally {
            setConfirmBusy(false)
          }
        }}
      />
    </section>
  )
}
