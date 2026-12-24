'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCcw,
} from 'lucide-react';
import { fetchApi } from '@/lib/api-client';
import type { Locale } from '@/i18n/index';
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation';
import type {
  PatientPaymentHistoryItem,
  PatientPaymentsOverview,
} from '@/lib/patients/services/patient-payments.service';
import { CardAM } from '@/components/ui';

interface PatientPaymentsHistorySectionProps {
  locale: Locale;
}

function formatMoney(amountMinor: number, currency: 'ARS' | 'BRL', isPortuguese: boolean): string {
  return new Intl.NumberFormat(isPortuguese ? 'pt-BR' : 'es-AR', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
  }).format(amountMinor / 100);
}

function formatPaymentDate(value: string | null, isPortuguese: boolean): string {
  if (!value) return isPortuguese ? 'Sem data' : 'Sin fecha';
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return isPortuguese ? 'Sem data' : 'Sin fecha';
  return parsed.toLocaleDateString(isPortuguese ? 'pt-BR' : 'es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getStatusBadge(
  item: PatientPaymentHistoryItem,
  isPortuguese: boolean,
): { label: string; className: string } {
  if (item.displayStatus === 'consulta_acreditada') {
    return {
      label: 'Consulta acreditada',
      className: 'border-sky-300 bg-sky-100 text-slate-900',
    };
  }
  if (item.displayStatus === 'pagado') {
    return {
      label: isPortuguese ? 'Pagamento confirmado' : 'Pago confirmado',
      className: 'border-sky-200 bg-sky-50 text-slate-900',
    };
  }
  if (item.displayStatus === 'reembolsado') {
    return {
      label: 'Reembolsado',
      className: 'border-slate-200 bg-slate-100 text-slate-700',
    };
  }
  if (item.displayStatus === 'rechazado') {
    return {
      label: isPortuguese ? 'Não aprovado' : 'No aprobado',
      className: 'border-rose-200 bg-rose-50 text-rose-700',
    };
  }
  return {
    label: isPortuguese ? 'Pagamento pendente' : 'Pago pendiente',
    className: 'border-slate-200 bg-slate-50 text-slate-700',
  };
}

export function PatientPaymentsHistorySection({ locale }: PatientPaymentsHistorySectionProps) {
  const isPortuguese = locale === 'pt';
  const [overview, setOverview] = useState<PatientPaymentsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchApi<PatientPaymentsOverview>('/api/patients/payments');
      setOverview(data);
    } catch {
      setError(
        isPortuguese
          ? 'Não foi possível carregar seus pagamentos e comprovantes agora.'
          : 'No pudimos cargar tus pagos y comprobantes en este momento.',
      );
    } finally {
      setLoading(false);
    }
  }, [isPortuguese]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const availableCount = overview?.summary.availableCount ?? 0;
  const reservedCount = overview?.summary.reservedCount ?? 0;
  const hasAccredited = overview?.summary.hasAccreditedConsultation === true;
  const payments = overview?.payments ?? [];

  return (
    <section id="payments-history" aria-label={isPortuguese ? 'Pagamentos e comprovantes' : 'Pagos y comprobantes'}>
      <CardAM variant="default" padding="lg" className="rounded-[2rem]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
              <CreditCard className="h-5 w-5 text-[#0EA5E9]" aria-hidden="true" />
              {isPortuguese ? 'Pagamentos e créditos de consulta' : 'Pagos y créditos de consulta'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isPortuguese
                ? 'Consulte seus créditos disponíveis e baixe comprovantes em PDF.'
                : 'Consultá tus créditos disponibles y descargá comprobantes en PDF.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadPayments()}
            disabled={loading}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-sky-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 transition hover:border-[#0EA5E9] hover:bg-sky-50 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0EA5E9]" aria-hidden="true" />
            ) : (
              <RefreshCcw className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
            )}
            <span>{isPortuguese ? 'Atualizar' : 'Actualizar'}</span>
          </button>
        </div>

        {hasAccredited && (
          <div
            data-testid="patient-accredited-consultation-banner"
            className="mt-5 flex flex-col gap-3 rounded-2xl border border-sky-300 bg-sky-50 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0EA5E9] px-3 py-1 text-xs font-bold text-slate-950">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Consulta acreditada
                </span>
                <span className="text-xs font-semibold text-slate-800 tabular-nums">
                  {availableCount > 0
                    ? isPortuguese
                      ? `${availableCount} crédito${availableCount === 1 ? '' : 's'} disponível${availableCount === 1 ? '' : 'is'}`
                      : `${availableCount} crédito${availableCount === 1 ? '' : 's'} disponible${availableCount === 1 ? '' : 's'}`
                    : isPortuguese
                      ? `${reservedCount} em atendimento`
                      : `${reservedCount} en curso`}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-700">
                {isPortuguese
                  ? 'Você já tem uma consulta paga acreditada. Pode entrar diretamente na fila de plantão sem pagar novamente.'
                  : 'Tenés una consulta pagada acreditada. Podés ingresar directo a la fila de guardia sin volver a pagar.'}
              </p>
            </div>

            {availableCount > 0 && (
              <a
                href={PATIENT_CANONICAL_ROUTES.pharmacyCare}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-[#0284C7]"
              >
                <span>
                  {isPortuguese ? 'Entrar na fila com meu crédito' : 'Entrar a la fila con mi crédito'}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            {error}
          </p>
        )}

        {loading && !overview ? (
          <div className="mt-5 space-y-3">
            <div className="h-16 animate-pulse rounded-2xl bg-sky-50" />
            <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        ) : payments.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-sm text-slate-600">
            <FileText className="mx-auto mb-2 h-5 w-5 text-slate-400" aria-hidden="true" />
            <p>
              {isPortuguese
                ? 'Ainda não há pagamentos registrados nesta conta.'
                : 'Todavía no hay pagos registrados en esta cuenta.'}
            </p>
          </div>
        ) : (
          <ul className="mt-5 space-y-3">
            {payments.map((item) => {
              const badge = getStatusBadge(item, isPortuguese);
              const langSuffix = `lang=${isPortuguese ? 'pt' : 'es'}`;
              const viewHref = `${item.receiptUrl}?${langSuffix}`;
              const downloadHref = `${item.receiptDownloadUrl}&${langSuffix}`;
              const domainLabel =
                item.domain === 'pharmacy_dispatch'
                  ? isPortuguese
                    ? 'Consulta médica de plantão'
                    : 'Consulta médica de guardia'
                  : isPortuguese
                    ? 'Consulta agendada'
                    : 'Consulta programada';

              return (
                <li
                  key={`${item.domain}-${item.id}`}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{domainLabel}</span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      <strong className="font-semibold tabular-nums text-slate-900">
                        {formatMoney(item.amountMinor, item.currency, isPortuguese)}
                      </strong>
                      {' · '}
                      {formatPaymentDate(item.paidAt ?? item.createdAt, isPortuguese)}
                      {' · '}
                      Ref {item.id.slice(0, 8).toUpperCase()}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <a
                      href={viewHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 transition hover:border-[#0EA5E9] hover:bg-sky-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
                      <span>{isPortuguese ? 'Ver PDF' : 'Ver PDF'}</span>
                    </a>
                    <a
                      href={downloadHref}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#0EA5E9] px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-[#0284C7]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isPortuguese ? 'Baixar PDF' : 'Descargar PDF'}</span>
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardAM>
    </section>
  );
}
