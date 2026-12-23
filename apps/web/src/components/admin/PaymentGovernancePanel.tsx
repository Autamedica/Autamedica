import { useEffect, useState } from 'react'
import { isManualPilotApprovalEligible } from '@/lib/payments/manual-payment-governance'
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences'
import { AdminTimestamp } from './AdminTimestamp'
import { AdminConfirmDialog } from './AdminConfirmDialog'
import { buildAdminContextHeaders } from '@/lib/admin/admin-fetch'
import type { Locale } from '@/i18n/index'

type Switches = {
 jordan_qr_payments_enabled:boolean
 pharmacy_express_payments_enabled:boolean
 global_pix_mp_payments_enabled:boolean
 dispatch_engine_enabled:boolean
 whatsapp_send_enabled:boolean
 email_send_enabled:boolean
 dry_run_enabled:boolean
 updated_by:string|null
 updated_at:string|null
 switch_audit?:Record<string,{updated_by:string;updated_by_name?:string|null;updated_at:string;reason:string|null}>
}
type PharmacyPayment = {id:string;request_id:string;amount_minor:number;currency:string;status:string;provider:string;payment_mode:string|null;manual_approval_pending:boolean;request_status:string|null;provider_payment_id:string|null;metadata?:Record<string,unknown>|null;assigned_doctor_id:string|null;jordan_commission_minor:number|null;created_at:string}
type Approval = { id:string; status:string; domain:string; proposed_by:string; summary:string; risk_reason:string; impact_scope:string; created_at:string; payload?:{action_type?:string;risk_level?:string;recommendation?:string;operation_summary?:string;source?:string;care_country?:string|null} }
type SwitchKey = Exclude<keyof Switches,'updated_by'|'updated_at'|'switch_audit'>
const SWITCHES: {key:SwitchKey;label:string;description:string;flows:string;inFlight:string}[] = [
 {key:'jordan_qr_payments_enabled',label:'Pagos QR Jordan',description:'Autoriza la creación de nuevos checkouts QR del partner JORDAN.',flows:'POST /api/pharmacy/dispatch/payment/create. Exige solicitud AR o BR y partner JORDAN; este checkout también requiere activos los controles Farmacias Express y MercadoPago.',inFlight:'Los pagos pending/approved existentes siguen devolviendo su checkout/estado. Apagarlo bloquea únicamente la creación de un nuevo checkout; no revierte pagos ni corta consultas.'},
 {key:'pharmacy_express_payments_enabled',label:'Pagos Farmacias Express',description:'Habilita la creación de cobros del flujo de despacho farmacéutico.',flows:'POST /api/pharmacy/dispatch/payment/create para solicitudes AR y BR; actúa como una de las tres condiciones de apertura del checkout.',inFlight:'Los pagos pending/approved existentes siguen devolviendo su checkout/estado. No cancela preferencias existentes ni consultas asignadas.'},
 {key:'global_pix_mp_payments_enabled',label:'Pasarela Global PIX / MercadoPago',description:'Habilita la creación de nuevas preferencias MercadoPago del checkout QR.',flows:'POST /api/pharmacy/dispatch/payment/create crea preferencias MLB (/api/payments/mercadopago/webhook) para BR y MLA (/api/ops/mercadopago/argentina-broker + argentina-webhook) para AR.',inFlight:'Los pagos pending/approved existentes siguen devolviendo su checkout/estado. No revierte pagos confirmados ni cancela preferencias ya creadas.'},
 {key:'dispatch_engine_enabled',label:'Motor de Despacho de Guardia',description:'Pausa o reanuda la emisión de nuevas ofertas a médicos de guardia.',flows:'public.match_dispatch_doctors valida este interruptor antes de emitir ofertas, incluidas las llamadas de triggers y reintentos.',inFlight:'Pausar detiene nuevas ofertas; no cancela consultas asignadas ni ofertas que ya fueron emitidas.'},
 {key:'whatsapp_send_enabled',label:'Envío WhatsApp',description:'Autoriza entregas salientes de Growth por WhatsApp.',flows:'apps/reminder-worker/src/growth-agent-worker.ts: valida el switch antes de sendMessageWithFallback hacia OpenClaw.',inFlight:'Los nuevos envíos se detienen en la comprobación previa. Un mensaje ya aceptado por OpenClaw no puede retirarse desde Admin.'},
 {key:'email_send_enabled',label:'Envío email',description:'Autoriza campañas de newsletter, no los correos transaccionales clínicos o de cuenta.',flows:'apps/newsletter-worker/src/index.ts: sendViaResend y sendViaBrevo, con comprobación previa al envío a Resend/Brevo.',inFlight:'No se inician nuevos envíos de campañas. Los mensajes/campañas ya aceptados por el proveedor continúan; los correos transaccionales quedan fuera de este interruptor.'},
 {key:'dry_run_enabled',label:'Dry run',description:'Growth Agent simula entregas; Newsletter Worker bloquea llamadas a proveedores mientras el modo está activo.',flows:'apps/reminder-worker/src/growth-agent-worker.ts y apps/newsletter-worker/src/index.ts; se vuelve a consultar antes de entregar.',inFlight:'No revierte trabajos ya procesados. Mientras esté activo no salen campañas externas; Growth registra el resultado simulado.'},
]
export function PaymentGovernancePanel({ initialLocale }: { initialLocale?: Locale } = {}){
 const { locale, timeZone, dict, isPt, formatCurrencyMinor, translateStatus, translateError } = useAdminPreferences({ initialLocale })
 const [switches,setSwitches]=useState<Switches|null>(null)
 const [approvals,setApprovals]=useState<Approval[]>([])
 const [pharmacyPayments,setPharmacyPayments]=useState<PharmacyPayment[]>([])
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [confirmState,setConfirmState]=useState<null | {
  kind: 'toggle' | 'manual_approve' | 'decide'
  title: string
  recordLabel: string
  recordId: string
  country: string | null
  impact: string
  minReasonLength: number
  onExecute: (reason: string) => Promise<void>
 }>(null)
 const [confirmBusy,setConfirmBusy]=useState(false)
 const readJson = async (url: string, init?: RequestInit) => {
  const res = await fetch(url, { credentials: 'include', ...init, headers: { ...buildAdminContextHeaders({ locale, timeZone }), ...(init?.headers ?? {}) } })
  return res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }))
}
 const load=async()=>{
  try{
   const [s,a,p]=await Promise.all([
    readJson('/api/admin/payments/toggle'),
    readJson('/api/admin/approvals?status=pending'),
    readJson('/api/admin/finance/pharmacy-payments'),
   ])
   if(!s.success) throw s.error??s
   if(!a.success) throw a.error??a
   if(!p.success) throw p.error??p
   setSwitches(s.data); setApprovals(a.data); setPharmacyPayments(p.data)
   setError('')
  }catch(err){setError(translateError(err))}
 }
 useEffect(()=>{void load();const refresh=setInterval(()=>void load(),15000);return ()=>clearInterval(refresh)},[])
 const toggle=async(key:SwitchKey,enabled:boolean)=>{
  const meta = SWITCHES.find((s) => s.key === key)
  setConfirmState({
   kind: 'toggle',
   title: dict.admin.finance.switchToggleTitle,
   recordLabel: `${meta?.label ?? key} → ${enabled ? dict.admin.statuses.enabled : dict.admin.statuses.disabled}`,
   recordId: key,
   country: null,
   impact: dict.admin.finance.switchToggleImpact,
   minReasonLength: 12,
   onExecute: async (reason) => {
    const r=await fetch('/api/admin/payments/toggle',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json',...buildAdminContextHeaders({ locale, timeZone })},body:JSON.stringify({key,enabled,reason})})
    const j=await r.json().catch(()=>null); if(!r.ok||!j?.success){setError(translateError(j?.error??j??`HTTP ${r.status}`));return}
    setNotice(isPt ? 'Interruptor atualizado e auditoria registrada.' : 'Interruptor actualizado y auditoría registrada.')
    await load()
   },
  })
 }
 const manualApprove=async(payment:PharmacyPayment)=>{
  const country = payment.currency === 'BRL' ? 'BR' : payment.currency === 'ARS' ? 'AR' : null
  setConfirmState({
   kind: 'manual_approve',
   title: dict.admin.finance.manualOverrideTitle,
   recordLabel: `${formatCurrencyMinor(payment.amount_minor, payment.currency)} · ${payment.request_id.slice(0, 8)}`,
   recordId: payment.id,
   country,
   impact: dict.admin.finance.manualOverrideImpact,
   minReasonLength: 10,
   onExecute: async (reason) => {
    const evidence_reference=`MANUAL_OVERRIDE_${payment.id}`
    const r=await fetch('/api/admin/finance/pharmacy-payments',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json',...buildAdminContextHeaders({ locale, timeZone })},body:JSON.stringify({action:'manual_approve',payment_id:payment.id,reason,evidence_reference})})
    const j=await r.json().catch(()=>null)
    const result=j?.data??j
    if(!r.ok||!j?.success){setError(translateError(j?.error??j??`HTTP ${r.status}`));await load();return}
    if(result?.status==='approved_pending_dispatch_resolution'){
     setNotice(isPt ? 'Cobrança aprovada. O despacho requer decisão na Bandeja de Autorizações; não valide novamente.' : 'Cobro aprobado. El despacho requiere una decisión en la Bandeja de Autorizaciones; no vuelvas a validar este pago.')
    } else {
     setNotice(isPt ? 'Pagamento manual aprovado e despacho ativado.' : 'Pago manual aprobado y despacho activado.')
    }
    await load()
   },
  })
 }
 const decide=async(approval:Approval,status:'APPROVED'|'REJECTED',resolutionAction?:'reopen'|'refund')=>{
  setConfirmState({
   kind: 'decide',
   title: dict.admin.finance.approvalDecisionTitle,
   recordLabel: `${approval.summary} (${status}${resolutionAction ? ` · ${resolutionAction}` : ''})`,
   recordId: approval.id,
   country: approval.payload?.care_country ?? null,
   impact: dict.admin.finance.approvalDecisionImpact,
   minReasonLength: 4,
   onExecute: async (notes) => {
    const r=await fetch('/api/admin/approvals',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json',...buildAdminContextHeaders({ locale, timeZone })},body:JSON.stringify({id:approval.id,decision:status,notes, ...(resolutionAction ? { resolution_action: resolutionAction } : {})})})
    const j=await r.json().catch(()=>null); if(!r.ok||!j?.success){setError(translateError(j?.error??j??`HTTP ${r.status}`));return}
    await load()
   },
  })
 }
 return <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-5">
  <div><h2 className="text-lg font-semibold text-slate-900">{dict.admin.finance.paymentGovernanceTitle}</h2><p className="text-sm text-slate-500">{isPt ? 'Estado central no Supabase. Cada alteração registra operador, data/fuso e motivo.' : 'Estado central en Supabase. Cada cambio registra actor, fecha/huso y motivo.'}</p></div>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {notice&&<p role="status" className="text-sm text-emerald-700">{notice}</p>}
  <div className="grid gap-3 md:grid-cols-2">
   {SWITCHES.map(item=><article key={item.key} className="rounded-lg border p-4">
    <label className="flex items-center justify-between gap-3"><span className="text-sm font-semibold">{item.label}</span><input type="checkbox" checked={switches?.[item.key]??false} disabled={!switches} onChange={e=>void toggle(item.key,e.target.checked)} className="h-5 w-5"/></label>
    <p className="mt-2 text-sm text-slate-600">{item.description}</p>
    <p className="mt-2 text-xs text-slate-500"><strong>{isPt ? 'Endpoints e fluxos:' : 'Endpoints y flujos:'}</strong> {item.flows}</p>
    <p className="mt-1 text-xs text-slate-500"><strong>{isPt ? 'Operações em curso:' : 'Operaciones en curso:'}</strong> {item.inFlight}</p>
    <p className="mt-2 text-xs text-slate-500"><strong>{isPt ? 'Última alteração:' : 'Último cambio:'}</strong> {switches?.switch_audit?.[item.key]?.updated_by_name??switches?.switch_audit?.[item.key]?.updated_by??(isPt ? 'Sem registro' : 'Sin registro')} · <AdminTimestamp value={switches?.switch_audit?.[item.key]?.updated_at} emptyLabel={isPt ? 'Sem data' : 'Sin fecha'} initialLocale={locale} /></p>
   </article>)}
  </div>
  <div><h2 className="text-lg font-semibold text-slate-900">{isPt ? 'Bandeja de Autorizações' : 'Bandeja de Autorizaciones'}</h2>
   {approvals.length===0?<p className="mt-2 text-sm text-slate-500">{isPt ? 'Não há decisões pendentes.' : 'No hay decisiones pendientes.'}</p>:<div className="mt-3 space-y-3">{approvals.map(a=><article key={a.id} className="rounded-lg border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{a.summary}</strong><span className="text-xs uppercase text-amber-700">{a.domain}</span></div><p className="mt-1 text-sm text-slate-600">{a.risk_reason}</p>{a.payload?.operation_summary&&<p className="mt-2 text-sm text-slate-700"><strong>{isPt ? 'Solicitação original:' : 'Solicitud original:'}</strong> {a.payload.operation_summary}</p>}{a.payload?.recommendation&&<p className="mt-2 text-sm text-slate-700"><strong>{isPt ? 'Recomendação de IA:' : 'Recomendación de IA:'}</strong> {a.payload.recommendation}</p>}{a.payload?.risk_level&&<p className="mt-2 text-xs font-semibold uppercase text-amber-700">{isPt ? 'Risco classificado:' : 'Riesgo clasificado:'} {a.payload.risk_level}</p>}<p className="text-xs text-slate-500">{isPt ? 'Proposto por' : 'Propuesto por'} {a.proposed_by} · {isPt ? 'Impacto:' : 'Impacto:'} {a.impact_scope} · <AdminTimestamp value={a.created_at} recordCountry={a.payload?.care_country ?? null} initialLocale={locale} /></p>{a.payload?.source==='openai-governance-engine'&&<p className="mt-2 rounded bg-slate-50 p-2 text-xs text-slate-600">{isPt ? 'A decisão registra a revisão desta avaliação. Não executa a operação proposta.' : 'La decisión registra la revisión de esta evaluación. No ejecuta la operación propuesta.'}</p>}<div className="mt-3 flex flex-wrap gap-2">{a.payload?.action_type==='expired_paid_dispatch'?<><button onClick={()=>void decide(a,'APPROVED','reopen')} className="rounded bg-emerald-700 px-3 py-2 text-sm text-white">{isPt ? 'Aprovar e reabrir 15 min' : 'Aprobar y reabrir 15 min'}</button>{['BR','AR'].includes(a.payload?.care_country??'')?<button onClick={()=>void decide(a,'APPROVED','refund')} className="rounded bg-amber-700 px-3 py-2 text-sm text-white">{isPt ? 'Aprovar reembolso' : 'Aprobar reembolso'}</button>:<p className="rounded bg-slate-50 px-3 py-2 text-sm text-slate-600">{isPt ? 'País não suportado para reembolso automático.' : 'País no soportado para reembolso automático.'}</p>}</>:a.payload?.action_type==='cancelled_paid_dispatch'?['BR','AR'].includes(a.payload?.care_country??'')?<button onClick={()=>void decide(a,'APPROVED','refund')} className="rounded bg-amber-700 px-3 py-2 text-sm text-white">{isPt ? 'Aprovar reembolso' : 'Aprobar reembolso'}</button>:<p className="rounded bg-slate-50 px-3 py-2 text-sm text-slate-600">{isPt ? 'País não suportado para reembolso automático.' : 'País no soportado para reembolso automático.'}</p>:<button onClick={()=>void decide(a,'APPROVED')} className="rounded bg-emerald-700 px-3 py-2 text-sm text-white">{a.payload?.source==='openai-governance-engine'?(isPt ? 'Aprovar avaliação' : 'Aprobar evaluación'):(isPt ? 'Autorizar' : 'Autorizar')}</button>}<button onClick={()=>void decide(a,'REJECTED')} className="rounded bg-rose-700 px-3 py-2 text-sm text-white">{a.payload?.source==='openai-governance-engine'?(isPt ? 'Rejeitar avaliação' : 'Rechazar evaluación'):(isPt ? 'Desautorizar / Rejeitar' : 'Desautorizar / Rechazar')}</button></div></article>)}</div>}
  </div>
  <div><h2 className="text-lg font-semibold text-slate-900">{isPt ? 'Cobranças Farmácia Express / Jordan' : 'Cobros de Farmacia Express / Jordan'}</h2>
   <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="p-2">{isPt ? 'Estado' : 'Estado'}</th><th className="p-2">{isPt ? 'Valor' : 'Monto'}</th><th className="p-2">{isPt ? 'Comissão Jordan' : 'Comisión Jordan'}</th><th className="p-2">Request ID</th><th className="p-2">{isPt ? 'Médico atribuído' : 'Médico asignado'}</th><th className="p-2">{isPt ? 'Data e hora' : 'Fecha'}</th></tr></thead><tbody>
    {pharmacyPayments.map(p=><tr key={p.id} className="border-b"><td className="p-2"><div className="flex flex-col items-start gap-1"><span>{translateStatus(p.status)}</span>{p.metadata?.manual_override_by&&<span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-amber-900">[MANUAL OVERRIDE]</span>}{isManualPilotApprovalEligible({provider:p.provider,payment_mode:p.payment_mode,manual_approval_pending:p.manual_approval_pending,status:p.status,request_status:p.request_status})&&<button type="button" onClick={()=>void manualApprove(p)} className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-sky-500">{isPt ? 'Validar Pagamento Manualmente' : 'Validar Pago Manualmente'}</button>}</div></td><td className="p-2">{formatCurrencyMinor(p.amount_minor, p.currency)}</td><td className="p-2">{p.jordan_commission_minor===null?'—':formatCurrencyMinor(p.jordan_commission_minor, p.currency)}</td><td className="p-2 font-mono text-xs">{p.request_id}</td><td className="p-2">{p.assigned_doctor_id??(isPt ? 'Não atribuído' : 'Sin asignar')}</td><td className="p-2"><AdminTimestamp value={p.created_at} recordCountry={p.currency === 'BRL' ? 'BR' : p.currency === 'ARS' ? 'AR' : null} initialLocale={locale} /></td></tr>)}
    {pharmacyPayments.length===0&&<tr><td colSpan={6} className="p-3 text-slate-500">{isPt ? 'Sem pagamentos de farmácia registrados.' : 'Sin pagos de farmacia registrados.'}</td></tr>}
   </tbody></table></div>
  </div>
  <AdminConfirmDialog
   open={confirmState !== null}
   title={confirmState?.title ?? ''}
   recordLabel={confirmState?.recordLabel ?? ''}
   recordId={confirmState?.recordId ?? null}
   country={confirmState?.country ?? null}
   impact={confirmState?.impact ?? ''}
   requireReason={true}
   minReasonLength={confirmState?.minReasonLength ?? 10}
   destructive={confirmState?.kind === 'toggle'}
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
}
