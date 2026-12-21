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
import { BadgeAM, MotionFeedbackContainer, StateFeedback } from '@/components/ui';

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
      return <CalendarDays className="h-4 w-4" aria-hidden="true" />;
    case 'report':
      return <FileText className="h-4 w-4" aria-hidden="true" />;
    case 'community':
      return <MessageCircle className="h-4 w-4" aria-hidden="true" />;
    default:
      return <Stethoscope className="h-4 w-4" aria-hidden="true" />;
  }
}

function notificationIconTone(category: PortalNotification['category']): string {
  switch (category) {
    case 'report':
      return 'bg-[#f5f3ff] text-[var(--au-icon-orders,#6d28d9)] ring-1 ring-[#ddd6fe]';
    case 'community':
      return 'bg-[var(--au-success-surface)] text-[var(--au-icon-success,#00a846)] ring-1 ring-[var(--au-success-border)]';
    default:
      return 'bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)] ring-1 ring-[var(--au-sky-border,#bae6fd)]';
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
        className="relative flex h-11 w-11 items-center justify-center rounded-full text-[var(--au-text-secondary)] transition-colors motion-reduce:transition-none hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
        aria-label={bellAriaLabel}
        aria-expanded={isOpen}
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {effectiveUnreadCount > 0 ? (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-1 text-[10px] font-bold text-[var(--au-brand-on-primary,#050505)]">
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
          <MotionFeedbackContainer
            role="status"
            ariaLive="polite"
            className="absolute right-0 top-12 z-40 w-[min(92vw,380px)] overflow-hidden rounded-3xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] shadow-am-dropdown"
          >
            <header className="flex items-center justify-between border-b border-[var(--au-sky-border,#bae6fd)] px-4 py-4">
              <div>
                <p className="text-sm font-semibold text-[var(--au-text-primary)]">{isPt ? 'Notificações' : 'Notificaciones'}</p>
                <p className="text-xs text-[var(--au-text-muted)]">{isPt ? 'Consultas, laudos e comunidade' : 'Turnos, informes y comunidad'}</p>
              </div>

              {effectiveUnreadCount > 0 ? (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAll}
                  className="au-press inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--au-text-primary)] transition motion-reduce:transition-none hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] disabled:opacity-60"
                >
                  {markingAll ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-[var(--au-brand-primary,#0ea5e9)]" aria-hidden="true" />
                  ) : (
                    <CheckCheck className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                  )}
                  {isPt ? 'Marcar tudo' : 'Marcar todo'}
                </button>
              ) : null}
            </header>

            {loading ? (
              <div className="p-4">
                <StateFeedback kind="loading" locale={locale} compact />
              </div>
            ) : error ? (
              <div className="p-4">
                <StateFeedback kind="error" locale={locale} compact description={error} />
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-4">
                <StateFeedback
                  kind="empty"
                  locale={locale}
                  compact
                  title={isPt ? 'Sem novidades por enquanto' : 'No hay novedades por ahora'}
                  description={isPt ? 'Quando acontecer algo importante, vai aparecer aqui.' : 'Cuando pase algo importante, va a aparecer acá.'}
                />
              </div>
            ) : (
              <div className="max-h-[420px] overflow-y-auto">
                {notifications.map((notification) => (
                  <button
                    key={notification.id}
                    type="button"
                    onClick={() => void handleNotificationClick(notification)}
                    className={`flex w-full items-start gap-3 border-b border-[var(--au-border)] px-4 py-4 text-left transition-colors motion-reduce:transition-none last:border-b-0 hover:bg-[var(--au-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--au-focus-ring)] ${
                      notification.read_at ? 'bg-[var(--au-bg)]' : 'bg-[var(--au-sky-subtle,#f0f9ff)]'
                    }`}
                  >
                    <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${notificationIconTone(notification.category)}`}>
                      {notificationIcon(notification.category)}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-3">
                        <span className="truncate text-sm font-semibold text-[var(--au-text-primary)]">
                          {notification.title}
                        </span>
                        <span className="shrink-0 text-[11px] font-medium text-[var(--au-text-muted)]">
                          {timeAgo(notification.created_at, isPt)}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm leading-5 text-[var(--au-text-secondary)]">
                        {notification.body}
                      </span>
                      {notification.action_label ? (
                        <BadgeAM variant="primary" size="sm" className="mt-2">
                          {pendingId === notification.id ? (isPt ? 'Abrindo...' : 'Abriendo...') : notification.action_label}
                        </BadgeAM>
                      ) : null}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </MotionFeedbackContainer>
        </>
      ) : null}
    </div>
  );
}
