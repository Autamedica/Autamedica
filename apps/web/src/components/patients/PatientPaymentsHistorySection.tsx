'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Receipt,
  RefreshCcw,
  Ticket,
} from 'lucide-react';
import type { Locale } from '@/i18n/index';
import { formatLocalDate } from '@/i18n/formatters';
import { fetchApi, fetchBlob } from '@/lib/api-client';
import { formatMoneyFromCents } from '@/lib/payments/money';
import type {
  PatientPaymentRecord,
  PatientPaymentsHistoryResult,
  PatientPaymentStatus,
} from '@/lib/patients/services/patient-payments.service';
import { BadgeAM, ButtonAM, CardAM } from '@/components/ui';

function getPaymentBadge(
  status: PatientPaymentStatus,
  isPortuguese: boolean,
): { variant: 'success' | 'primary' | 'warning' | 'danger' | 'default'; label: string } {
  switch (status) {
    case 'approved':
      return { variant: 'success', label: isPortuguese ? 'Aprovado' : 'Aprobado' };
    case 'partially_refunded':
      return { variant: 'primary', label: isPortuguese ? 'Reembolso parcial' : 'Reembolso parcial' };
    case 'refunded':
      return { variant: 'default', label: isPortuguese ? 'Reembolsado' : 'Reembolsado' };
    case 'charged_back':
      return { variant: 'danger', label: isPortuguese ? 'Estornado' : 'Contracargo' };
    case 'rejected':
    case 'failed':
      return { variant: 'danger', label: isPortuguese ? 'Recusado' : 'Rechazado' };
    case 'cancelled':
      return { variant: 'default', label: isPortuguese ? 'Cancelado' : 'Cancelado' };
    default:
      return { variant: 'warning', label: isPortuguese ? 'Pendente' : 'Pendiente' };
  }
}

function getProviderLabel(provider: string, isPortuguese: boolean): string {
  const normalized = provider.trim().toLowerCase();
  if (normalized === 'mercadopago') return 'Mercado Pago';
  if (normalized === 'patient_wallet') {
    return isPortuguese ? 'Carteira AutaMedica' : 'Billetera AutaMedica';
  }
  return isPortuguese ? 'Pagamento verificado' : 'Pago verificado';
}

export function PatientPaymentsHistorySection({
  locale,
  timeZone,
}: {
  locale: Locale;
  timeZone: string;
}) {
  const isPortuguese = locale === 'pt';
  const [history, setHistory] = useState<PatientPaymentsHistoryResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchApi<PatientPaymentsHistoryResult>('/api/patients/payments');
      setHistory(data);
    } catch {
      setError(
        isPortuguese
          ? 'Não foi possível carregar seu histórico de pagamentos agora.'
          : 'No pudimos cargar tu historial de pagos en este momento.',
      );
    } finally {
      setLoading(false);
    }
  }, [isPortuguese]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const handleDownloadReceipt = async (item: PatientPaymentRecord): Promise<void> => {
    if (!item.receiptDownloadUrl) return;
    setDownloadingId(item.id);
    setDownloadError(null);
    try {
      const urlWithLocale = `${item.receiptDownloadUrl}&locale=${locale}`;
      const { blob, filename } = await fetchBlob(urlWithLocale);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename ?? `comprobante-${item.receiptNumber.toLowerCase()}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      setDownloadError(
        isPortuguese
          ? 'Não foi possível baixar o comprovante. Tente novamente.'
          : 'No pudimos descargar el comprobante. Intentá nuevamente.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const formatPaymentDate = (iso: string | null): string => {
    if (!iso) return isPortuguese ? 'Sem data' : 'Sin fecha';
    const parsed = new Date(iso);
    if (!Number.isFinite(parsed.getTime())) {
      return isPortuguese ? 'Sem data' : 'Sin fecha';
    }
    return formatLocalDate(
      locale,
      parsed,
      { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' },
      timeZone,
    );
  };

  const currencyEntries = Object.entries(history?.summary.totalsByCurrency ?? {});
  const credits = history?.credits;
  const availableCredits = credits?.availableCount ?? 0;
  const reservedCredits = credits?.reservedCount ?? 0;
  const consumedCredits = credits?.consumedCount ?? 0;
  const hasCreditedConsultation = availableCredits > 0 || reservedCredits > 0;

  return (
    <CardAM
      id="payment-history"
      variant="default"
      padding="lg"
      className="scroll-mt-20 rounded-[2rem]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-[var(--au-brand-primary,#0ea5e9)]" aria-hidden="true" />
            <h2 className="font-heading text-2xl font-semibold text-[var(--au-text-primary)]">
              {isPortuguese ? 'Pagamentos, créditos e comprovantes' : 'Pagos, créditos y comprobantes'}
            </h2>
          </div>
          <p className="mt-1.5 text-sm text-[var(--au-text-secondary)]">
            {isPortuguese
              ? 'Consulte suas consultas creditadas, pagamentos registrados e comprovantes em PDF.'
              : 'Consultá tus consultas acreditadas, pagos registrados y comprobantes en PDF.'}
          </p>
        </div>

        <ButtonAM
          variant="secondary"
          size="md"
          onClick={() => {
            void loadPayments();
          }}
          disabled={loading}
          icon={<RefreshCcw className="h-4 w-4" />}
          className="rounded-full"
        >
          {isPortuguese ? 'Atualizar' : 'Actualizar'}
        </ButtonAM>
      </div>

      {!loading && !error && (hasCreditedConsultation || consumedCredits > 0) ? (
        <div
          role="status"
          className="mt-5 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <BadgeAM variant={hasCreditedConsultation ? 'primary' : 'default'} dot>
                  <Ticket className="h-3.5 w-3.5 text-[var(--au-brand-primary,#0ea5e9)]" />
                  {hasCreditedConsultation
                    ? (isPortuguese ? 'Consulta creditada' : 'Consulta acreditada')
                    : (isPortuguese ? 'Saldo de créditos: 0' : 'Saldo de créditos: 0')}
                </BadgeAM>
                {reservedCredits > 0 ? (
                  <BadgeAM variant="info" size="sm">
                    {isPortuguese
                      ? `${reservedCredits} em atendimento`
                      : `${reservedCredits} en curso`}
                  </BadgeAM>
                ) : null}
              </div>

              <p className="text-lg font-bold text-[var(--au-text-primary)]">
                {availableCredits > 0
                  ? (isPortuguese
                    ? availableCredits === 1
                      ? 'Saldo disponível: 1 crédito de consulta'
                      : `Saldo disponível: ${availableCredits} créditos de consulta`
                    : availableCredits === 1
                      ? 'Saldo disponible: 1 crédito de consulta'
                      : `Saldo disponible: ${availableCredits} créditos de consulta`)
                  : reservedCredits > 0
                    ? (isPortuguese
                      ? 'Seu crédito está reservado para a consulta em andamento.'
                      : 'Tu crédito está reservado para tu consulta en curso.')
                    : (isPortuguese
                      ? 'Todos os seus créditos já foram utilizados. A próxima consulta segue o fluxo normal de pagamento.'
                      : 'Ya utilizaste tus créditos disponibles. La próxima consulta vuelve al flujo normal de pago.')}
              </p>

              {availableCredits > 0 ? (
                <p className="text-sm text-[var(--au-text-secondary)]">
                  {isPortuguese
                    ? 'Você entra direto na fila de atendimento imediato sem pagar novamente. Ao concluir a consulta, 1 crédito é descontado automaticamente.'
                    : 'Entrás directo a la fila de atención inmediata sin volver a pagar. Al finalizar la consulta, se descuenta 1 crédito automáticamente.'}
                </p>
              ) : null}
            </div>

            {availableCredits > 0 ? (
              <a
                href="/farmacia/solicitar"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-5 py-2.5 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition-colors hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
              >
                <span>{isPortuguese ? 'Entrar direto na fila' : 'Entrar directo a la fila'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        </div>
      ) : null}

      {!loading && !error && currencyEntries.length > 0 ? (
        <div className="mt-5 flex flex-wrap gap-2.5">
          <BadgeAM variant="primary" size="md">
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--au-brand-primary,#0ea5e9)]" />
            {isPortuguese
              ? `${history?.summary.approvedCount ?? 0} aprovado(s)`
              : `${history?.summary.approvedCount ?? 0} aprobado(s)`}
          </BadgeAM>
          {currencyEntries.map(([currency, totalCents]) => (
            <BadgeAM key={currency} variant="default" size="md">
              {isPortuguese ? 'Total confirmado: ' : 'Total confirmado: '}
              {formatMoneyFromCents(totalCents, currency, locale, { alwaysIncludeCode: true })}
            </BadgeAM>
          ))}
        </div>
      ) : null}

      {downloadError ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] px-4 py-3 text-sm text-[var(--au-danger-text)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{downloadError}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 space-y-3" aria-busy="true">
          <div className="h-24 animate-pulse rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]" />
          <div className="h-24 animate-pulse rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]" />
        </div>
      ) : error ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] px-4 py-4 text-sm text-[var(--au-danger-text)]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <ButtonAM
            variant="secondary"
            size="sm"
            onClick={() => {
              void loadPayments();
            }}
            className="rounded-full"
          >
            {isPortuguese ? 'Tentar novamente' : 'Reintentar'}
          </ButtonAM>
        </div>
      ) : !history || history.payments.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] px-5 py-6 text-sm text-[var(--au-text-secondary)]">
          <p className="font-semibold text-[var(--au-text-primary)]">
            {isPortuguese ? 'Você ainda não tem pagamentos registrados.' : 'Todavía no tenés pagos registrados.'}
          </p>
          <p className="mt-1">
            {isPortuguese
              ? 'Quando um pagamento for confirmado, o comprovante ficará disponível aqui.'
              : 'Cuando se confirme un pago, su comprobante va a aparecer disponible acá.'}
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-4">
          {history.payments.map((item) => {
            const badge = getPaymentBadge(item.paymentStatus, isPortuguese);
            const viewHref = item.receiptViewUrl
              ? `${item.receiptViewUrl}?locale=${locale}`
              : null;
            const showCreditedPill =
              item.creditStatus === 'available' ||
              item.creditStatus === 'reserved' ||
              item.effectiveEntityStatus === 'consulta_acreditada';
            const showConsumedPill = item.creditStatus === 'consumed';

            return (
              <li
                key={`${item.domain}:${item.id}`}
                className="rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-4 transition-colors hover:border-[var(--au-brand-primary,#0ea5e9)] sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-semibold text-[var(--au-text-primary)]">
                        {isPortuguese ? item.conceptPt : item.conceptEs}
                      </p>
                      <BadgeAM variant={badge.variant} dot>
                        {badge.label}
                      </BadgeAM>
                      {showCreditedPill ? (
                        <BadgeAM variant="primary" size="sm">
                          <Ticket className="h-3 w-3 text-[var(--au-brand-primary,#0ea5e9)]" />
                          {isPortuguese ? 'Consulta creditada' : 'Consulta acreditada'}
                        </BadgeAM>
                      ) : null}
                      {showConsumedPill ? (
                        <BadgeAM variant="default" size="sm">
                          {isPortuguese ? 'Crédito utilizado' : 'Crédito utilizado'}
                        </BadgeAM>
                      ) : null}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--au-text-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[var(--au-brand-primary,#0ea5e9)]" />
                        {formatPaymentDate(item.paidAt ?? item.createdAt)}
                      </span>
                      <span>{getProviderLabel(item.provider, isPortuguese)}</span>
                      <span className="font-mono text-[var(--au-text-muted)]">
                        {item.receiptNumber}
                      </span>
                      {item.providerPaymentId ? (
                        <span className="font-mono text-[var(--au-text-muted)]">
                          {isPortuguese ? 'Ref.' : 'Ref.'} #{item.providerPaymentId}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-lg font-bold text-[var(--au-text-primary)]">
                      {formatMoneyFromCents(item.amountCents, item.currency, locale, {
                        alwaysIncludeCode: true,
                      })}
                    </p>
                  </div>
                </div>

                {item.receiptAvailable && viewHref ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-[var(--au-border)] pt-3.5">
                    <a
                      href={viewHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-2 text-sm font-semibold text-[var(--au-text-primary)] transition-colors hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
                    >
                      <ExternalLink className="h-4 w-4 text-[var(--au-brand-primary,#0ea5e9)]" />
                      {isPortuguese ? 'Ver comprovante' : 'Ver comprobante'}
                    </a>
                    <ButtonAM
                      variant="primary"
                      size="md"
                      onClick={() => {
                        void handleDownloadReceipt(item);
                      }}
                      loading={downloadingId === item.id}
                      loadingLabel={isPortuguese ? 'Baixando...' : 'Descargando...'}
                      locale={locale}
                      icon={<Download className="h-4 w-4" />}
                      className="rounded-full"
                    >
                      {isPortuguese ? 'Baixar PDF' : 'Descargar PDF'}
                    </ButtonAM>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </CardAM>
  );
}
