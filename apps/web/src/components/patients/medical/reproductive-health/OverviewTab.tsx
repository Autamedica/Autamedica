'use client';

import { CheckCircle, Shield, Clock, Heart, BookOpen } from 'lucide-react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';

const cardStyles = [
  { icon: <CheckCircle className="h-5 w-5 text-[#0EA5E9]" /> },
  { icon: <Shield className="h-5 w-5 text-[#0284C7]" /> },
  { icon: <Clock className="h-5 w-5 text-[#0EA5E9]" /> },
  { icon: <Heart className="h-5 w-5 text-[#0284C7]" /> },
] as const;

interface InfoCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
}

function InfoCard({ icon, title, description }: InfoCardProps) {
  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4">
      <div className="flex items-start gap-3">
        {icon}
        <div>
          <h3 className="mb-1 font-semibold text-neutral-900">{title}</h3>
          <p className="text-sm text-neutral-700">{description}</p>
        </div>
      </div>
    </div>
  );
}

interface OverviewTabProps {
  locale?: Locale;
  jurisdiction?: 'AR' | 'BR';
}

export function OverviewTab({ locale, jurisdiction = 'AR' }: OverviewTabProps) {
  const effectiveLocale = resolveClientLocale(locale);
  const { dict } = getClientI18n(effectiveLocale);
  const copy = jurisdiction === 'BR' ? dict.patientPortal.reproductive.br : dict.patientPortal.reproductive.ar;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-sky-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-start gap-3">
          <BookOpen className="h-6 w-6 text-[#0EA5E9]" />
          <div>
            <h2 className="heading-2 mb-2 text-neutral-900">{copy.overviewTitle}</h2>
            <p className="text-body leading-relaxed text-neutral-700">{copy.overviewParagraph1}</p>
            <p className="text-body mt-2 leading-relaxed text-neutral-700">{copy.overviewParagraph2}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {copy.overviewCards.map((card, index) => {
          const style = cardStyles[index % cardStyles.length];
          return (
            <InfoCard
              key={card.title}
              icon={style.icon}
              title={card.title}
              description={card.description}
            />
          );
        })}
      </div>
    </div>
  );
}
