import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, ShieldCheck, Lock, Activity, HeartPulse } from 'lucide-react';
import { DoctorCard } from './DoctorCard';
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation';
import type { Doctor } from './types';

interface CarouselProps {
  doctors?: Doctor[];
  isLoading?: boolean;
  compact?: boolean;
  locale?: 'es' | 'pt';
}

export function AvailableDoctorsCarousel({
  doctors = [],
  isLoading = false,
  compact = false,
  locale = 'es',
}: CarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dotsCount, setDotsCount] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const touchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ensure enough items to create a continuous seamless scroll on any screen size
  const displayDoctors = doctors;

  // Smooth continuous horizontal displacement (pauses on hover/touch)
  useEffect(() => {
    const container = scrollRef.current;
    if (!container || isPaused || isLoading || displayDoctors.length === 0) return;

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let animationFrameId: number;
    let lastTime: number | null = null;
    let currentScroll = container.scrollLeft;
    const speedPxPerSec = 30; // Smooth, readable glide

    const step = (time: number) => {
      if (lastTime === null) {
        lastTime = time;
      }
      const elapsed = Math.min((time - lastTime) / 1000, 0.1);
      lastTime = time;

      if (container) {
        const halfWidth = container.scrollWidth;
        if (halfWidth > 0) {
          currentScroll += speedPxPerSec * elapsed;
          if (currentScroll >= halfWidth) {
            currentScroll -= halfWidth;
          }
          container.scrollLeft = currentScroll;
        }
      }

      animationFrameId = requestAnimationFrame(step);
    };

    animationFrameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animationFrameId);
  }, [isPaused, isLoading, displayDoctors.length]);

  // Update dots count on resize
  useEffect(() => {
    const updateDots = () => {
      const cardsPerView = window.innerWidth >= 1024 ? 4 : window.innerWidth >= 768 ? 2 : 1;
      setDotsCount(Math.max(1, Math.ceil(doctors.length / cardsPerView)));
    };
    
    updateDots();
    window.addEventListener('resize', updateDots);
    return () => window.removeEventListener('resize', updateDots);
  }, [doctors.length]);

  const pauseTemporarily = (durationMs = 2200) => {
    setIsPaused(true);
    if (touchTimeoutRef.current) clearTimeout(touchTimeoutRef.current);
    touchTimeoutRef.current = setTimeout(() => {
      setIsPaused(false);
    }, durationMs);
  };

  const handleNext = () => {
    pauseTemporarily(2200);
    if (!scrollRef.current) return;
    const container = scrollRef.current;
    const scrollAmount = compact ? 335 : 324;
    const halfWidth = container.scrollWidth / 2;
    container.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    if (halfWidth > 0 && container.scrollLeft >= halfWidth) {
      container.scrollLeft -= halfWidth;
    }
    setActiveIndex((prev) => (prev + 1) % dotsCount);
  };

  const handlePrev = () => {
    pauseTemporarily(2200);
    if (!scrollRef.current) return;
    const container = scrollRef.current;
    const scrollAmount = compact ? 335 : 324;
    const halfWidth = container.scrollWidth / 2;
    if (halfWidth > 0 && container.scrollLeft <= 0) {
      container.scrollLeft += halfWidth;
    }
    container.scrollBy({ left: -scrollAmount, behavior: 'smooth' });
    setActiveIndex((prev) => (prev - 1 + dotsCount) % dotsCount);
  };

  const onMouseEnter = () => setIsPaused(true);
  const onMouseLeave = () => setIsPaused(false);
  const onTouchStart = () => {
    pauseTemporarily(1800);
  };
  const onTouchEnd = () => {
    pauseTemporarily(1800);
  };

  const handleScroll = () => {
    if (!scrollRef.current) return;
    const container = scrollRef.current;
    const scrollPercentage = container.scrollLeft / (container.scrollWidth - container.clientWidth);
    const newIndex = Math.round(scrollPercentage * (dotsCount - 1));
    if (!isNaN(newIndex) && newIndex !== activeIndex) {
      setActiveIndex(newIndex);
    }
  };

  const features = [
    {
      icon: <ShieldCheck className="w-5 h-5" />,
      text: locale === 'pt' ? 'Atendimento de qualidade' : 'Atención de calidad',
    },
    {
      icon: <Lock className="w-5 h-5" />,
      text: locale === 'pt' ? 'Segurança e privacidade' : 'Seguridad y privacidad',
    },
    {
      icon: <Activity className="w-5 h-5" />,
      text: locale === 'pt' ? 'Tecnologia médica' : 'Tecnología médica',
    },
    {
      icon: <HeartPulse className="w-5 h-5" />,
      text: locale === 'pt' ? 'Cuidado integral' : 'Cuidado integral',
    },
  ];

  return (
    <section className={`w-full ${compact ? 'bg-transparent py-2 px-0' : 'bg-slate-50/50 py-16 px-4 md:px-8'} font-sans`}>
      <div className={`${compact ? 'w-full' : 'max-w-[1400px]'} mx-auto`}>
        {/* Header */}
        {compact ? (
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 tracking-tight">
                {locale === 'pt' ? 'Médicos disponíveis' : 'Médicos disponibles'}
              </h2>
              <p className="text-slate-500 text-xs md:text-sm mt-0.5">
                {locale === 'pt'
                  ? 'Profissionais verificados prontos para videoconsulta ou agendamento.'
                  : 'Profesionales verificados listos para videoconsulta o turno programado.'}
              </p>
            </div>

            <a
              href={PATIENT_CANONICAL_ROUTES.requestCare}
              className="inline-flex items-center gap-1 text-xs md:text-sm font-bold text-[var(--au-text-primary)] underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-2 underline-offset-2 hover:text-[var(--au-brand-primary-pressed,#0284c7)] transition-colors"
            >
              <span>{locale === 'pt' ? 'Ver todos' : 'Ver todos'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </a>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
            >
              <h2 className="text-3xl md:text-4xl font-bold text-slate-900 mb-2 tracking-tight">
                {locale === 'pt' ? 'Médicos disponíveis' : 'Médicos disponibles'}
              </h2>
              <p className="text-slate-500 text-lg">
                {locale === 'pt'
                  ? 'Profissionais verificados prontos para te atender hoje.'
                  : 'Profesionales verificados listos para ayudarte hoy.'}
              </p>
            </motion.div>
            
            <a 
              href={PATIENT_CANONICAL_ROUTES.requestCare}
              className="text-[var(--au-text-primary)] font-semibold underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-2 underline-offset-2 hover:text-[var(--au-brand-primary-pressed,#0284c7)] transition-colors flex items-center gap-1 group"
            >
              {locale === 'pt' ? 'Ver todos os médicos' : 'Ver todos los médicos'}
              <span className="transform group-hover:translate-x-1 transition-transform">→</span>
            </a>
          </div>
        )}

        {/* Carousel Container */}
        <div
          className="relative group/carousel"
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {/* Navigation Arrows */}
          <button 
            type="button"
            onClick={handlePrev}
            aria-label={locale === 'pt' ? 'Médico anterior' : 'Médico anterior'}
            className="absolute left-[-16px] top-1/2 -translate-y-1/2 z-10 w-9 h-9 bg-[var(--au-bg)] rounded-full shadow-md items-center justify-center text-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] transition-all opacity-0 group-hover/carousel:opacity-100 hidden md:flex border border-[var(--au-sky-border,#bae6fd)] cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          
          <button 
            type="button"
            onClick={handleNext}
            aria-label={locale === 'pt' ? 'Próximo médico' : 'Próximo médico'}
            className="absolute right-[-16px] top-1/2 -translate-y-1/2 z-10 w-9 h-9 bg-[var(--au-bg)] rounded-full shadow-md items-center justify-center text-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] transition-all opacity-0 group-hover/carousel:opacity-100 hidden md:flex border border-[var(--au-sky-border,#bae6fd)] cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {/* Scroll Area */}
          <div 
            ref={scrollRef}
            onScroll={handleScroll}
            className={`flex gap-4 overflow-x-auto hide-scrollbar ${compact ? 'py-2 px-0.5' : 'gap-6 snap-x snap-mandatory pb-10 pt-4 px-2'}`}
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {isLoading ? (
              // Skeleton Loaders
              Array.from({ length: 4 }).map((_, i) => (
                compact ? (
                  <div key={`skel-${i}`} className="w-[310px] md:w-[325px] h-[92px] shrink-0 bg-white rounded-[22px] border border-slate-200/70 animate-pulse flex items-center p-3.5 gap-3.5 shadow-xs">
                    <div className="size-20 shrink-0 rounded-[18px] bg-slate-200" />
                    <div className="flex-grow space-y-2 py-1">
                      <div className="h-4 bg-slate-200 rounded w-3/4" />
                      <div className="h-3 bg-slate-200 rounded w-1/2" />
                      <div className="h-3 bg-slate-200 rounded w-2/3" />
                    </div>
                  </div>
                ) : (
                  <div key={`skel-${i}`} className="w-[300px] h-[540px] shrink-0 bg-white rounded-[28px] border border-slate-100 animate-pulse flex flex-col overflow-hidden shadow-sm">
                    <div className="w-full aspect-[4/5] bg-slate-200" />
                    <div className="p-5 flex-grow space-y-4">
                      <div className="h-6 bg-slate-200 rounded w-3/4" />
                      <div className="h-4 bg-slate-200 rounded w-1/2" />
                      <div className="h-4 bg-slate-200 rounded w-5/6" />
                      <div className="mt-auto pt-4 border-t border-slate-100">
                        <div className="h-8 bg-slate-200 rounded w-full" />
                      </div>
                    </div>
                  </div>
                )
              ))
            ) : (
              displayDoctors.map((doctor, idx) => (
                <DoctorCard
                  key={`${doctor.id}-${idx}`}
                  doctor={doctor}
                  index={idx % (doctors.length || 1)}
                  compact={compact}
                  locale={locale}
                />
              ))
            )}
          </div>
          
          {/* Dots Indicator (non-compact only) */}
          {!compact && !isLoading && doctors.length > 0 && (
            <div className="flex justify-center gap-2 mt-2 mb-8">
              {Array.from({ length: dotsCount }).map((_, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={() => {
                    const cardsPerView = window.innerWidth >= 1024 ? 4 : window.innerWidth >= 768 ? 2 : 1;
                    if (scrollRef.current) {
                      scrollRef.current.scrollTo({ left: idx * cardsPerView * 324, behavior: 'smooth' });
                    }
                  }}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    idx === activeIndex ? 'w-6 bg-[var(--au-brand-primary,#0ea5e9)]' : 'w-2 bg-[var(--au-sky-border,#bae6fd)] hover:bg-[var(--au-brand-primary,#0ea5e9)]'
                  }`}
                  aria-label={locale === 'pt' ? `Ir para o slide ${idx + 1}` : `Ir al slide ${idx + 1}`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Info Blocks Below (non-compact only) */}
        {!compact && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-8 mt-12 pt-12 border-t border-slate-200"
          >
            {features.map((feature, idx) => (
              <div key={idx} className="flex flex-col items-center justify-center text-center p-6 bg-white rounded-3xl shadow-[0_2px_10px_rgb(0,0,0,0.02)] border border-slate-50 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
                <div className="w-14 h-14 bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)] rounded-2xl flex items-center justify-center text-[var(--au-icon-rx,#0ea5e9)] mb-4">
                  {feature.icon}
                </div>
                <p className="text-slate-700 font-semibold text-sm md:text-base">{feature.text}</p>
              </div>
            ))}
          </motion.div>
        )}
      </div>
      
      {/* Hide scrollbar styles injection */}
      <style>{`
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </section>
  );
}
