import { patientSpecialty } from '@/i18n/patient-catalog';
import { useState } from 'react';
import { motion } from 'framer-motion';
import { Star, MapPin, CheckCircle2, Stethoscope } from 'lucide-react';
import { formatMoneyFromCents } from '@/lib/payments/money';
import { patientCareHref, PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation';
import type { BillingCurrencyCode } from '@/i18n/patient-localization';
import { BadgeAM, useEffectiveReducedMotion } from '@/components/ui';
import type { Doctor } from './types';

function resolveDoctorCurrency(doctor: Doctor): BillingCurrencyCode | null {
  if (doctor.currency === 'BRL' || doctor.currency === 'ARS') {
    return doctor.currency;
  }
  if (doctor.careCountry === 'BR') return 'BRL';
  if (doctor.careCountry === 'AR') return 'ARS';
  if (doctor.matricula?.toUpperCase().includes('CRM')) return 'BRL';
  if (doctor.matricula?.toUpperCase().includes('MN') || doctor.matricula?.toUpperCase().includes('MP')) {
    return 'ARS';
  }
  if (
    doctor.city?.includes('Brasil') ||
    doctor.city?.includes('SP') ||
    doctor.city?.includes('RJ')
  ) {
    return 'BRL';
  }
  return null;
}

function getInitials(name?: string): string {
  if (!name) return 'DR';
  const clean = name.replace(/^(Dr\.|Dra\.|Doctor|Doctora)\s+/i, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface DoctorCardProps {
  doctor: Doctor;
  index: number;
  compact?: boolean;
  locale?: 'es' | 'pt';
}

export function DoctorCard({ doctor, index, compact = false, locale = 'es' }: DoctorCardProps) {
  const specialty = patientSpecialty(doctor.specialty, locale);
  const [imgError, setImgError] = useState(false);
  const reducedMotion = useEffectiveReducedMotion();
  const hasPhoto = Boolean(doctor.photoUrl && !imgError);

  const isAvailable = doctor.availability === 'available';
  const isAvailableToday = doctor.availability === 'today';
  const isAvailableTomorrow = doctor.availability === 'tomorrow';

  const resolvedCurrency = resolveDoctorCurrency(doctor);
  const hasValidPrice = Boolean(doctor.price && doctor.price > 0 && resolvedCurrency);
  const priceFormatted = hasValidPrice
    ? formatMoneyFromCents(doctor.price, resolvedCurrency, locale)
    : (locale === 'pt' ? 'Valor a confirmar' : 'Valor a confirmar');

  const compactSubtitle = [doctor.hospital, doctor.university || doctor.city].filter(Boolean).join(' • ');

  if (compact) {
    return (
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.26, delay: index * 0.04 }}
        whileHover={reducedMotion ? undefined : { y: -3 }}
        className="au-interactive group relative flex items-center bg-[var(--au-bg)] rounded-[22px] border border-[var(--au-sky-border,#bae6fd)] p-3.5 w-[310px] md:w-[325px] shrink-0 gap-3.5 overflow-hidden shadow-[var(--au-elevation-card)] hover:shadow-md hover:border-[var(--au-brand-primary,#0ea5e9)] transition-all duration-200 motion-reduce:transition-none"
      >
        <div className="relative size-20 shrink-0 rounded-[18px] overflow-hidden bg-[var(--au-sky-subtle,#f0f9ff)] ring-1 ring-[var(--au-sky-border,#bae6fd)]">
          {hasPhoto ? (
            <img
              src={doctor.photoUrl ?? ''}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-top transition-transform duration-300 motion-reduce:transition-none group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[var(--au-sky-subtle,#f0f9ff)] via-[var(--au-bg)] to-[var(--au-sky-tint,#e0f2fe)] text-[var(--au-text-primary)] select-none relative overflow-hidden group-hover:scale-105 transition-transform duration-300 motion-reduce:transition-none">
              <div className="size-9 rounded-xl bg-[var(--au-bg)] border border-[var(--au-sky-border,#bae6fd)] flex items-center justify-center shadow-xs mb-0.5">
                <span className="text-xs font-black text-[var(--au-text-primary)] tracking-tight">
                  {getInitials(doctor.name)}
                </span>
              </div>
              <span className="text-[9px] font-bold tracking-wider text-[var(--au-text-muted)] uppercase">
                {locale === 'pt' ? 'Médico' : 'Médico'}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col flex-grow min-w-0 justify-between h-full py-0.5">
          <div>
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <h3 className="text-sm font-extrabold text-[var(--au-text-primary)] tracking-tight truncate">
                {doctor.name}
              </h3>
              {typeof doctor.rating === 'number' && !isNaN(doctor.rating) && (
                <div className="flex items-center gap-1 text-xs font-semibold text-[var(--au-text-secondary)] shrink-0">
                  <Star className="size-3 fill-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-primary,#0ea5e9)]" aria-hidden="true" />
                  <span>{doctor.rating.toFixed(1)}</span>
                </div>
              )}
            </div>
            <p className="text-xs font-semibold text-[var(--au-text-secondary)] truncate">
              {specialty}
            </p>
            {compactSubtitle ? (
              <p className="text-[11px] text-[var(--au-text-muted)] truncate mt-0.5">
                {compactSubtitle}
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-[var(--au-border)]">
            <div>
              {hasValidPrice && (
                <span className="text-[10px] text-[var(--au-text-muted)] block -mb-0.5">
                  {locale === 'pt' ? 'A partir de' : 'Desde'}
                </span>
              )}
              <span className={hasValidPrice ? "text-xs md:text-sm font-black tabular-nums text-[var(--au-text-primary)]" : "text-xs font-semibold text-[var(--au-text-muted)]"}>
                {priceFormatted}
              </span>
            </div>
            <a
              href={patientCareHref({ doctor: doctor.id })}
              className="au-press inline-flex min-h-[36px] items-center px-3.5 py-1.5 bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)] text-xs font-bold rounded-full transition-all duration-200 motion-reduce:transition-none shadow-sm text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-1"
            >
              {locale === 'pt' ? 'Agendar' : 'Agendar'}
            </a>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.32, delay: index * 0.06, ease: [0.16, 1, 0.3, 1] }}
      whileHover={reducedMotion ? undefined : { y: -6, transition: { duration: 0.2 } }}
      className="group relative flex flex-col bg-[var(--au-bg)] rounded-[28px] border border-[var(--au-sky-border,#bae6fd)] overflow-hidden shadow-[var(--au-elevation-card)] hover:shadow-xl hover:border-[var(--au-brand-primary,#0ea5e9)] transition-all duration-300 motion-reduce:transition-none w-[300px] shrink-0 snap-center md:snap-start"
    >
      {/* Photo Section */}
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-[var(--au-sky-subtle,#f0f9ff)]">
        {hasPhoto ? (
          <motion.img
            src={doctor.photoUrl ?? ''}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-top transition-transform duration-500 motion-reduce:transition-none group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[var(--au-sky-subtle,#f0f9ff)] via-[var(--au-bg)] to-[var(--au-sky-tint,#e0f2fe)] text-[var(--au-text-primary)] select-none relative overflow-hidden p-6">
            <div className="size-20 rounded-3xl bg-[var(--au-bg)] border border-[var(--au-sky-border,#bae6fd)] flex flex-col items-center justify-center shadow-sm mb-3">
              <Stethoscope className="size-5 text-[var(--au-icon-rx,#0ea5e9)] mb-1" aria-hidden="true" />
              <span className="text-lg font-black tracking-tight text-[var(--au-text-primary)]">
                {getInitials(doctor.name)}
              </span>
            </div>
            <span className="text-xs font-semibold tracking-wider text-[var(--au-text-secondary)] uppercase text-center">
              {specialty || (locale === 'pt' ? 'Profissional da Saúde' : 'Profesional Médico')}
            </span>
            <span className="text-[11px] font-medium text-[var(--au-text-muted)] mt-1">AutaMédica</span>
          </div>
        )}
        
        {/* Top Badges */}
        <div className="absolute top-4 left-4 flex gap-2">
          {doctor.verified && (
            <BadgeAM variant="primary" size="md" className="bg-white/95 backdrop-blur-sm shadow-sm">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--au-icon-success,#00a846)]" aria-hidden="true" />
              <span>{locale === 'pt' ? 'Verificado' : 'Verificado'}</span>
            </BadgeAM>
          )}
        </div>
        {typeof doctor.rating === 'number' && !isNaN(doctor.rating) && (
          <div className="absolute top-4 right-4">
            <BadgeAM variant="primary" size="md" className="bg-white/95 backdrop-blur-sm shadow-sm font-bold">
              <Star className="w-3.5 h-3.5 fill-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-primary,#0ea5e9)]" aria-hidden="true" />
              <span>{doctor.rating.toFixed(1)}</span>
            </BadgeAM>
          </div>
        )}
      </div>

      {/* Content Section */}
      <div className="p-5 flex flex-col flex-grow">
        <div className="mb-3">
          <h3 className="text-xl font-bold text-[var(--au-text-primary)] tracking-tight leading-tight mb-1">
            {doctor.name}
          </h3>
          <p className="text-[var(--au-text-secondary)] font-semibold text-sm">
            {specialty}
          </p>
        </div>

        {(doctor.matricula || doctor.city) && (
          <div className="flex items-start gap-1.5 text-[var(--au-text-muted)] text-xs mb-4">
            <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
            <p className="leading-relaxed">
              {[doctor.matricula, doctor.city].filter(Boolean).join(' • ')}
            </p>
          </div>
        )}

        {/* Pricing */}
        <div className="mb-4">
          {hasValidPrice ? (
            <p className="text-sm text-[var(--au-text-muted)]">
              {locale === 'pt' ? 'A partir de' : 'Desde'}{' '}
              <span className="text-lg font-bold tabular-nums text-[var(--au-text-primary)]">{priceFormatted}</span>
            </p>
          ) : (
            <p className="text-sm font-medium text-[var(--au-text-muted)]">
              {locale === 'pt' ? 'Valor a confirmar' : 'Valor a confirmar'}
            </p>
          )}
        </div>

        {/* Availability */}
        <div className="mb-4">
          <BadgeAM
            variant={isAvailable || isAvailableToday ? 'success' : isAvailableTomorrow ? 'primary' : 'danger'}
            size="md"
            dot
          >
            {isAvailable ? (locale === 'pt' ? 'Disponível' : 'Disponible') : isAvailableToday ? (locale === 'pt' ? 'Disponível hoje' : 'Disponible hoy') : 
             isAvailableTomorrow ? (locale === 'pt' ? 'Amanhã' : 'Mañana') : 
             (locale === 'pt' ? 'Completo' : 'Completo')}
          </BadgeAM>
        </div>

        {/* Languages */}
        {(doctor.languages?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-4">
            {doctor.languages.slice(0, 3).map((lang) => (
              <BadgeAM key={lang} variant="default" size="sm">
                {lang}
              </BadgeAM>
            ))}
          </div>
        )}

        {/* Experience */}
        {(doctor.experienceYears || doctor.hospital || doctor.university) && (
          <div className="mt-auto pt-4 border-t border-[var(--au-border)]">
            <p className="text-[13px] text-[var(--au-text-muted)] leading-tight">
              {doctor.experienceYears ? (
                <>
                  <span className="font-semibold text-[var(--au-text-secondary)]">
                    {doctor.experienceYears} {locale === 'pt' ? 'anos' : 'años'}
                  </span>{' '}
                  {locale === 'pt' ? 'de experiência' : 'de experiencia'}<br/>
                </>
              ) : null}
              {[doctor.hospital, doctor.university].filter(Boolean).join(' • ')}
            </p>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-5 space-y-2 lg:opacity-0 lg:h-0 lg:overflow-hidden group-hover:opacity-100 group-hover:h-[96px] transition-all duration-300 motion-reduce:transition-none">
          <a
            href={patientCareHref({ doctor: doctor.id })}
            className="au-press flex min-h-[44px] w-full items-center justify-center bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)] font-semibold py-2.5 rounded-xl transition-colors motion-reduce:transition-none text-sm shadow-sm text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-1"
          >
            {locale === 'pt' ? 'Agendar consulta' : 'Agendar consulta'}
          </a>
          <a
            href={PATIENT_CANONICAL_ROUTES.requestCare}
            className="flex min-h-[44px] w-full items-center justify-center border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-text-primary)] font-semibold py-2.5 rounded-xl transition-colors motion-reduce:transition-none text-sm text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
          >
            {locale === 'pt' ? 'Ver perfil' : 'Ver perfil'}
          </a>
        </div>
      </div>
    </motion.div>
  );
}
