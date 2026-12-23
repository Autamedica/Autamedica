import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../auth-flow', () => ({
  buildRoleAuthPath: (page: string, role: string, returnTo?: string | null) =>
    `/auth/${page}?role=${role}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`,
}));

import { resolveLandingCopy } from '../landing-copy';
import landingCopyEs from '@/config/landing-copy.json';
import landingCopyPtFile from '@/config/landing-copy.pt.json';

const WEB_SRC = path.resolve(__dirname, '../..');

function readWebFile(relativePath: string): string {
  return fs.readFileSync(path.join(WEB_SRC, relativePath), 'utf8');
}

describe('Issue #1058: Home CTA routing, i18n, WCAG AA contrast, carousels, and claims', () => {
  describe('resolveLandingCopy PT and ES contracts', () => {
    it.each(['a', 'b'] as const)('routes PT variant %s primary CTA to /consulta-medica-online and secondary CTA to /farmacia/solicitar', (variant) => {
      const resolved = resolveLandingCopy(new URL('http://localhost:3000/'), variant, 'pt');

      expect(resolved.hero.primaryCtaLabel).toBe('Buscar atendimento');
      expect(resolved.hero.primaryCtaHref).toBe('/consulta-medica-online');
      expect(resolved.hero.secondaryCtaHref).toBe('/farmacia/solicitar');
      expect(resolved.hero.secondaryCtaLabel).toMatch(/farmácia/i);
    });

    it.each(['a', 'b'] as const)('routes ES variant %s primary CTA to /consulta-medica-online and secondary CTA to /farmacia/solicitar', (variant) => {
      const resolved = resolveLandingCopy(new URL('http://localhost:3000/'), variant, 'es');

      expect(resolved.hero.primaryCtaLabel).toBe('Consultar médico ahora');
      expect(resolved.hero.primaryCtaHref).toBe('/consulta-medica-online');
      expect(resolved.hero.secondaryCtaHref).toBe('/farmacia/solicitar');
      expect(resolved.hero.secondaryCtaLabel).toMatch(/farmacia/i);
    });

    it('removes unsourced numeric marketing claims (150, 100%, 94%) from PT and ES landing copy', () => {
      for (const locale of ['pt', 'es'] as const) {
        for (const variant of ['a', 'b'] as const) {
          const resolved = resolveLandingCopy(new URL('http://localhost:3000/'), variant, locale);
          const serialized = JSON.stringify({
            hero: resolved.hero,
            cta: resolved.cta,
            seo: resolved.seo,
          });

          expect(serialized).not.toMatch(/\b150\b/);
          expect(serialized).not.toContain('100%');
          expect(serialized).not.toContain('94%');
        }
      }

      const ptJsonSerialized = JSON.stringify(landingCopyPtFile);
      const esJsonSerialized = JSON.stringify(landingCopyEs);
      for (const payload of [ptJsonSerialized, esJsonSerialized]) {
        expect(payload).not.toMatch(/\b150\b/);
        expect(payload).not.toContain('100%');
        expect(payload).not.toContain('94%');
      }
    });
  });

  describe('Hero, Header, and WCAG AA accessibility', () => {
    it('keeps Hero H1 visible from first paint without opacity:0 or word-clipping translateY(100%)', () => {
      const hero = readWebFile('components/Hero.astro');

      expect(hero).toContain('<h1 id="hero-title" class="hero-title">');
      expect(hero).not.toContain('hero-word-reveal');
      expect(hero).not.toContain('translateY(100%)');
      // Primary button uses WCAG AA #0369a1 (5.93:1 on white text) instead of low-contrast #0EA5E9 (2.77:1)
      expect(hero).toContain('background: #0369a1;');
      expect(hero).not.toContain('background: #0EA5E9;');
    });

    it('renders TextReveal as h2 so the home page has a single semantic H1 and respects reduced motion', () => {
      const textReveal = readWebFile('components/ui/TextReveal.tsx');

      expect(textReveal).toContain('<h2 ref={containerRef}');
      expect(textReveal).not.toContain('<h1 ref={containerRef}');
      expect(textReveal).toContain("prefers-reduced-motion: reduce");
    });

    it('uses an opaque white Navbar header and AA-contrast LanguageSwitcher', () => {
      const navbar = readWebFile('components/Navbar.astro');
      const switcher = readWebFile('components/LanguageSwitcher.tsx');

      expect(navbar).toContain('background: #ffffff;');
      expect(navbar).not.toContain('background: rgba(255, 255, 255, 0.85);');
      expect(navbar).toContain('isPt ? "Navegação principal" : "Navegación principal"');
      expect(switcher).toContain('border-[#0ea5e9] bg-[#0ea5e9] text-[#050505]');
    });
  });

  describe('Carousels and PT/ES destination parity', () => {
    it('replaces the clipped 100vw DoctorDirectory marquee with a localized responsive grid', () => {
      const directory = readWebFile('components/DoctorDirectory.astro');

      expect(directory).toContain("{t('landing.doctorDirectory.title')}");
      expect(directory).not.toContain('directory-marquee-wrapper');
      expect(directory).not.toContain('100vw');
      expect(directory).toContain('href="/consulta-medica-online"');
      expect(directory).not.toContain('href="/farmacia/solicitar"');
    });

    it('prevents 100vw horizontal clipping and supports keyboard and reduced-motion navigation in HorizontalScroll', () => {
      const horizontal = readWebFile('components/HorizontalScroll.tsx');

      expect(horizontal).not.toContain('100vw');
      expect(horizontal).toContain("e.key === 'ArrowRight'");
      expect(horizontal).toContain("e.key === 'ArrowLeft'");
      expect(horizontal).toContain('aria-current');
      expect(horizontal).toContain('bg-[#0369a1]');
    });

    it('localizes consulta-medica-online, SymptomChecker, CookieBanner, NewsletterCapture, and unselected pharmacy intake for PT', () => {
      const consultaOnline = readWebFile('pages/consulta-medica-online.astro');
      const symptomChecker = readWebFile('components/SymptomChecker.tsx');
      const cookieBanner = readWebFile('components/CookieBanner.astro');
      const newsletter = readWebFile('components/NewsletterCapture.astro');
      const pharmacy = readWebFile('components/pharmacy/PharmacyExpressConsultation.tsx');
      const pharmacyExpressPage = readWebFile('pages/farmacia/[pharmacyId]/express.astro');
      const canonicalIntake = readWebFile('pages/farmacia/solicitar.astro');

      expect(consultaOnline).toContain("const isPt = locale === 'pt';");
      expect(consultaOnline).toContain('Atendimento médico profissional,');
      expect(consultaOnline).not.toContain('94%');

      expect(symptomChecker).toContain('href="/consulta-medica-online"');
      expect(symptomChecker).toContain("background: '#0369a1'");

      expect(cookieBanner).toContain("const isPt = locale === 'pt';");
      expect(cookieBanner).toContain('Política de Privacidade');

      expect(newsletter).toContain('data-success-msg');
      expect(newsletter).toContain('Pronto. Registramos seu interesse.');

      expect(pharmacy).toContain("uiLocale === 'pt'");
      expect(pharmacyExpressPage).toContain('Astro.redirect(legacyPharmacyHref(');
      expect(pharmacyExpressPage).not.toContain('<PharmacyExpressConsultation');
      expect(canonicalIntake).toContain('uiLocale={Astro.locals.locale}');
      expect(canonicalIntake).toContain("Astro.locals.locale === 'pt'");
    });
  });
});
