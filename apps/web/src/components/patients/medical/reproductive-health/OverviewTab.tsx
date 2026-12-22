'use client';

import { CheckCircle, Shield, Clock, Heart, BookOpen } from 'lucide-react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';

const bgMap: Record<string, string> = {
  green: 'bg-emerald-50 border-emerald-200',
  blue: 'bg-am-primary-50 border-am-primary-200',
  yellow: 'bg-amber-50 border-amber-200',
  rose: 'bg-rose-50 border-rose-200',
};

const cardStyles = [
  { color: 'green', icon: <CheckCircle className="h-5 w-5 text-green-400" /> },
  { color: 'blue', icon: <Shield className="h-5 w-5 text-blue-400" /> },
  { color: 'yellow', icon: <Clock className="h-5 w-5 text-yellow-400" /> },
  { color: 'rose', icon: <Heart className="h-5 w-5 text-rose-600" /> },
] as const;

interface InfoCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  color: string;
}

function InfoCard({ icon, title, description, color }: InfoCardProps) {
  const colorClasses = bgMap[color] ?? 'bg-[var(--au-surface)] border-[var(--au-border)]';

  return (
    <div className={`${colorClasses} border rounded-xl p-4`}>
      <div className="flex items-start gap-3">
        {icon}
        <div>
          <h3 className="font-semibold text-[var(--au-text-primary)] mb-1">{title}</h3>
          <p className="text-[var(--au-text-secondary)] text-sm">{description}</p>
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
      <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-md">
        <div className="flex items-start gap-3 mb-4">
          <BookOpen className="h-6 w-6 text-[var(--au-text-secondary)]" />
          <div>
            <h2 className="heading-2 mb-2">{copy.overviewTitle}</h2>
            <p className="text-body leading-relaxed">{copy.overviewParagraph1}</p>
            <p className="text-body leading-relaxed mt-2">{copy.overviewParagraph2}</p>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {copy.overviewCards.map((card, index) => {
          const style = cardStyles[index % cardStyles.length];
          return (
            <InfoCard
              key={card.title}
              icon={style.icon}
              title={card.title}
              description={card.description}
              color={style.color}
            />
          );
        })}
      </div>
    </div>
  );
}
