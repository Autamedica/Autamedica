'use client';

import {
  CheckCircle,
  Shield,
  FileText,
  Info,
  Heart,
  Users,
  Scale,
  Stethoscope,
} from 'lucide-react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';

const rightIcons = [
  <CheckCircle key="check" className="h-5 w-5 text-[#0EA5E9]" />,
  <Shield key="shield" className="h-5 w-5 text-[#0284C7]" />,
  <FileText key="file" className="h-5 w-5 text-[#0EA5E9]" />,
  <Info key="info" className="h-5 w-5 text-[#0284C7]" />,
  <Heart key="heart" className="h-5 w-5 text-[#0EA5E9]" />,
  <Users key="users" className="h-5 w-5 text-[#0284C7]" />,
];

interface RightsTabProps {
  locale?: Locale;
  jurisdiction?: 'AR' | 'BR';
}

export function RightsTab({ locale, jurisdiction = 'AR' }: RightsTabProps) {
  const effectiveLocale = resolveClientLocale(locale);
  const { dict } = getClientI18n(effectiveLocale);
  const copy = jurisdiction === 'BR' ? dict.patientPortal.reproductive.br : dict.patientPortal.reproductive.ar;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-6">
        <div className="flex items-start gap-3">
          <Scale className="h-6 w-6 flex-shrink-0 text-[#0284C7]" />
          <div>
            <h2 className="heading-2 mb-2 text-neutral-900">{copy.rightsLawTitle}</h2>
            <p className="text-sm leading-relaxed text-neutral-800">
              {copy.rightsLawDesc}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {copy.rightsItems.map((right, index) => (
          <div key={right.title} className="rounded-xl border border-sky-100 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              {rightIcons[index % rightIcons.length]}
              <div>
                <h3 className="mb-1 font-semibold text-neutral-900">{right.title}</h3>
                <p className="text-sm text-neutral-700">{right.description}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50 p-6">
        <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-neutral-900">
          <Stethoscope className="h-5 w-5 text-[#0EA5E9]" />
          {copy.dutiesTitle}
        </h3>
        <ul className="space-y-3 text-sm text-neutral-800">
          {copy.dutiesItems.map((duty, index) => (
            <li key={index} className="flex items-start gap-2">
              <span className="mt-0.5 text-[#0EA5E9]">&bull;</span>
              <span>{duty}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
