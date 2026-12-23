'use client';

import { useState } from 'react';
import { getBrowserSupabaseClient } from '@/lib/supabase-browser';
import { type Locale } from '@/i18n/index';
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences';
import { buildAdminContextHeaders } from '@/lib/admin/admin-fetch';

type SendResult = {
  success: boolean;
  provider?: string;
  messageId?: string | null;
  auditLogged?: boolean;
};

export interface TransactionalEmailComposerProps {
  initialLocale?: Locale;
}

export function TransactionalEmailComposer({
  initialLocale,
}: TransactionalEmailComposerProps = {}) {
  const { locale, timeZone, dict } = useAdminPreferences({ initialLocale });
  const [to, setTo] = useState('');
  const [toName, setToName] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SendResult | null>(null);

  const copy = dict.admin.emailComposer;

  async function handleSend() {
    setError(null);
    setResult(null);

    if (!to.trim() || !subject.trim() || !message.trim()) {
      setError(copy.missingFieldsError);
      return;
    }

    if (!window.confirm(`${copy.confirmSendPrefix} ${to.trim()} ${copy.confirmSendSuffix}`)) return;

    setSending(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) {
        throw new Error(dict.admin.common.sessionExpired);
      }

      const { data, error: invokeError } = await supabase.functions.invoke<SendResult>(
        'send-transactional-email',
        {
          body: {
            to: to.trim(),
            toName: toName.trim(),
            subject: subject.trim(),
            message: message.trim(),
          },
          headers: {
            Authorization: `Bearer ${accessToken}`,
            ...buildAdminContextHeaders({ locale, timeZone }),
          },
        },
      );

      if (invokeError) throw new Error(invokeError.message || copy.providerRejectedError);
      if (!data?.success) throw new Error(copy.unconfirmedError);

      setResult(data);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : copy.genericError);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="space-y-5 rounded-lg border border-sky-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">{copy.eyebrow}</p>
          <h2 className="mt-1 text-xl font-bold text-slate-900">{copy.heading}</h2>
          <p className="mt-1 text-sm text-slate-500">{copy.description}</p>
        </div>
        <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">{copy.accountBadge}</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          {copy.toLabel}
          <input type="email" required value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          {copy.nameLabel}
          <input type="text" value={toName} onChange={(event) => setToName(event.target.value)} maxLength={120} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
        </label>
      </div>

      <label className="block text-sm font-medium text-slate-700">
        {copy.subjectLabel}
        <input type="text" required value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={180} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
      </label>

      <label className="block text-sm font-medium text-slate-700">
        {copy.messageLabel}
        <textarea required value={message} onChange={(event) => setMessage(event.target.value)} rows={11} maxLength={12000} className="mt-1 w-full resize-y rounded-md border border-slate-300 px-3 py-3 text-sm leading-6 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
      </label>

      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {result && (
        <div role="status" className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          <p className="font-semibold">{copy.successTitle}</p>
          <p className="mt-1">{copy.successProviderNote}</p>
          {result.messageId && <p className="mt-1 break-all font-mono text-xs">{copy.messageIdLabel}: {result.messageId}</p>}
          <p className="mt-1">{copy.auditLogLabel}: {result.auditLogged ? copy.auditLogSaved : copy.auditLogFailed}.</p>
          <p className="mt-1">{copy.webhookNote}</p>
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">{copy.senderHint}</p>
        <button type="button" onClick={handleSend} disabled={sending || !to.trim() || !subject.trim() || !message.trim()} className="inline-flex items-center justify-center rounded-md bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50">
          {sending ? copy.sending : copy.sendButton}
        </button>
      </div>
    </section>
  );
}
