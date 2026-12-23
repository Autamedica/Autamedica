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
  <Phone key="phone-1" className="h-5 w-5 text-[#0EA5E9]" />,
  <Phone key="phone-2" className="h-5 w-5 text-[#0284C7]" />,
  <Heart key="heart" className="h-5 w-5 text-[#0EA5E9]" />,
  <Shield key="shield" className="h-5 w-5 text-[#0284C7]" />,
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
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-6">
        <h2 className="heading-2 mb-2 text-neutral-900">{copy.supportTitle}</h2>
        <p className="text-body text-neutral-700">{copy.supportSubtitle}</p>
      </div>

      <div className="space-y-4">
        {copy.supportResources.map((resource, index) => (
          <div key={resource.name} className="rounded-xl border border-sky-100 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              {resourceIcons[index % resourceIcons.length]}
              <div className="flex-1">
                <h3 className="mb-1 font-semibold text-neutral-900">{resource.name}</h3>
                <p className="mb-2 font-mono text-sm text-neutral-900">{resource.contact}</p>
                <p className="text-sm text-neutral-700">{resource.description}</p>
              </div>
              <ExternalLink className="h-4 w-4 text-neutral-400" />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-sky-200 bg-white p-6">
        <h3 className="heading-3 mb-4 flex items-center gap-2 text-neutral-900">
          <Heart className="h-5 w-5 text-[#0EA5E9]" />
          {copy.emotionalTitle}
        </h3>
        <p className="text-body mb-4 text-neutral-700">{copy.emotionalDesc}</p>
        <button
          type="button"
          onClick={onRequestSupport}
          className="flex w-full items-center justify-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-semibold text-neutral-900 transition hover:border-[#0EA5E9] hover:bg-sky-100"
        >
          <Calendar className="h-4 w-4 text-[#0EA5E9]" />
          {copy.emotionalCta}
        </button>
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50 p-6">
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-neutral-900">
          <MapPin className="h-5 w-5 text-[#0EA5E9]" />
          {copy.accessTitle}
        </h3>
        <ul className="space-y-2 text-sm text-neutral-800">
          {copy.accessItems.map((item, index) => (
            <li key={index}>&bull; {item}</li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-neutral-600">
          {copy.accessFootnote}
        </p>
      </div>
    </div>
  );
}
