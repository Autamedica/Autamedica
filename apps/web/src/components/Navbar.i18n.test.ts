import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const navbarSource = readFileSync(resolve(here, './Navbar.astro'), 'utf8');

function reservaSaudeLinkLabels(source: string): { pt: string; es: string } {
  const match = source.match(
    /href:\s*"\/reserva-saude",\s*label:\s*isPt\s*\?\s*"([^"]+)"\s*:\s*"([^"]+)"/,
  );
  expect(match, 'Navbar must keep the /reserva-saude link with isPt ? pt : es labels').not.toBeNull();
  const [, pt, es] = match as unknown as RegExpMatchArray;
  return { pt, es };
}

describe('Navbar reserva-saude link i18n (#1564)', () => {
  it('shows the Portuguese label in pt and the Spanish label in es', () => {
    const { pt, es } = reservaSaudeLinkLabels(navbarSource);

    expect(pt).toBe('Reserva de Saúde & Planos');
    expect(es).toBe('Reserva de Salud & Planes');
  });

  it('keeps pt-specific "Saúde" out of the es label and es "Salud" out of the pt label', () => {
    const { pt, es } = reservaSaudeLinkLabels(navbarSource);

    expect(es).not.toContain('Saúde');
    expect(pt).not.toContain('Salud');
    expect(es).not.toBe(pt);
  });
});
