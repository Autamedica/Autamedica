import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { canonicalPublicKey, verifyRuntime, withBricksBinding } from './bricks-public-key.mjs';

const name = 'PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY';
const binding = { type: 'plain_text', value: '  fixture-ar  ' };
function pagesSettings(canonical) {
  return {
    success: true,
    result: {
      name: 'autamedica-web',
      deployment_configs: {
        preview: { env_vars: { [name]: binding } },
        production: {
          env_vars: {
            [name]: canonical,
            PUBLIC_MERCADOPAGO_PUBLIC_KEY: { type: 'secret_text' },
            MERCADOPAGO_PUBLIC_KEY: { type: 'plain_text', value: 'legacy' },
          },
        },
      },
    },
  };
}

test('only the readable www production binding satisfies preflight', () => {
  assert.equal(canonicalPublicKey(pagesSettings(binding)), 'fixture-ar');
  for (const invalid of [
    undefined, { type: 'secret_text' }, { ...binding, type: 'secret_text' },
    { ...binding, value: '' }, { ...binding, value: ' \n ' }, { ...binding, value: 42 },
  ]) {
    assert.throws(() => canonicalPublicKey(pagesSettings(invalid)), /PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY/);
  }
  const other = pagesSettings(binding);
  other.result.name = 'other-project';
  assert.throws(() => canonicalPublicKey(other));
  assert.throws(() => canonicalPublicKey({ ...pagesSettings(binding), success: false }));
});

test('preflight exits nonzero without logging Cloudflare response contents', () => {
  for (const input of ['invalid-response-marker', JSON.stringify(pagesSettings(undefined))]) {
    const result = spawnSync(process.execPath, ['scripts/ci/bricks-public-key.mjs', 'check'], {
      input, encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /::error::/);
    assert.doesNotMatch(result.stderr + result.stdout, /invalid-response-marker|legacy|fixture-ar/);
  }
});

test('the www deployment adds only the canonical key to the Wrangler production section', () => {
  const original = readFileSync('apps/web/wrangler.toml', 'utf8');
  const config = withBricksBinding(original, canonicalPublicKey(pagesSettings(binding)));
  assert.equal(config, original.replace('[env.production.vars]', `[env.production.vars]\n${name} = "fixture-ar"`));
  assert.throws(() => withBricksBinding(config, 'duplicate'));
  assert.throws(() => withBricksBinding('[vars]', 'missing-section'));
});

const noDelay = async () => {};
const headers = { 'X-Autamedica-Bricks-AR-Key': 'canonical' };

test('runtime requires the canonical signal on the actual SSR page, not just HTTP 200', async () => {
  for (const response of [
    new Response(null, { status: 200 }),
    new Response(null, { headers: { 'X-Autamedica-Bricks-AR-Key': 'alias' } }),
    new Response(null, { status: 302, headers }),
    new Response(null, { status: 500, headers }),
  ]) {
    await assert.rejects(verifyRuntime(async () => response, noDelay), /mobile-bricks/);
  }
});

test('runtime retries propagation without executing checkout or following redirects', async () => {
  let attempts = 0;
  await verifyRuntime(async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://www.autamedica.com/payments/mobile-bricks');
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.cache, 'no-store');
    if (++attempts === 1) throw new Error('transient failure');
    return new Response(null, { headers });
  }, noDelay);
  assert.equal(attempts, 2);
});
