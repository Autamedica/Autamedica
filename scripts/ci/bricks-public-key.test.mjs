import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { canonicalPublicKeyBinding, verifyRuntime } from './bricks-public-key.mjs';

const name = 'PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY';
function pagesSettings(binding, project = 'autamedica-companies') {
  return {
    success: true,
    result: {
      name: project,
      deployment_configs: {
        preview: { env_vars: { [name]: { type: 'secret_text' } } },
        production: { env_vars: { [name]: binding } },
      },
    },
  };
}

test('only companies production satisfies the Argentina Bricks gate', () => {
  assert.equal(canonicalPublicKeyBinding(pagesSettings({ type: 'secret_text' })), 'secret_text');
  assert.equal(
    canonicalPublicKeyBinding(pagesSettings({ type: 'plain_text', value: ' fixture-ar ' })),
    'plain_text',
  );
  for (const invalid of [
    undefined,
    { type: 'plain_text', value: '' },
    { type: 'plain_text', value: ' \n ' },
    { type: 'plain_text', value: 42 },
    { type: 'other', value: 'fixture-ar' },
  ]) {
    assert.throws(() => canonicalPublicKeyBinding(pagesSettings(invalid)), /autamedica-companies/);
  }
  assert.throws(() => canonicalPublicKeyBinding(pagesSettings({ type: 'secret_text' }, 'autamedica-web')));
  assert.throws(() => canonicalPublicKeyBinding({ ...pagesSettings({ type: 'secret_text' }), success: false }));
});

test('preflight exits nonzero without logging Cloudflare response contents', () => {
  for (const input of ['invalid-response-marker', JSON.stringify(pagesSettings(undefined))]) {
    const result = spawnSync(process.execPath, ['scripts/ci/bricks-public-key.mjs', 'check'], {
      input, encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /::error::/);
    assert.doesNotMatch(result.stderr + result.stdout, /invalid-response-marker|fixture-ar/);
  }
});

const noDelay = async () => {};
test('runtime requires canonical signal on empresa, not www', async () => {
  let attempts = 0;
  assert.equal(await verifyRuntime(async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://empresa.autamedica.com/payments/mobile-bricks');
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.cache, 'no-store');
    if (++attempts === 1) throw new Error('transient failure');
    return new Response(null, { headers: { 'X-Autamedica-Bricks-AR-Key': 'canonical' } });
  }, noDelay), true);
  assert.equal(attempts, 2);
  assert.equal(
    await verifyRuntime(async () => new Response(null, { status: 200 }), noDelay),
    false,
  );
  await assert.rejects(
    verifyRuntime(async () => new Response(null), noDelay, 'https://www.autamedica.com'),
    /never web\/Brazil/,
  );
});
