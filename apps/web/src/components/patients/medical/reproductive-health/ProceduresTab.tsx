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
      <div className="bg-white border border-stone-200 shadow-md rounded-xl p-6">
        <h2 className="text-xl font-bold text-[var(--au-text-primary)] mb-4">{copy.proceduresTitle}</h2>
        <div className="space-y-4">
          {copy.methods.map((method, index) => (
            <div key={index} className="bg-[var(--au-surface)] border-2 border-[var(--au-border)] rounded-lg p-4">
              <h3 className="font-bold text-[var(--au-text-primary)] mb-2">{method.name}</h3>
              <div className="space-y-2 text-sm text-[var(--au-text-secondary)]">
                <p><strong className="text-[var(--au-text-primary)]">{copy.descriptionLabel}</strong> {method.description}</p>
                <p><strong className="text-[var(--au-text-primary)]">{copy.periodLabel}</strong> {method.weeks}</p>
                <p><strong className="text-[var(--au-text-primary)]">{copy.processLabel}</strong> {method.process}</p>
                <p><strong className="text-[var(--au-text-primary)]">{copy.durationLabel}</strong> {method.duration}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-6">
        <h3 className="text-lg font-bold text-amber-900 mb-4 flex items-center gap-2">
          <Info className="h-5 w-5 text-amber-600" />
          {copy.expectedTitle}
        </h3>
        <ul className="space-y-2 text-sm text-amber-900">
          {copy.expectedItems.map((effect, index) => (
            <li key={index} className="flex items-start gap-2">
              <CheckCircle className="h-4 w-4 text-amber-400 mt-0.5 flex-shrink-0" />
              <span>{effect}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="bg-red-50 border-2 border-red-200 rounded-xl p-6">
        <h3 className="text-lg font-bold text-red-900 mb-4 flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-red-600" />
          {copy.warningsTitle}
        </h3>
        <ul className="space-y-2 text-sm text-red-900">
          {copy.warningsItems.map((warning, index) => (
            <li key={index} className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-red-400 mt-0.5 flex-shrink-0" />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onRequestCall}
          className="mt-4 w-full bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-lg font-semibold text-sm transition flex items-center justify-center gap-2"
        >
          <Phone className="h-4 w-4" />
          {rootCopy.urgentAction}
        </button>
      </div>

      <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-6">
        <h3 className="text-lg font-bold text-emerald-900 mb-4 flex items-center gap-2">
          <Heart className="h-5 w-5 text-emerald-700" />
          {copy.aftercareTitle}
        </h3>
        <div className="space-y-3 text-sm text-emerald-900">
          {copy.aftercareItems.map((item, index) => (
            <p key={index}>&bull; {item}</p>
          ))}
        </div>
      </div>
    </div>
  );
}
