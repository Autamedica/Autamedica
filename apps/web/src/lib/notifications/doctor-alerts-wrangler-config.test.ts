import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * #1429: doctor external alerts + agenda reconfirm enqueue are authorized
 * ON in production. The flags must be declared in apps/web/wrangler.toml
 * (both [vars] and [env.production.vars]) so they survive redeploys,
 * instead of living only as dashboard values a deploy can overwrite.
 */
const wranglerToml = readFileSync(
  new URL('../../../wrangler.toml', import.meta.url),
  'utf8',
);

function sectionBody(header: string): string {
  const start = wranglerToml.indexOf(header);
  expect(start, `missing ${header} in wrangler.toml`).toBeGreaterThanOrEqual(0);
  const rest = wranglerToml.slice(start + header.length);
  const nextSection = rest.search(/^\[/m);
  return nextSection === -1 ? rest : rest.slice(0, nextSection);
}

describe('doctor alerts wrangler flags (#1429)', () => {
  it.each(['[vars]', '[env.production.vars]'])(
    'declares both activation flags as "true" in %s',
    (header) => {
      const body = sectionBody(header);
      expect(body).toMatch(/^DOCTOR_EXTERNAL_ALERTS_ENABLED\s*=\s*"true"$/m);
      expect(body).toMatch(
        /^DOCTOR_AGENDA_RECONFIRM_ENQUEUE_ENABLED\s*=\s*"true"$/m,
      );
    },
  );
});
