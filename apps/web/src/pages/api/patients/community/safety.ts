import type { APIRoute } from 'astro';
import type { Database } from '@autamedica/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { badRequest, internalError, jsonOk, notFound, unauthorized } from '@/lib/api-helpers';
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context';
import { auditPatientAccess } from '@/lib/patients/api/private-access';
import { createAstroAdminClient } from '@/lib/supabase';

export type CommunitySafetyReason = 'privacy' | 'harassment' | 'sales' | 'diagnosis' | 'other';

export type CommunitySafetyRecord = {
  id: string;
  action: 'block' | 'report';
  post_id: string;
  comment_id: string | null;
  reason: CommunitySafetyReason | null;
  status: 'open' | 'reviewing' | 'removed' | 'dismissed';
  created_at: string;
  updated_at: string;
  due_at: string | null;
};

type CommunitySafetyActionRow = {
  id: string;
  reporter_id: string;
  target_user_id: string | null;
  action: 'block' | 'report';
  post_id: string;
  comment_id: string | null;
  reason: CommunitySafetyReason | null;
  status: 'open' | 'reviewing' | 'removed' | 'dismissed';
  created_at: string;
  updated_at: string;
  due_at: string | null;
};

type SafetyDatabase = Database & {
  public: Database['public'] & {
    Tables: Database['public']['Tables'] & {
      community_safety_actions: {
        Row: CommunitySafetyActionRow;
        Insert: {
          reporter_id: string;
          action: 'block' | 'report';
          post_id: string;
          comment_id?: string | null;
          target_user_id?: string | null;
          reason?: CommunitySafetyReason | null;
          status?: CommunitySafetyRecord['status'];
          due_at?: string | null;
        };
        Update: {
          status?: CommunitySafetyRecord['status'];
          due_at?: string | null;
        };
        Relationships: [];
      };
    };
  };
};

type SafetyDb = SupabaseClient<SafetyDatabase>;

const createActionSchema = z.object({
  action: z.enum(['report', 'block']),
  postId: z.string().uuid(),
  commentId: z.string().uuid().optional(),
  reason: z.enum(['privacy', 'harassment', 'sales', 'diagnosis', 'other']).optional(),
}).strict();

const dismissBlockSchema = z.object({
  id: z.string().uuid(),
}).strict();

const PUBLIC_COLUMNS = 'id, action, post_id, comment_id, reason, status, created_at, updated_at, due_at' as const;

function safetyClient(db: SupabaseClient<Database>): SafetyDb {
  return db as unknown as SafetyDb;
}

async function resolveTargetUserId(
  db: SupabaseClient<Database>,
  postId: string,
  commentId?: string,
): Promise<{ exists: boolean; targetUserId: string | null }> {
  if (commentId) {
    const { data: comment, error } = await db
      .from('community_post_comments')
      .select('id, post_id, author_id, doctor_author_id, author_role')
      .eq('id', commentId)
      .eq('post_id', postId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error || !comment) {
      return { exists: false, targetUserId: null };
    }

    if (comment.author_role === 'doctor' && comment.doctor_author_id) {
      const { data: doctor } = await db
        .from('doctors')
        .select('user_id')
        .eq('id', comment.doctor_author_id)
        .maybeSingle();
      return { exists: true, targetUserId: doctor?.user_id ?? null };
    }

    if (comment.author_id) {
      const { data: patient } = await db
        .from('patients')
        .select('user_id')
        .eq('id', comment.author_id)
        .maybeSingle();
      return { exists: true, targetUserId: patient?.user_id ?? null };
    }

    return { exists: true, targetUserId: null };
  }

  const { data: post, error } = await db
    .from('community_posts')
    .select('id, author_id')
    .eq('id', postId)
    .is('deleted_at', null)
    .maybeSingle();

  if (error || !post) {
    return { exists: false, targetUserId: null };
  }

  if (!post.author_id) {
    return { exists: true, targetUserId: null };
  }

  const { data: patient } = await db
    .from('patients')
    .select('user_id')
    .eq('id', post.author_id)
    .maybeSingle();

  return { exists: true, targetUserId: patient?.user_id ?? null };
}

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals);
  if (!context) return unauthorized();

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    await auditPatientAccess(admin, context, 'community', 'self_access');
    const { data, error } = await safetyClient(admin)
      .from('community_safety_actions')
      .select(PUBLIC_COLUMNS)
      .eq('reporter_id', context.patientId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return internalError('safety_actions_unavailable');
    return jsonOk(data ?? []);
  } catch {
    return internalError('safety_actions_unavailable');
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals);
  if (!context) return unauthorized();

  if (!request.headers.get('content-type')?.includes('application/json')) {
    return badRequest('invalid_input');
  }

  const parsed = createActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return badRequest('invalid_safety_action');
  }

  const { action, postId, commentId, reason } = parsed.data;
  if (action === 'report' && !reason) {
    return badRequest('reason_required');
  }
  if (action === 'block' && reason) {
    return badRequest('reason_not_allowed_for_block');
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const target = await resolveTargetUserId(admin, postId, commentId);
    if (!target.exists) {
      return notFound('content_not_found');
    }

    if (action === 'block') {
      if (!target.targetUserId) {
        return badRequest('author_unavailable');
      }
      if (target.targetUserId === context.userId) {
        return badRequest('cannot_block_self');
      }
    }

    await auditPatientAccess(admin, context, 'community', 'review');

    const slaHours = reason === 'privacy' ? 4 : 24;
    const dueAt = action === 'report'
      ? new Date(Date.now() + slaHours * 60 * 60 * 1000).toISOString()
      : null;

    const { data, error } = await safetyClient(admin)
      .from('community_safety_actions')
      .insert({
        reporter_id: context.patientId,
        action,
        post_id: postId,
        comment_id: commentId ?? null,
        target_user_id: target.targetUserId,
        reason: action === 'report' ? (reason ?? 'other') : null,
        status: 'open',
        due_at: dueAt,
      })
      .select(PUBLIC_COLUMNS)
      .single();

    if (error) {
      // Unique constraint (already open report or active block): return existing state cleanly.
      const pgCode = (error as { code?: string }).code;
      if (pgCode === '23505') {
        const { data: existing } = await safetyClient(admin)
          .from('community_safety_actions')
          .select(PUBLIC_COLUMNS)
          .eq('reporter_id', context.patientId)
          .eq('action', action)
          .eq('post_id', postId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (existing) return jsonOk(existing, 200);
      }
      return internalError('safety_action_not_saved');
    }

    return jsonOk(data, 201);
  } catch {
    return internalError('safety_action_not_saved');
  }
};

export const PATCH: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals);
  if (!context) return unauthorized();

  if (!request.headers.get('content-type')?.includes('application/json')) {
    return badRequest('invalid_input');
  }

  const parsed = dismissBlockSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return badRequest('invalid_input');
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    await auditPatientAccess(admin, context, 'community', 'self_update');
    const { data, error } = await safetyClient(admin)
      .from('community_safety_actions')
      .update({ status: 'dismissed' })
      .eq('id', parsed.data.id)
      .eq('reporter_id', context.patientId)
      .eq('action', 'block')
      .select(PUBLIC_COLUMNS)
      .maybeSingle();

    if (error) return internalError('safety_action_update_failed');
    if (!data) return notFound('safety_action_not_found');
    return jsonOk(data);
  } catch {
    return internalError('safety_action_update_failed');
  }
};
