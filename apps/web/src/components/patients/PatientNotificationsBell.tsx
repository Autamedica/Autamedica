'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  CheckCheck,
  FileText,
  Loader2,
  MessageCircle,
  Stethoscope,
} from 'lucide-react';
import { usePatientNotifications } from '@/hooks/patients/usePatientNotifications';
import type { PortalNotification } from '@/lib/patients/types/notifications';
import { countUnreadNotifications } from '@/lib/patients/services/patient-counters';
import { formatPlural } from '@/i18n/formatters';
import { resolveClientLocale, type Locale } from '@/i18n/index';

function timeAgo(dateStr: string, isPt: boolean): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return isPt ? 'Agora' : 'Ahora';
  if (mins < 60) return isPt ? `Há ${mins}m` : `Hace ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return isPt ? `Há ${hours}h` : `Hace ${hours}h`;
  const days = Math.floor(hours / 24);
  return isPt ? `Há ${days}d` : `Hace ${days}d`;
}

function notificationIcon(category: PortalNotification['category']) {
  switch (category) {
    case 'appointment':
      return <CalendarDays className="h-4 w-4" />;
    case 'report':
      return <FileText className="h-4 w-4" />;
    case 'community':
      return <MessageCircle className="h-4 w-4" />;
    default:
      return <Stethoscope className="h-4 w-4" />;
  }
}

export default function PatientNotificationsBell({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es');
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const isPt = locale === 'pt';

  const {
    notifications,
    unreadCount,
    loading,
    error,
    markRead,
    markAllRead,
  } = usePatientNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const effectiveUnreadCount = useMemo(
    () => (loading ? unreadCount : countUnreadNotifications(notifications)),
    [loading, notifications, unreadCount],
  );

  const unreadLabel = useMemo(
    () => (effectiveUnreadCount > 9 ? '9+' : String(effectiveUnreadCount)),
    [effectiveUnreadCount],
  );

  const bellAriaLabel = useMemo(() => {
    const base = isPt ? 'Notificações' : 'Notificaciones';
    if (effectiveUnreadCount <= 0) return base;
    const countText = formatPlural(
      locale,
      effectiveUnreadCount,
      isPt
        ? { one: '{n} não lida', other: '{n} não lidas' }
        : { one: '{n} sin leer', other: '{n} sin leer' },
    );
    return `${base} (${countText})`;
  }, [effectiveUnreadCount, isPt, locale]);

  async function handleNotificationClick(notification: PortalNotification) {
    setPendingId(notification.id);
    try {
      if (!notification.read_at) {
        await markRead(notification.id);
      }

      if (notification.action_url) {
        window.location.href = notification.action_url;
        return;
      }

      setIsOpen(false);
    } finally {
      setPendingId((current) => (current === notification.id ? null : current));
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      await markAllRead();
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className="relative flex h-10 w-10 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-sky-50 hover:text-[#0369A1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
        aria-label={bellAriaLabel}
        aria-expanded={isOpen}
      >
        <Bell className="h-5 w-5" />
        {effectiveUnreadCount > 0 ? (
          <span className="absolute right-1 top-1 flex min-w-4 h-4 items-center justify-center rounded-full bg-[#0369A1] px-1 text-[10px] font-bold text-white">
            {unreadLabel}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <>
          <button
            type="button"
            aria-label={isPt ? 'Fechar notificações' : 'Cerrar notificaciones'}
            className="fixed inset-0 z-30 cursor-default"
            onClick={() => setIsOpen(false)}
          />
          <section className="absolute right-0 top-12 z-40 w-[min(92vw,380px)] overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-am-dropdown">
            <header className="flex items-center justify-between border-b border-sky-100 px-4 py-4">
              <div>
                <p className="text-sm font-semibold text-gray-950">{isPt ? 'Notificações' : 'Notificaciones'}</p>
                <p className="text-xs text-gray-500">{isPt ? 'Consultas, laudos e comunidade' : 'Turnos, informes y comunidad'}</p>
              </div>

              {effectiveUnreadCount > 0 ? (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAll}
                  className="inline-flex items-center gap-1 rounded-full border border-sky-200 px-3 py-1.5 text-xs font-medium text-[#0369A1] transition hover:bg-sky-50 disabled:opacity-60"
                >
                  {markingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="h-3.5 w-3.5" />}
                  {isPt ? 'Marcar tudo' : 'Marcar todo'}
                </button>
              ) : null}
            </header>

            {loading ? (
              <div className="flex items-center justify-center px-4 py-10">
                <Loader2 className="h-6 w-6 animate-spin text-sky-500" />
              </div>
            ) : error ? (
              <div className="px-4 py-6 text-sm text-red-600">{error}</div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-gray-900">{isPt ? 'Sem novidades por enquanto' : 'No hay novedades por ahora'}</p>
                <p className="mt-1 text-xs text-gray-500">{isPt ? 'Quando acontecer algo importante, vai aparecer aqui.' : 'Cuando pase algo importante, va a aparecer acá.'}</p>
              </div>
            ) : (
              <div className="max-h-[420px] overflow-y-auto">
                {notifications.map((notification) => (
                  <button
                    key={notification.id}
                    type="button"
                    onClick={() => void handleNotificationClick(notification)}
                    className={`flex w-full items-start gap-3 border-b border-sky-50 px-4 py-4 text-left last:border-b-0 ${
                      notification.read_at ? 'bg-white' : 'bg-sky-50/45'
                    }`}
                  >
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700">
                      {notificationIcon(notification.category)}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-3">
                        <span className="truncate text-sm font-semibold text-gray-950">
                          {notification.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-gray-400">
                          {timeAgo(notification.created_at, isPt)}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm leading-5 text-gray-600">
                        {notification.body}
                      </span>
                      {notification.action_label ? (
                        <span className="mt-2 inline-flex rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-sky-700 ring-1 ring-sky-100">
                          {pendingId === notification.id ? (isPt ? 'Abrindo...' : 'Abriendo...') : notification.action_label}
                        </span>
                      ) : null}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
