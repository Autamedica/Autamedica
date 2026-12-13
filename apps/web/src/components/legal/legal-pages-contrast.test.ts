import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const privacyContent = readFileSync(resolve(here, './PrivacyPolicyContent.astro'), 'utf8');
const privacidadPage = readFileSync(resolve(here, '../../pages/privacidad.astro'), 'utf8');
const privacyPage = readFileSync(resolve(here, '../../pages/privacy.astro'), 'utf8');
const deletionPage = readFileSync(resolve(here, '../../pages/eliminacion-de-datos.astro'), 'utf8');

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

describe('legal privacy and data deletion pages WCAG AA contrast (#1057)', () => {
  it('renders both /privacidad and /privacy with the shared white-background PrivacyPolicyContent', () => {
    expect(privacidadPage).toContain('PrivacyPolicyContent');
    expect(privacyPage).toContain('PrivacyPolicyContent');
    expect(privacyContent).toContain('bg-white text-neutral-900');
    expect(deletionPage).toContain('bg-white text-neutral-900');
  });

  it('removes washed-out white/light-gray text, navy/amber overrides, cyan tokens, and low-contrast sky-600 links', () => {
    for (const source of [privacyContent, deletionPage]) {
      expect(source).not.toMatch(/\btext-white\b/);
      expect(source).not.toMatch(/\btext-gray-[1-4]00\b/);
      expect(source).not.toMatch(/\btext-neutral-[1-5]00\b/);
      expect(source).not.toMatch(/\b(?:text|decoration|ring)-cyan-\d+\b/);
      expect(source).not.toMatch(/\btext-sky-[1-6]00\b/);
      expect(source).not.toMatch(/\b(?:navy|amber|indigo|slate-9)\b/);
    }
  });

  it('gives every inline anchor a non-color underline and visible focus ring', () => {
    for (const source of [privacyContent, deletionPage]) {
      const anchors = source.match(/<a\b[^>]*>/g) ?? [];
      expect(anchors.length).toBeGreaterThanOrEqual(3);
      for (const anchorTag of anchors) {
        expect(anchorTag).toContain('underline');
        expect(anchorTag).toContain('focus-visible:ring-2');
      }
    }
  });

  it('meets WCAG 2.x AA >= 4.5:1 contrast for every foreground palette token on #ffffff', () => {
    const bg = '#ffffff';
    expect(contrastRatio('#171717', bg)).toBeGreaterThanOrEqual(4.5); // neutral-900 headings
    expect(contrastRatio('#262626', bg)).toBeGreaterThanOrEqual(4.5); // neutral-800 body
    expect(contrastRatio('#525252', bg)).toBeGreaterThanOrEqual(4.5); // neutral-600 metadata/back-link
    expect(contrastRatio('#0369a1', bg)).toBeGreaterThanOrEqual(4.5); // sky-700 links (>= 5.8:1)
    expect(contrastRatio('#075985', bg)).toBeGreaterThanOrEqual(4.5); // sky-800 link hover (>= 7.4:1)
  });
});
