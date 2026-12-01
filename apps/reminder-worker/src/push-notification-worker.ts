import type { SupabaseClient } from '@supabase/supabase-js';

type QueueNotification = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  deep_link: string | null;
  data: Record<string, string> | null;
  attempts: number;
};

type PushResult = { success?: boolean; status?: string; error?: string };

export type PushQueueCycleResult = {
  processed: number;
  sent: number;
  retried: number;
  failed: number;
  skippedDispatch: number;
  errors: string[];
};

export async function processPushNotificationQueue(
  supabase: SupabaseClient,
  options: {
    supabaseUrl: string;
    serviceRoleKey: string;
    dryRun?: boolean;
    batchSize?: number;
    maxAttempts?: number;
  },
): Promise<PushQueueCycleResult> {
  const result: PushQueueCycleResult = {
    processed: 0,
    sent: 0,
    retried: 0,
    failed: 0,
    skippedDispatch: 0,
    errors: [],
  };
  if (options.dryRun) return result;

  const { data, error } = await supabase.rpc('drain_notification_queue', {
    p_batch_size: options.batchSize ?? 50,
  });
  if (error) {
    result.errors.push('notification_queue_drain_failed');
    return result;
  }

  const items = Array.isArray(data) ? (data as unknown as QueueNotification[]) : [];
  const maxAttempts = options.maxAttempts ?? 5;
  const baseUrl = options.supabaseUrl.endsWith('/')
    ? options.supabaseUrl.slice(0, -1)
    : options.supabaseUrl;

  for (const item of items) {
    result.processed += 1;

    // Dispatch is handled by the offer-specific matcher and its 30s lifecycle.
    if (
      item.type === 'PHARMACY_DISPATCH_INCOMING' ||
      item.type === 'pharmacy_dispatch_incoming'
    ) {
      const { error: cancelError } = await supabase
        .from('notification_queue')
        .update({ status: 'cancelled', last_error: 'DISPATCH_SPECIALIZED_SENDER' })
        .eq('id', item.id);
      if (cancelError) result.errors.push('dispatch_queue_cleanup_failed');
      result.skippedDispatch += 1;
      continue;
    }

    try {
      const response = await fetch(baseUrl + '/functions/v1/send-push-notification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + options.serviceRoleKey,
        },
        body: JSON.stringify({
          userId: item.user_id,
          title: item.title,
          body: item.body,
          data: {
            event_type: item.data?.event_type ?? item.type,
            entity_id: item.data?.entity_id ??
              item.data?.appointment_id ??
              item.data?.prescription_id ??
              item.data?.certificate_id ??
              item.id,
            recipient_audience: 'patient',
          },
        }),
      });
      const payload = await response.json().catch(() => ({})) as PushResult;
      const accepted = response.ok && (
        payload.status === 'accepted_by_fcm' ||
        payload.status === 'suppressed_by_preference'
      );

      if (accepted) {
        const { error: updateError } = await supabase
          .from('notification_queue')
          .update({
            status: 'sent',
            sent_at: new Date().toISOString(),
            last_error: null,
          })
          .eq('id', item.id);
        if (updateError) result.errors.push('notification_queue_sent_update_failed');
        result.sent += 1;
        continue;
      }

      const transient = response.status >= 500 ||
        payload.status === 'transient_error' ||
        payload.status === 'no_fcm_token' ||
        payload.status === 'no_token';
      if (transient && item.attempts < maxAttempts) {
        const { error: retryError } = await supabase
          .from('notification_queue')
          .update({
            status: 'pending',
            scheduled_at: new Date(Date.now() + 60_000).toISOString(),
            last_error: payload.error ?? payload.status ?? 'PUSH_HTTP_' + response.status,
          })
          .eq('id', item.id);
        if (retryError) result.errors.push('notification_queue_retry_update_failed');
        result.retried += 1;
      } else {
        const { error: failError } = await supabase
          .from('notification_queue')
          .update({
            status: 'failed',
            last_error: payload.error ?? payload.status ?? 'PUSH_HTTP_' + response.status,
          })
          .eq('id', item.id);
        if (failError) result.errors.push('notification_queue_failed_update_failed');
        result.failed += 1;
      }
    } catch {
      if (item.attempts < maxAttempts) {
        await supabase
          .from('notification_queue')
          .update({
            status: 'pending',
            scheduled_at: new Date(Date.now() + 60_000).toISOString(),
            last_error: 'PUSH_TRANSPORT_ERROR',
          })
          .eq('id', item.id);
        result.retried += 1;
      } else {
        await supabase
          .from('notification_queue')
          .update({ status: 'failed', last_error: 'PUSH_TRANSPORT_ERROR' })
          .eq('id', item.id);
        result.failed += 1;
      }
    }
  }
  return result;
}
