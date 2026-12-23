'use client';

import { CheckCircle, AlertCircle, Info, Heart, Phone } from 'lucide-react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';

interface ProceduresTabProps {
  locale?: Locale;
  jurisdiction?: 'AR' | 'BR';
  onRequestCall?: () => void;
}

export function ProceduresTab({ locale, jurisdiction = 'AR', onRequestCall }: ProceduresTabProps) {
  const effectiveLocale = resolveClientLocale(locale);
  const { dict } = getClientI18n(effectiveLocale);
  const rootCopy = dict.patientPortal.reproductive;
  const copy = jurisdiction === 'BR' ? rootCopy.br : rootCopy.ar;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-sky-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-xl font-bold text-neutral-900">{copy.proceduresTitle}</h2>
        <div className="space-y-4">
          {copy.methods.map((method, index) => (
            <div key={index} className="rounded-xl border border-sky-100 bg-sky-50/40 p-4">
              <h3 className="mb-2 font-bold text-neutral-900">{method.name}</h3>
              <div className="space-y-2 text-sm text-neutral-700">
                <p><strong className="text-neutral-900">{copy.descriptionLabel}</strong> {method.description}</p>
                <p><strong className="text-neutral-900">{copy.periodLabel}</strong> {method.weeks}</p>
                <p><strong className="text-neutral-900">{copy.processLabel}</strong> {method.process}</p>
                <p><strong className="text-neutral-900">{copy.durationLabel}</strong> {method.duration}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50 p-6">
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-neutral-900">
          <Info className="h-5 w-5 text-[#0EA5E9]" />
          {copy.expectedTitle}
        </h3>
        <ul className="space-y-2 text-sm text-neutral-800">
          {copy.expectedItems.map((effect, index) => (
            <li key={index} className="flex items-start gap-2">
              <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#0EA5E9]" />
              <span>{effect}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl border-2 border-red-200 bg-red-50 p-6">
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-red-900">
          <AlertCircle className="h-5 w-5 text-red-600" />
          {copy.warningsTitle}
        </h3>
        <ul className="space-y-2 text-sm text-red-900">
          {copy.warningsItems.map((warning, index) => (
            <li key={index} className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-500" />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onRequestCall}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
        >
          <Phone className="h-4 w-4" />
          {rootCopy.urgentAction}
        </button>
      </div>

      <div className="rounded-xl border border-sky-200 bg-white p-6">
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-neutral-900">
          <Heart className="h-5 w-5 text-[#0EA5E9]" />
          {copy.aftercareTitle}
        </h3>
        <div className="space-y-3 text-sm text-neutral-800">
          {copy.aftercareItems.map((item, index) => (
            <p key={index}>&bull; {item}</p>
          ))}
        </div>
      </div>
    </div>
  );
}
