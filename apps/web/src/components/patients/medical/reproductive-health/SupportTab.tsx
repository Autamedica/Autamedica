'use client';

import {
  Phone,
  Heart,
  Shield,
  ExternalLink,
  MapPin,
  Calendar,
} from 'lucide-react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';

const resourceIcons = [
  <Phone key="phone-1" className="h-5 w-5 text-green-400" />,
  <Phone key="phone-2" className="h-5 w-5 text-blue-400" />,
  <Heart key="heart" className="h-5 w-5 text-rose-600" />,
  <Shield key="shield" className="h-5 w-5 text-[var(--au-text-secondary)]" />,
];

interface SupportTabProps {
  locale?: Locale;
  jurisdiction?: 'AR' | 'BR';
  onRequestSupport?: () => void;
}

export function SupportTab({ locale, jurisdiction = 'AR', onRequestSupport }: SupportTabProps) {
  const effectiveLocale = resolveClientLocale(locale);
  const { dict } = getClientI18n(effectiveLocale);
  const copy = jurisdiction === 'BR' ? dict.patientPortal.reproductive.br : dict.patientPortal.reproductive.ar;

  return (
    <div className="space-y-6">
      <div className="bg-rose-50 border-2 border-rose-200 rounded-xl p-6">
        <h2 className="heading-2 mb-2">{copy.supportTitle}</h2>
        <p className="text-body">{copy.supportSubtitle}</p>
      </div>

      <div className="space-y-4">
        {copy.supportResources.map((resource, index) => (
          <div key={resource.name} className="bg-white border border-stone-200 shadow-md rounded-xl p-4">
            <div className="flex items-start gap-3">
              {resourceIcons[index % resourceIcons.length]}
              <div className="flex-1">
                <h3 className="font-semibold text-[var(--au-text-primary)] mb-1">{resource.name}</h3>
                <p className="text-[var(--au-text-primary)] font-mono text-sm mb-2">{resource.contact}</p>
                <p className="text-[var(--au-text-secondary)] text-sm">{resource.description}</p>
              </div>
              <ExternalLink className="h-4 w-4 text-[var(--au-text-primary)]/50" />
            </div>
          </div>
        ))}
      </div>

      <div className="bg-[var(--au-surface)] border-2 border-[var(--au-border)] rounded-xl p-6">
        <h3 className="heading-3 mb-4 flex items-center gap-2">
          <Heart className="h-5 w-5 text-rose-600" />
          {copy.emotionalTitle}
        </h3>
        <p className="text-body mb-4">{copy.emotionalDesc}</p>
        <button
          type="button"
          onClick={onRequestSupport}
          className="w-full btn-secondary-ivory px-4 py-2 text-sm flex items-center justify-center gap-2"
        >
          <Calendar className="h-4 w-4" />
          {copy.emotionalCta}
        </button>
      </div>

      <div className="bg-am-primary-50 border-2 border-am-primary-200 rounded-xl p-6">
        <h3 className="text-lg font-bold text-[var(--au-text-primary)] mb-4 flex items-center gap-2">
          <MapPin className="h-5 w-5 text-am-primary-400" />
          {copy.accessTitle}
        </h3>
        <ul className="space-y-2 text-sm text-am-primary-900">
          {copy.accessItems.map((item, index) => (
            <li key={index}>&bull; {item}</li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-am-primary-700">
          {copy.accessFootnote}
        </p>
      </div>
    </div>
  );
}
