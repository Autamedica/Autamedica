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
  <CheckCircle key="check" className="h-5 w-5 text-green-400" />,
  <Shield key="shield" className="h-5 w-5 text-blue-400" />,
  <FileText key="file" className="h-5 w-5 text-blue-600" />,
  <Info key="info" className="h-5 w-5 text-yellow-400" />,
  <Heart key="heart" className="h-5 w-5 text-rose-600" />,
  <Users key="users" className="h-5 w-5 text-amber-700" />,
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
      <div className="bg-am-primary-50 border-2 border-am-primary-200 rounded-xl p-6">
        <div className="flex items-start gap-3">
          <Scale className="h-6 w-6 text-am-primary-700 flex-shrink-0" />
          <div>
            <h2 className="heading-2 mb-2">{copy.rightsLawTitle}</h2>
            <p className="text-am-primary-900 text-sm leading-relaxed">
              {copy.rightsLawDesc}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {copy.rightsItems.map((right, index) => (
          <div key={right.title} className="bg-white border border-stone-200 shadow-md rounded-lg p-4">
            <div className="flex items-start gap-3">
              {rightIcons[index % rightIcons.length]}
              <div>
                <h3 className="font-semibold text-[var(--au-text-primary)] mb-1">{right.title}</h3>
                <p className="text-[var(--au-text-secondary)] text-sm">{right.description}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-am-primary-50 border-2 border-am-primary-200 rounded-xl p-6">
        <h3 className="text-lg font-bold text-[var(--au-text-primary)] mb-4 flex items-center gap-2">
          <Stethoscope className="h-5 w-5 text-am-primary-400" />
          {copy.dutiesTitle}
        </h3>
        <ul className="space-y-3 text-sm text-am-primary-900">
          {copy.dutiesItems.map((duty, index) => (
            <li key={index} className="flex items-start gap-2">
              <span className="text-am-primary-400 mt-0.5">&bull;</span>
              <span>{duty}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
