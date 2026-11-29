import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { badRequest, internalError, jsonOk, unauthorized } from '@/lib/api-helpers';

export const prerender = false;

async function assertAdmin(
  request: Request,
  admin: ReturnType<typeof createAstroAdminClient>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  locals?: any,
): Promise<{ ok: boolean; userId?: string }> {
  if (locals?.session?.user) {
    const userId = locals.session.user.id;
    const { data: profile } = await admin
      .from('profiles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();

    if (profile?.role && ['admin', 'platform_admin', 'organization_admin'].includes(profile.role)) {
      return { ok: true, userId };
    }
  }

  const authHeader = request.headers.get('authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return { ok: false };

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return { ok: false };

  const { data: profile } = await admin
    .from('profiles')
    .select('role')
    .eq('user_id', data.user.id)
    .maybeSingle();

  if (!profile?.role || !['admin', 'platform_admin', 'organization_admin'].includes(profile.role)) {
    return { ok: false };
  }

  return { ok: true, userId: data.user.id };
}

export const POST: APIRoute = async ({ request, locals }) => {
  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok) return unauthorized('admin role required');

  try {
    const body = await request.json();
    const { earningId, paymentReference } = body;

    if (!earningId) {
      return badRequest('earningId is required');
    }

    if (typeof paymentReference !== 'string'
        || paymentReference.trim().length < 4
        || paymentReference.trim().length > 200) {
      return badRequest('valid paymentReference is required to record the bank transfer');
    }

    // 1. Fetch current earning to verify it's pending
    const { data: earning, error: fetchErr } = await admin
      .from('doctor_earnings')
      .select('*')
      .eq('id', earningId)
      .single();

    if (fetchErr || !earning) {
      return badRequest('doctor earning record not found');
    }

    // Jordan BR dispatch-originated doctor fees use the same append-only
    // financial ledger as patient collection and partner commissions.
    if (earning.dispatch_request_id) {
      const { data: dispatch, error: dispatchError } = await admin
        .from('pharmacy_dispatch_requests')
        .select('care_country,referral_partner_id')
        .eq('id', earning.dispatch_request_id)
        .maybeSingle();
      if (dispatchError) throw dispatchError;
      if (dispatch?.referral_partner_id) {
        const { data: partner, error: partnerError } = await admin
          .from('commercial_referral_partners')
          .select('code')
          .eq('id', dispatch.referral_partner_id)
          .maybeSingle();
        if (partnerError) throw partnerError;
        if (partner?.code === 'JORDAN') {
          if (dispatch.care_country !== 'BR') {
            return badRequest('jordan_doctor_fee_requires_brazil');
          }
          const { data: result, error: settlementError } = await (admin as any).rpc(
            'record_jordan_doctor_payout_reference',
            {
              p_earning_id: earning.id,
              p_payment_reference: paymentReference.trim(),
              p_actor_id: auth.userId,
            },
          );
          if (settlementError) throw settlementError;
          if (!result?.success) {
            return badRequest(result?.code ?? 'jordan_doctor_payout_reference_failed');
          }
          return jsonOk({
            success: true,
            message: 'Transferencia declarada; pendiente de conciliación externa. El estado paid no acredita liquidación.',
            ...result,
          });
        }
      }
    }

    if (earning.status !== 'pending') {
      return badRequest(`cannot pay earning in '${earning.status}' status`);
    }

    // 2. Mark as paid, record metadata and timestamp
    const updatedMetadata = {
      ...(earning.metadata as Record<string, unknown> || {}),
      payment_reference: paymentReference,
      payout_approved_by: auth.userId,
    };

    const { error: updateErr } = await admin
      .from('doctor_earnings')
      .update({
        status: 'paid',
        paid_at: new Date().toISOString(),
        metadata: updatedMetadata,
      })
      .eq('id', earningId);

    if (updateErr) throw updateErr;

    return jsonOk({
      success: true,
      message: 'Payout registered and marked as paid successfully.',
    });
  } catch (err) {
    logger.error('[api/admin/finance/payouts] POST failed', err);
    return internalError('failed to register payout');
  }
};
