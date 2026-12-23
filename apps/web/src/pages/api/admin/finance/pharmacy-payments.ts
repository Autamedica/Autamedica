import type { APIRoute } from 'astro'
import { extractAdminAuditContext } from '@/lib/admin/audit-context'
import { withAuthRole, ADMIN_ROLES, isAuthed } from '@/lib/api-auth'
import { badRequest, internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { isManualPilotApprovalEligible, resolveManualApprovalResult } from '@/lib/payments/manual-payment-governance'

export const prerender = false

export const GET: APIRoute = async ({ request, locals }) => {
 const auth = await withAuthRole(request, ADMIN_ROLES, locals)
 if (!isAuthed(auth)) return auth
 const db = createAstroAdminClient(locals.runtime?.env) as any
 if (new URL(request.url).searchParams.get('view') === 'commissions') {
  const { data, error } = await db.from('commercial_referral_commissions')
   .select('id,dispatch_request_id,dispatch_payment_id,referral_partner_id,amount_minor,currency,status,eligible_at,reversed_at,payment_reference,paid_at')
   .order('created_at', { ascending: false }).limit(200)
  if (error) return internalError('pharmacy_commissions_unavailable')
  const partnerIds = [...new Set((data ?? []).map((row: any) => row.referral_partner_id).filter(Boolean))]
  const { data: partners } = partnerIds.length
   ? await db.from('commercial_referral_partners').select('id,display_name,code').in('id', partnerIds)
   : { data: [] }
  const partnerById = new Map<string, any>((partners ?? []).map((partner: any) => [partner.id, partner]))
  return jsonOk((data ?? []).map((row: any) => ({
   ...row,
   partner_name: partnerById.get(row.referral_partner_id)?.display_name ?? partnerById.get(row.referral_partner_id)?.code ?? 'Partner',
  })))
 }

 const {data:payments,error}=await db.from('pharmacy_dispatch_payments')
  .select('id,dispatch_request_id,amount_minor,currency,provider,status,provider_payment_id,paid_at,created_at,metadata')
  .order('created_at',{ascending:false}).limit(200)
 if(error) return internalError('pharmacy_payments_unavailable')
 const ids=(payments??[]).map((p:any)=>p.dispatch_request_id).filter(Boolean)
 const {data:requests}=ids.length?await db.from('pharmacy_dispatch_requests')
  .select('id,status,assigned_doctor_id,doctor_fee_brl,doctor_fee_minor,price_brl,price_minor,currency').in('id',ids):{data:[]}
 const byId=new Map<string, any>((requests??[]).map((r:any)=>[r.id,r]))
 const doctorIds=[...new Set((requests??[]).map((r:any)=>r.assigned_doctor_id).filter(Boolean))]
 const {data:doctors}=doctorIds.length?await db.from('doctors').select('id,user_id').in('id',doctorIds):{data:[]}
 const doctorById=new Map<string, any>((doctors??[]).map((d:any)=>[d.id,d]))
 const {data:commissionRows,error:commissionError}=ids.length?await db.from('commercial_referral_commissions')
  .select('dispatch_request_id,amount_minor,status').in('dispatch_request_id',ids):{data:[],error:null}
 if(commissionError) return internalError('pharmacy_commissions_unavailable')
 const commissionByDispatch=new Map<string, any>((commissionRows??[]).map((row:any)=>[row.dispatch_request_id,row]))
 return jsonOk((payments??[]).map((p:any)=>{
  const req=byId.get(p.dispatch_request_id)
  const doctor=req?.assigned_doctor_id?doctorById.get(req.assigned_doctor_id):null
  const doctorFeeMinor=typeof req?.doctor_fee_minor==='number'&&Number.isFinite(req.doctor_fee_minor)?req.doctor_fee_minor:(req?.doctor_fee_brl?Math.round(Number(req.doctor_fee_brl)*100):null)
  return {...p,request_id:p.dispatch_request_id,assigned_doctor_id:req?.assigned_doctor_id??null,
   request_status:req?.status??null,
   payment_mode:typeof p.metadata?.payment_mode==='string'?p.metadata.payment_mode:null,
   manual_approval_pending:p.metadata?.manual_approval_pending===true,
   doctor_user_id:doctor?.user_id??null,doctor_fee_minor:doctorFeeMinor,
   jordan_commission_minor:commissionByDispatch.get(p.dispatch_request_id)?.status==='eligible'||commissionByDispatch.get(p.dispatch_request_id)?.status==='paid'?commissionByDispatch.get(p.dispatch_request_id).amount_minor:0,
   commercial_commission_status:commissionByDispatch.get(p.dispatch_request_id)?.status??null}
 }))
}

export const POST: APIRoute = async ({ request, locals }) => {
 const auth = await withAuthRole(request, ADMIN_ROLES, locals)
 if (!isAuthed(auth)) return auth
 const body = await request.json().catch(() => null) as { action?: string; payment_id?: string; request_id?: string; commissionId?: string; paymentReference?: string; reason?: string; evidence_reference?: string } | null
 const db = createAstroAdminClient(locals.runtime?.env) as any

 if (body?.action === 'manual_approve') {
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  const evidenceReference = typeof body.evidence_reference === 'string' ? body.evidence_reference.trim() : ''
  if (reason.length < 10 || reason.length > 2000 || evidenceReference.length < 4 || evidenceReference.length > 300) {
   return badRequest('manual_override_reason_and_external_evidence_reference_required')
  }
  const paymentId = typeof body.payment_id === 'string' ? body.payment_id.trim()
   : typeof body.request_id === 'string' ? body.request_id.trim() : ''
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return badRequest('valid_payment_id_or_request_id_required')
  let resolvedPaymentId = paymentId
  if (typeof body.payment_id !== 'string' && typeof body.request_id === 'string') {
   const { data: payment, error: lookupError } = await db.from('pharmacy_dispatch_payments')
    .select('id').eq('dispatch_request_id', paymentId).in('status', ['pending', 'pending_payment'])
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
   if (lookupError) return internalError('pharmacy_payment_lookup_failed')
   if (!payment) return badRequest('pharmacy_payment_not_pending')
   resolvedPaymentId = payment.id
  }
  const { data: candidate, error: candidateError } = await db.from('pharmacy_dispatch_payments')
   .select('id,dispatch_request_id,provider,status,metadata')
   .eq('id', resolvedPaymentId).maybeSingle()
  if (candidateError) return internalError('pharmacy_payment_lookup_failed')
  if (!candidate) return badRequest('pharmacy_payment_not_found')
  const { data: dispatchRequest, error: requestError } = await db.from('pharmacy_dispatch_requests')
   .select('status').eq('id', candidate.dispatch_request_id).maybeSingle()
  if (requestError) return internalError('pharmacy_dispatch_lookup_failed')
  if (!isManualPilotApprovalEligible({
   provider: candidate.provider,
   payment_mode: typeof candidate.metadata?.payment_mode === 'string' ? candidate.metadata.payment_mode : null,
   manual_approval_pending: candidate.metadata?.manual_approval_pending === true,
   status: candidate.status,
   request_status: dispatchRequest?.status ?? null,
  })) return badRequest('pharmacy_payment_not_eligible_for_manual_approval')

  const { data, error } = await db.rpc('admin_manual_approve_pharmacy_payment', {
   p_payment_id: resolvedPaymentId,
   p_actor_id: auth.user.id,
   p_reason: reason,
   p_evidence_reference: evidenceReference,
  })
  if (error) return internalError('pharmacy_manual_approval_failed')
  const approvalResult = resolveManualApprovalResult(data ?? {})
  if (approvalResult.status === 'approved_pending_dispatch_resolution') return jsonOk(approvalResult)
  if (!approvalResult.success) return badRequest(approvalResult.code ?? 'pharmacy_payment_not_eligible_for_manual_approval')
  return jsonOk(approvalResult)
 }

 const commissionId = typeof body?.commissionId === 'string' ? body.commissionId.trim() : ''
 const paymentReference = typeof body?.paymentReference === 'string' ? body.paymentReference.trim() : ''
 if (!commissionId || !/^[0-9a-f-]{36}$/i.test(commissionId) || !paymentReference || paymentReference.length > 200) {
  return badRequest('commission_id_and_transfer_reference_required')
 }
 const now = new Date().toISOString()
 const { data, error } = await db.from('commercial_referral_commissions')
  .update({ status: 'paid', payment_reference: paymentReference, paid_at: now, paid_by: auth.user.id })
  .eq('id', commissionId).eq('status', 'eligible')
  .select('id,status,payment_reference,paid_at,paid_by').maybeSingle()
 if (error) return internalError('pharmacy_commission_settlement_failed')
 if (!data) return badRequest('commission_not_eligible_or_already_settled')
 const auditContext = extractAdminAuditContext(request, locals)
 const { error: auditError } = await db.from('audit_logs').insert({
  user_id: auth.user.id,
  action: 'pharmacy_referral_commission_paid',
  resource_type: 'commercial_referral_commissions',
  resource_id: commissionId,
  metadata: { ...auditContext, payment_reference: paymentReference },
 })
 if (auditError) return internalError('pharmacy_commission_audit_failed')
 return jsonOk(data)
}
