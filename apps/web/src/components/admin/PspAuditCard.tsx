import { useState } from 'react';
import { fetchApi } from '@/lib/api-client';
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences';
import type { Locale } from '@/i18n/index';

type Bucket =
  | 'missing_reference'
  | 'invalid_reference'
  | 'psp_consistent'
  | 'psp_mismatch'
  | 'psp_pending'
  | 'provider_unavailable';
type BucketCounts = Record<Bucket, number>;
type ProviderAudit = {
  auditedRecords: number;
  truncatedAt50: boolean;
  byCurrency: Record<string, { total: number; byBucket: BucketCounts }>;
  bankSettled: false;
};

const BUCKET_LABELS: { key: Bucket; labelEs: string; labelPt: string }[] = [
  { key: 'psp_consistent', labelEs: 'Coinciden con Mercado Pago', labelPt: 'Coincidem com Mercado Pago' },
  { key: 'psp_mismatch', labelEs: 'Discrepancias', labelPt: 'Divergências' },
  { key: 'psp_pending', labelEs: 'Pendientes en Mercado Pago', labelPt: 'Pendentes no Mercado Pago' },
  { key: 'missing_reference', labelEs: 'Sin identificador de cobro', labelPt: 'Sem identificador de cobrança' },
  { key: 'invalid_reference', labelEs: 'Referencia no verificable', labelPt: 'Referência não verificável' },
  { key: 'provider_unavailable', labelEs: 'Proveedor no accesible', labelPt: 'Provedor inacessível' },
];

export function PspAuditCard({ initialLocale }: { initialLocale?: Locale } = {}) {
  const { dict, isPt, formatNumber, translateError } = useAdminPreferences({ initialLocale });
  const [audit, setAudit] = useState<ProviderAudit | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAudit = async () => {
    setPending(true);
    setError(null);
    try {
      const result = await fetchApi<ProviderAudit>('/api/admin/finance/psp-audit');
      setAudit(result);
    } catch (cause) {
      setError(
        translateError(
          cause,
          isPt ? 'Não foi possível verificar com o provedor.' : 'No se pudo verificar con el proveedor.',
        ),
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">{dict.admin.finance.pspAuditTitle}</h3>
          <p className="text-xs text-slate-600">
            {isPt
              ? 'Consulta somente leitura. Não modifica pagamentos nem consultas.'
              : 'Consulta de solo lectura. No modifica pagos ni citas.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runAudit()}
          disabled={pending}
          className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
        >
          {pending
            ? isPt ? 'Verificando…' : 'Verificando…'
            : isPt ? 'Verificar cobranças com provedor' : 'Verificar cobros con proveedor'}
        </button>
      </div>
      <p className="text-xs text-amber-900 bg-amber-50 p-2 rounded">
        {isPt
          ? 'Coincidência com o Mercado Pago NÃO equivale a dinheiro liquidado no banco. Cobranças externas via PIX são conciliadas separadamente.'
          : 'Coincidencia con Mercado Pago NO equivale a dinero liquidado en el banco. Los cobros externos por PIX se concilian por separado.'}
      </p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {audit && (
        <>
          <p className="text-sm text-slate-700">
            {isPt ? 'Operações examinadas:' : 'Operaciones examinadas:'}{' '}
            {formatNumber(audit.auditedRecords)}
            {audit.truncatedAt50 ? (isPt ? ' (primeiras 50)' : ' (primeras 50)') : ''}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(audit.byCurrency).map(([currency, row]) => (
              <div key={currency} className="border border-slate-200 rounded-lg p-3">
                <p className="font-semibold text-slate-900">
                  {currency} · {formatNumber(row.total)} {isPt ? 'registros' : 'registros'}
                </p>
                <dl className="mt-2 space-y-1 text-xs">
                  {BUCKET_LABELS.map((item) => (
                    <div key={item.key} className="flex justify-between gap-2">
                      <dt className="text-slate-600">{isPt ? item.labelPt : item.labelEs}</dt>
                      <dd className="font-semibold text-slate-900 tabular-nums">
                        {formatNumber(row.byBucket[item.key] ?? 0)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
