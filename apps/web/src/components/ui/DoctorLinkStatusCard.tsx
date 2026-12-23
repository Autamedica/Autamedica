'use client';

import type { Locale } from '@/i18n/index';
import type {
  DoctorJurisdictionSummary,
  DoctorVerificationViewModel,
  MappedDoctorApiError,
} from '@/lib/doctors/services/doctor-link-state';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Globe2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';

export interface DoctorLinkStatusCardProps {
  viewModel?: DoctorVerificationViewModel;
  apiError?: MappedDoctorApiError;
  locale?: Locale;
  compact?: boolean;
  onRetry?: () => void;
  className?: string;
}

function getLicenseStatusPill(
  status: 'verified' | 'pending_review' | 'pending' | 'rejected' | 'suspended',
  isPt: boolean,
): { label: string; className: string } {
  switch (status) {
    case 'verified':
      return {
        label: isPt ? 'Verificada' : 'Verificada',
        className: 'border-sky-200 bg-sky-50 text-[#0284C7]',
      };
    case 'pending_review':
      return {
        label: isPt ? 'Em revisão' : 'En revisión',
        className: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    case 'rejected':
      return {
        label: isPt ? 'Rejeitada' : 'Rechazada',
        className: 'border-red-200 bg-red-50 text-red-700',
      };
    case 'suspended':
      return {
        label: isPt ? 'Suspensa' : 'Suspendida',
        className: 'border-red-200 bg-red-50 text-red-700',
      };
    default:
      return {
        label: isPt ? 'Pendente' : 'Pendiente',
        className: 'border-slate-200 bg-slate-100 text-slate-700',
      };
  }
}

function formatSinceDate(iso: string | null, locale: Locale): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(locale === 'pt' ? 'pt-BR' : 'es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function JurisdictionSummaryStrip({
  jurisdiction,
  isPt,
}: {
  jurisdiction: DoctorJurisdictionSummary;
  isPt: boolean;
}) {
  const hasPrimary = Boolean(jurisdiction.careCountry || jurisdiction.formattedLicense);
  if (!hasPrimary && jurisdiction.licenses.length === 0) return null;

  return (
    <div className="mt-3 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
          <Globe2 className="h-3.5 w-3.5 text-[#0284C7]" aria-hidden="true" />
          {isPt ? 'Jurisdição profissional:' : 'Jurisdicción profesional:'}
        </span>
        <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 font-medium text-[#0284C7]">
          {jurisdiction.jurisdictionLabel || jurisdiction.countryLabel}
        </span>
        {jurisdiction.formattedLicense && (
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
            {jurisdiction.formattedLicense}
          </span>
        )}
      </div>

      {jurisdiction.licenses.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {jurisdiction.licenses.map((lic, index) => {
            const pill = getLicenseStatusPill(lic.status, isPt);
            return (
              <span
                key={`${lic.formattedLicense}-${lic.jurisdictionLabel ?? index}`}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${pill.className}`}
              >
                <span className="font-mono font-semibold">{lic.formattedLicense}</span>
                {lic.jurisdictionLabel ? <span className="opacity-75">· {lic.jurisdictionLabel}</span> : null}
                <span>· {pill.label}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DoctorLinkStatusCard({
  viewModel,
  apiError,
  locale = 'es',
  compact = false,
  onRetry,
  className = '',
}: DoctorLinkStatusCardProps) {
  const isPt = locale === 'pt';

  const tone = viewModel
    ? viewModel.tone
    : apiError?.verificationState === 'rejected' || apiError?.verificationState === 'suspended'
      ? 'error'
      : apiError?.isLinkOrVerificationBlock
        ? 'warning'
        : 'error';

  const title = viewModel?.title ?? apiError?.title ?? '';
  const whatIsMissing = viewModel?.whatIsMissing ?? apiError?.message ?? '';
  const actorLabel = viewModel?.actorLabel ?? apiError?.actorLabel;
  const nextStep = viewModel?.nextStep ?? apiError?.nextStep;
  const allowedMeanwhile = viewModel?.allowedMeanwhile ?? apiError?.allowedMeanwhile;
  const ctaLabel = viewModel?.ctaLabel ?? apiError?.ctaLabel;
  const ctaHref = viewModel?.ctaHref ?? apiError?.ctaHref;
  const badgeLabel = viewModel?.badgeLabel;
  const correlationId = viewModel?.correlationId ?? apiError?.correlationId ?? null;
  const sinceFormatted = formatSinceDate(viewModel?.since ?? null, locale);

  const toneStyles =
    tone === 'verified'
      ? {
          container: 'border-sky-200 bg-sky-50/70 text-slate-900',
          iconWrap: 'bg-sky-100 text-[#0284C7]',
          badge: 'border-sky-200 bg-white text-[#0284C7]',
          Icon: ShieldCheck,
        }
      : tone === 'info'
        ? {
            container: 'border-sky-200 bg-sky-50/60 text-slate-900',
            iconWrap: 'bg-sky-100 text-[#0284C7]',
            badge: 'border-sky-200 bg-white text-[#0284C7]',
            Icon: Clock,
          }
        : tone === 'warning'
          ? {
              container: 'border-amber-200 bg-amber-50/80 text-slate-900',
              iconWrap: 'bg-amber-100 text-amber-700',
              badge: 'border-amber-200 bg-white text-amber-800',
              Icon: AlertTriangle,
            }
          : {
              container: 'border-red-200 bg-red-50/80 text-slate-900',
              iconWrap: 'bg-red-100 text-red-700',
              badge: 'border-red-200 bg-white text-red-700',
              Icon: ShieldAlert,
            };

  const Icon = toneStyles.Icon;

  return (
    <section
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid="doctor-link-status-card"
      data-verification-state={viewModel?.state ?? apiError?.verificationState ?? 'unknown'}
      className={`rounded-2xl border p-4 sm:p-5 ${toneStyles.container} ${className}`}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneStyles.iconWrap}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {badgeLabel && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneStyles.badge}`}
              >
                {tone === 'verified' ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                {badgeLabel}
              </span>
            )}
            {actorLabel && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700">
                <UserCheck className="h-3.5 w-3.5 text-[#0284C7]" aria-hidden="true" />
                {actorLabel}
              </span>
            )}
            {sinceFormatted && (
              <span className="text-[11px] text-slate-500">
                {isPt ? `Atualizado em ${sinceFormatted}` : `Actualizado el ${sinceFormatted}`}
              </span>
            )}
          </div>

          <h3 className="mt-2 text-sm font-semibold tracking-tight text-slate-900 sm:text-base">
            {title}
          </h3>

          <p className="mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
            {whatIsMissing}
          </p>

          {nextStep && (
            <p className="mt-2 text-xs leading-relaxed text-slate-800 sm:text-sm">
              <span className="font-semibold text-slate-900">
                {isPt ? 'Próximo passo: ' : 'Próximo paso: '}
              </span>
              {nextStep}
            </p>
          )}

          {allowedMeanwhile && !compact && (
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              <span className="font-semibold text-slate-700">
                {isPt ? 'Enquanto isso: ' : 'Mientras tanto: '}
              </span>
              {allowedMeanwhile}
            </p>
          )}

          {allowedMeanwhile && compact && (
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {allowedMeanwhile}
            </p>
          )}

          {viewModel && (
            <JurisdictionSummaryStrip jurisdiction={viewModel.jurisdiction} isPt={isPt} />
          )}

          <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
            {ctaLabel && ctaHref && !viewModel?.isVerified && (
              <a
                href={ctaHref}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0284C7] sm:text-sm"
              >
                {ctaLabel}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:text-sm"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {isPt ? 'Tentar novamente' : 'Reintentar'}
              </button>
            )}
            {correlationId && (
              <span className="font-mono text-[11px] text-slate-500">
                {isPt ? 'Ref. suporte:' : 'Ref. soporte:'} {correlationId.slice(0, 8)}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
