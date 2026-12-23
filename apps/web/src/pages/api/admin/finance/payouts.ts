import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { badRequest, conflict, internalError, jsonOk, unauthorized } from '@/lib/api-helpers';
import { paymentReconciliationService } from '@/lib/payments/reconciliation.service';
import type { SettlementStepAction } from '@/lib/payments/reconciliation-state-machine';

export const prerender = false;

const VALID_SETTLEMENT_ACTIONS: readonly SettlementStepAction[] = ['begin', 'complete', 'fail', 'reverse'];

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
  if (!auth.ok || !auth.userId) return unauthorized('admin role required');

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return badRequest('invalid_json');
    }

    const adminUntyped = admin as unknown as SupabaseClient;

    // Resumable settlement step mode (Ref #1049): begin -> complete / fail / reverse.
    const settlementId = typeof body.settlementId === 'string' ? body.settlementId.trim() : '';
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    if (settlementId && action) {
      if (!VALID_SETTLEMENT_ACTIONS.includes(action as SettlementStepAction)) {
        return badRequest('invalid_settlement_action');
      }
      const idempotencyKey =
        typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim().length >= 8
          ? body.idempotencyKey.trim()
          : `settlement-step:${settlementId}:${action}`;
      const paymentReference =
        typeof body.paymentReference === 'string' ? body.paymentReference.trim() : null;
      const errorDetail =
        typeof body.errorDetail === 'string' ? body.errorDetail.trim() : null;

      const stepResult = await paymentReconciliationService.executeSettlementStep(adminUntyped, {
        settlementId,
        action: action as SettlementStepAction,
        idempotencyKey,
        actorId: auth.userId,
        payoutReference: paymentReference,
        errorDetail,
      });

      return jsonOk({
        success: true,
        settlement: stepResult,
        message: `Settlement step '${action}' applied (${stepResult.status}).`,
      });
    }

    const earningId = typeof body.earningId === 'string' ? body.earningId.trim() : '';
    const paymentReference =
      typeof body.paymentReference === 'string' ? body.paymentReference.trim() : '';
    const requestIdempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim().length >= 8
        ? body.idempotencyKey.trim()
        : `payout:earning:${earningId}:${paymentReference}`;

    if (!earningId) {
      return badRequest('earningId is required');
    }

    if (!paymentReference) {
      return badRequest('paymentReference is required to record the bank transfer');
    }

    // 1. Fetch current earning (including linked settlement_id if present)
    const { data: earning, error: fetchErr } = await admin
      .from('doctor_earnings')
      .select('*')
      .eq('id', earningId)
      .single();

    if (fetchErr || !earning) {
      return badRequest('doctor earning record not found');
    }

    const linkedSettlementId = (earning as unknown as { settlement_id?: string | null }).settlement_id ?? null;

    if (linkedSettlementId) {
      // Execute atomically through the resumable settlement state machine (begin -> complete)
      // so interrupted attempts resume cleanly and already-settled payouts never double-pay.
      await paymentReconciliationService.executeSettlementStep(adminUntyped, {
        settlementId: linkedSettlementId,
        action: 'begin',
        idempotencyKey: `${requestIdempotencyKey}:begin`,
        actorId: auth.userId,
      });

      const completed = await paymentReconciliationService.executeSettlementStep(adminUntyped, {
        settlementId: linkedSettlementId,
        action: 'complete',
        idempotencyKey: `${requestIdempotencyKey}:complete`,
        actorId: auth.userId,
        payoutReference: paymentReference,
      });

      return jsonOk({
        success: true,
        idempotent: completed.idempotent,
        settlement: completed,
        message: 'Payout registered and marked as paid successfully.',
      });
    }

    if (earning.status !== 'pending' && earning.status !== 'failed') {
      return conflict(`cannot pay earning in '${earning.status}' status`);
    }

    // Fallback for legacy rows without a linked settlement row.
    const updatedMetadata = {
      ...(earning.metadata as Record<string, unknown> || {}),
      payment_reference: paymentReference,
      payout_approved_by: auth.userId,
      payout_idempotency_key: requestIdempotencyKey,
    };

    const { error: updateErr } = await admin
      .from('doctor_earnings')
      .update({
        status: 'paid',
        paid_at: new Date().toISOString(),
        metadata: updatedMetadata,
      })
      .eq('id', earningId)
      .in('status', ['pending', 'failed']);

    if (updateErr) throw updateErr;

    return jsonOk({
      success: true,
      message: 'Payout registered and marked as paid successfully.',
    });
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    if (
      details.includes('settlement_already_settled') ||
      details.includes('settlement_in_terminal_state')
    ) {
      return conflict(details);
    }
    logger.error('[api/admin/finance/payouts] POST failed', { err, details });
    return internalError('failed to register payout', { details });
  }
};
