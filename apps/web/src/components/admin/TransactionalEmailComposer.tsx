'use client';

import { useState } from 'react';
import { getBrowserSupabaseClient } from '@/lib/supabase-browser';

const DEFAULT_MESSAGE = `Buen día, Ruth:

Te contacto porque recordamos que en mayo habías consultado sobre la activación para trabajar con nosotros.

Tu validación profesional ya está completa. Para recibir llamadas y atender consultas en tiempo real, tenés que utilizar la aplicación de AutaMedica, disponible en Play Store.

Desde la página web podés gestionar tu perfil, pero las llamadas se reciben directamente a través de la aplicación.

Si tenés alguna duda o necesitás ayuda para comenzar, escribime y te doy una mano.

Saludos,
Eduardo Marques`;

type SendResult = {
  success: boolean;
  provider?: string;
  messageId?: string | null;
  auditLogged?: boolean;
};

export function TransactionalEmailComposer() {
  const [to, setTo] = useState('britez.n.ruth@gmail.com');
  const [toName, setToName] = useState('Ruth Britez');
  const [subject, setSubject] = useState('Activación de tu perfil profesional en AutaMedica');
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SendResult | null>(null);

  async function handleSend() {
    setError(null);
    setResult(null);

    if (!to.trim() || !subject.trim() || !message.trim()) {
      setError('Completá destinatario, asunto y mensaje.');
      return;
    }

    if (!window.confirm(`Confirmá el envío de este correo a ${to.trim()} mediante Brevo.`)) return;

    setSending(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) {
        throw new Error('La sesión administrativa expiró. Volvé a iniciar sesión.');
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
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );

      if (invokeError) throw new Error(invokeError.message || 'Brevo no aceptó la solicitud.');
      if (!data?.success) throw new Error('El servicio no confirmó la aceptación del correo.');

      setResult(data);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'No se pudo enviar el correo.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="space-y-5 rounded-lg border border-sky-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">Brevo · SMTP transaccional</p>
          <h2 className="mt-1 text-xl font-bold text-slate-900">Enviar correo individual</h2>
          <p className="mt-1 text-sm text-slate-500">Envío autenticado para administración. La entrega y las interacciones se reflejan en Email Realtime cuando Brevo notifica sus eventos.</p>
        </div>
        <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">Cuenta AutaMedica</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Destinatario
          <input type="email" required value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Nombre
          <input type="text" value={toName} onChange={(event) => setToName(event.target.value)} maxLength={120} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
        </label>
      </div>

      <label className="block text-sm font-medium text-slate-700">
        Asunto
        <input type="text" required value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={180} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
      </label>

      <label className="block text-sm font-medium text-slate-700">
        Mensaje
        <textarea required value={message} onChange={(event) => setMessage(event.target.value)} rows={11} maxLength={12000} className="mt-1 w-full resize-y rounded-md border border-slate-300 px-3 py-3 text-sm leading-6 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
      </label>

      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {result && (
        <div role="status" className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          <p className="font-semibold">Brevo aceptó el correo.</p>
          <p className="mt-1">Esto confirma la recepción por el proveedor, no la entrega final al buzón.</p>
          {result.messageId && <p className="mt-1 break-all font-mono text-xs">Message ID: {result.messageId}</p>}
          <p className="mt-1">Registro inicial: {result.auditLogged ? 'guardado en Supabase' : 'Brevo aceptó el correo, pero falló el registro local'}.</p>
          <p className="mt-1">La entrega, apertura o rebote se actualizarán cuando Brevo envíe los eventos al webhook.</p>
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">Remitente: contacto@autamedica.com · Requiere sesión administrativa vigente.</p>
        <button type="button" onClick={handleSend} disabled={sending || !to.trim() || !subject.trim() || !message.trim()} className="inline-flex items-center justify-center rounded-md bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50">
          {sending ? 'Enviando…' : 'Enviar mediante Brevo'}
        </button>
      </div>
    </section>
  );
}
