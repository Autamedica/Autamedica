'use client';

import { gsap } from 'gsap';
import { ScrollToPlugin } from 'gsap/dist/ScrollToPlugin';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getClientI18n } from '../i18n';
import type { Locale } from '../i18n';
import { MagneticButton } from './ui/MagneticButton';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

  // ── GSAP Mobile Best Practices (from GSAP forums) ──
  // Prevents ScrollTrigger from recalculating on iOS address bar show/hide
  ScrollTrigger.config({ ignoreMobileResize: true });

  // Normalizes scroll behavior on touch devices (fixes iOS Safari jittering)
  if ('ontouchstart' in window) {
    ScrollTrigger.normalizeScroll({ allowNestedScroll: true });
  }
}

interface Portal {
  name: string;
  color: string;
  description: string;
  features: readonly string[];
  cta: string;
  href: string;
  video: string;
}

const PORTAL_META = [
  { color: 'var(--portal-patients)', href: '/auth/login?role=patient', video: '/videos/video1.mp4' },
  { color: 'var(--portal-doctors)', href: '/auth/login?role=doctor', video: '/videos/video2.mp4' },
  { color: 'var(--portal-companies)', href: '/auth/login?role=company_admin', video: '/videos/video3.mp4' },
  { color: '#0EA5E9', href: '/farmacia/solicitar', video: '/videos/video3.mp4' },
];

const PORTAL_HEX = ['#38bdf8', '#7dd3fc', '#38bdf8', '#7dd3fc'];

function CheckIcon({ hex }: { hex: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={hex} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-90">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  );
}

export default function HorizontalScroll({ locale = 'es' }: { locale?: Locale }) {
  const { dict } = getClientI18n(locale);
  const isPt = locale === 'pt';
  const portals: Portal[] = useMemo(() => {
    const localized: Portal[] = dict.landing.horizontalScroll.portals.map((p, i) => ({ ...p, ...PORTAL_META[i] }));
    if (localized.length < 4) localized.push({ name: isPt ? 'Farmácias' : 'Farmacias', color: '#0EA5E9', description: isPt ? 'Atendimento por vídeo direto do balcão, com receita digital para seus clientes.' : 'Atención por video directo desde el mostrador, con receta digital para tus clientes.', features: isPt ? ['Plantão Express', 'Atendimento por QR Code'] : ['Plantão Express', 'Atención por QR Code'], cta: isPt ? 'Acessar atendimento' : 'Acceder a consultas', href: '/farmacia/solicitar', video: '/videos/video3.mp4' });
    return localized;
  }, [dict, isPt]);

  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [useSnapTrack, setUseSnapTrack] = useState(false);
  const activeRef = useRef(0);
  const stRef = useRef<ScrollTrigger | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const track = trackRef.current;
    if (!container || !track) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isDesktop = window.innerWidth >= 1025 && !reduced;

    setUseSnapTrack(!isDesktop);

    // ── Mobile / Tablet / Reduced-motion: CSS scroll-snap + IntersectionObserver ──
    if (!isDesktop) {
      const slides = track.querySelectorAll<HTMLDivElement>('[data-slide]');
      if (!slides.length) return;

      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const idx = Number(entry.target.getAttribute('data-slide-index'));
              if (!isNaN(idx)) {
                activeRef.current = idx;
                setActiveIndex(idx);
              }
            }
          });
        },
        { root: track, threshold: 0.6 }
      );

      slides.forEach((slide) => observer.observe(slide));
      return () => observer.disconnect();
    }

    // ── Desktop with motion enabled: GSAP ScrollTrigger ──
    const raf = requestAnimationFrame(() => {
      const total = portals.length;
      const scrollDistance = total * window.innerHeight * 1.5;

      const anim = gsap.to(track, {
        x: () => -(total - 1) * container.clientWidth,
        ease: 'none',
      });

      stRef.current = ScrollTrigger.create({
        trigger: container,
        start: 'top top',
        end: `+=${scrollDistance}`,
        pin: true,
        scrub: 0.8,
        animation: anim,
        onUpdate: (self) => {
          const i = Math.round(self.progress * (total - 1));
          if (i !== activeRef.current) {
            activeRef.current = i;
            setActiveIndex(i);
          }
        },
      });

      ScrollTrigger.refresh();
    });

    return () => {
      cancelAnimationFrame(raf);
      stRef.current?.kill();
      stRef.current = null;
    };
  }, [portals.length]);

  useEffect(() => {
    videoRefs.current.forEach((video, i) => {
      if (!video) return;
      if (i === activeIndex) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    });
  }, [activeIndex]);

  const goToSlide = (target: number) => {
    const track = trackRef.current;
    if (!track) return;

    const total = portals.length;
    const clamped = Math.max(0, Math.min(target, total - 1));

    // Snap track (mobile, tablet, or reduced-motion desktop)
    if (useSnapTrack) {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const slideWidth = track.clientWidth;
      track.scrollTo({
        left: clamped * slideWidth,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
      activeRef.current = clamped;
      setActiveIndex(clamped);
      return;
    }

    // Desktop GSAP scroll navigation
    const st = stRef.current;
    if (!st) return;
    const totalSlides = portals.length;
    const scrollDistance = totalSlides * window.innerHeight * 1.5;
    const targetY = st.start + (clamped / (totalSlides - 1)) * scrollDistance;
    gsap.to(window, {
      duration: 0.8,
      scrollTo: { y: targetY, autoKill: false },
      ease: 'power3.inOut',
      onUpdate: () => ScrollTrigger.update(),
    });
  };

  // ── Styles: use 100% width instead of viewport units to prevent scrollbar-gutter edge clipping ──
  const containerStyle: React.CSSProperties = useSnapTrack
    ? { position: 'relative', width: '100%', minHeight: '100svh', overflow: 'hidden', background: 'rgb(10, 10, 10)' }
    : { position: 'relative', width: '100%', height: '100vh', overflow: 'hidden', background: 'rgb(10, 10, 10)' };

  const trackStyle: React.CSSProperties = useSnapTrack
    ? {
        display: 'flex',
        overflowX: 'auto',
        scrollSnapType: 'x mandatory',
        WebkitOverflowScrolling: 'touch',
        scrollbarWidth: 'none',
        width: '100%',
        height: '100svh',
      }
    : {
        display: 'flex',
        height: '100vh',
        width: `${portals.length * 100}%`,
        willChange: 'transform',
      };

  return (
    <section
      ref={containerRef}
      id="portales"
      aria-label={isPt ? 'Portais de acesso' : 'Portales de acceso'}
      style={containerStyle}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          goToSlide(activeIndex + 1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goToSlide(activeIndex - 1);
        }
      }}
    >
      <h2 className="sr-only">{isPt ? 'Nossos Portais' : 'Nuestros Portales'}</h2>

      {/* Track */}
      <div
        ref={trackRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={isPt ? 'Nossos Portais' : 'Nuestros Portales'}
        tabIndex={0}
        style={trackStyle}
        className={useSnapTrack ? 'hide-scrollbar' : ''}
      >
        {portals.map((portal, index) => {
          const hex = PORTAL_HEX[index] ?? '#38bdf8';
          const isFocused = useSnapTrack ? true : activeIndex === index;

          return (
            <div
              key={portal.name}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} / ${portals.length}: ${portal.name}`}
              data-slide
              data-slide-index={index}
              style={{
                flex: useSnapTrack ? '0 0 100%' : `0 0 ${100 / portals.length}%`,
                width: useSnapTrack ? '100%' : `${100 / portals.length}%`,
                height: '100svh',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: useSnapTrack ? 'clamp(1.25rem, 3.5vw, 3rem) clamp(1.25rem, 3.5vw, 3rem) 4.5rem' : 'clamp(2rem, 4vw, 4.5rem) clamp(2rem, 4vw, 4.5rem) 5rem',
                scrollSnapAlign: useSnapTrack ? 'start' : undefined,
              }}
            >
              {/* Cinematic Card */}
              <div
                className="relative w-full h-full rounded-[2rem] md:rounded-[2.5rem] overflow-hidden flex items-end p-6 md:p-14 transition-all duration-1000 ease-out"
                style={{
                  border: '1px solid rgba(255,255,255,0.1)',
                  boxShadow: '0 30px 60px -15px rgba(0,0,0,0.8), inset 0 1px 0 0 rgba(255, 255, 255, 0.1)',
                  transform: isFocused ? 'scale(1)' : 'scale(0.95)',
                  opacity: isFocused ? 1 : 0.5,
                }}
              >
                {/* Background Video */}
                <div className="absolute inset-0 z-0">
                  <video
                    ref={(el) => { videoRefs.current[index] = el; }}
                    src={portal.video}
                    muted
                    loop
                    playsInline
                    preload="none"
                    className="w-full h-full object-cover"
                    style={{ opacity: 0.35 }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/75 to-transparent" />
                  <div className="absolute inset-0 bg-gradient-to-r from-neutral-950/85 via-transparent to-transparent" />
                </div>

                {/* Watermark Number */}
                <div
                  aria-hidden="true"
                  className="absolute top-4 right-6 md:top-8 md:right-12 z-0 tracking-tighter mix-blend-overlay font-bold select-none"
                  style={{ fontSize: useSnapTrack ? '22vw' : '14vw', lineHeight: 0.8, color: 'rgba(255,255,255,0.06)' }}
                >
                  0{index + 1}
                </div>

                {/* Content */}
                <div className="relative z-10 max-w-2xl w-full">
                  <h3
                    className="text-3xl md:text-6xl font-bold tracking-tight text-white mb-4 md:mb-6 transition-all duration-700 delay-100"
                    style={{
                      transform: isFocused ? 'translateY(0)' : 'translateY(30px)',
                      opacity: isFocused ? 1 : 0,
                    }}
                  >
                    {portal.name}
                  </h3>

                  <p
                    className="text-base md:text-xl text-neutral-200 mb-6 md:mb-8 transition-all duration-700 delay-200"
                    style={{
                      transform: isFocused ? 'translateY(0)' : 'translateY(20px)',
                      opacity: isFocused ? 1 : 0,
                    }}
                  >
                    {portal.description}
                  </p>

                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 md:gap-3 mb-6 md:mb-10 transition-all duration-700 delay-300"
                    style={{
                      transform: isFocused ? 'translateY(0)' : 'translateY(20px)',
                      opacity: isFocused ? 1 : 0,
                    }}
                  >
                    {portal.features.map((f) => (
                      <div key={f} className="flex items-center gap-2 md:gap-3 bg-white/5 backdrop-blur-md border border-white/10 py-2 px-3 md:py-2.5 md:px-4 rounded-xl">
                        <CheckIcon hex={hex} />
                        <span className="text-xs md:text-sm font-medium text-white/95">{f}</span>
                      </div>
                    ))}
                  </div>

                  <div
                    className="transition-all duration-700"
                    style={{
                      transform: isFocused ? 'translateY(0)' : 'translateY(20px)',
                      opacity: isFocused ? 1 : 0,
                    }}
                  >
                    <MagneticButton>
                      <a
                        href={portal.href}
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 md:px-8 md:py-3.5 text-sm font-semibold text-white rounded-full bg-[#0369a1] border border-white/20 hover:bg-[#075985] transition-all duration-300"
                      >
                        <span>{portal.cta}</span>
                        <ArrowIcon />
                      </a>
                    </MagneticButton>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Controls & Tracker Dots */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 flex items-center gap-3 z-50 px-4 py-2 rounded-full bg-black/70 backdrop-blur-xl border border-white/15 ${useSnapTrack ? 'bottom-3' : 'bottom-6'}`}
      >
        <button
          type="button"
          onClick={() => goToSlide(activeIndex - 1)}
          disabled={activeIndex === 0}
          aria-label={isPt ? 'Portal anterior' : 'Portal anterior'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white hover:bg-white/15 disabled:opacity-35"
        >
          ‹
        </button>
        {portals.map((p, i) => (
          <button
            key={p.name}
            type="button"
            onClick={() => goToSlide(i)}
            aria-label={isPt ? `Ir para ${p.name}` : `Ir a ${p.name}`}
            aria-current={i === activeIndex ? 'true' : undefined}
            style={{
              width: i === activeIndex ? '2.25rem' : '0.55rem',
              height: '0.4rem',
              borderRadius: '999px',
              border: 'none',
              background: i === activeIndex ? '#ffffff' : 'rgba(255,255,255,0.35)',
              cursor: 'pointer',
              transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
              padding: 0,
            }}
          />
        ))}
        <button
          type="button"
          onClick={() => goToSlide(activeIndex + 1)}
          disabled={activeIndex === portals.length - 1}
          aria-label={isPt ? 'Próximo portal' : 'Siguiente portal'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white hover:bg-white/15 disabled:opacity-35"
        >
          ›
        </button>
      </div>

      {/* Hide scrollbar */}
      <style>{`
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </section>
  );
}
