import { useEffect, useState } from 'react';
import { fetchApi } from '@/lib/api-client';
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences';
import type { Locale } from '@/i18n/index';

interface QualityReport {
  overdueUnverified: number;
  overdueWithApprovedPayment: number;
  historicNoShowWithApprovedPayment: number;
}

export function AttendanceQualityCard({ initialLocale }: { initialLocale?: Locale } = {}) {
  const { dict, isPt, formatNumber } = useAdminPreferences({ initialLocale });
  const [data, setData] = useState<QualityReport | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    void fetchApi<QualityReport>('/api/admin/finance/attendance-quality')
      .then(setData)
      .catch(() => setError(true));
  }, []);
  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
      <h3 className="font-semibold text-amber-950">{dict.admin.finance.attendanceQualityTitle}</h3>
      {error ? (
        <p className="text-sm text-amber-900">
          {isPt
            ? 'Dados indisponíveis; verifique o acesso do administrador.'
            : 'Datos no disponibles; comprobar acceso del administrador.'}
        </p>
      ) : !data ? (
        <p className="text-sm text-amber-900">{dict.admin.common.loading}</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-3">
          <div>
            <strong className="text-xl block tabular-nums">{formatNumber(data.overdueUnverified)}</strong>
            <span className="text-sm">
              {isPt
                ? 'Consultas vencidas pendentes de verificar presença'
                : 'Citas vencidas pendientes de verificar asistencia'}
            </span>
          </div>
          <div>
            <strong className="text-xl block tabular-nums">{formatNumber(data.overdueWithApprovedPayment)}</strong>
            <span className="text-sm">
              {isPt ? 'Delas com pagamento aprovado na base' : 'De ellas con pago aprobado en base'}
            </span>
          </div>
          <div>
            <strong className="text-xl block tabular-nums">{formatNumber(data.historicNoShowWithApprovedPayment)}</strong>
            <span className="text-sm">
              {isPt
                ? 'No-show históricos com pagamento aprovado: revisar caso a caso'
                : 'No-show históricos con pago aprobado: revisar caso por caso'}
            </span>
          </div>
        </div>
      )}
      <p className="text-xs text-amber-900">
        {isPt
          ? 'Nenhuma consulta passada foi alterada. Uma ausência exige comprovação; um pagamento aprovado no Supabase não equivale a liquidação bancária.'
          : 'No se modificaron citas pasadas. Una ausencia requiere comprobación; un pago aprobado en Supabase no equivale a liquidación bancaria.'}
      </p>
    </section>
  );
}
