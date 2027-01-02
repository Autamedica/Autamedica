import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  extractCreditLines,
  isForbiddenStagingHost,
  missingSecretBlocker,
  resolveTarget,
  selectCases,
  validateSuite,
} from './run-suite.mjs';

const suite = JSON.parse(readFileSync(new URL('../../../tests/testsprite/suite.json', import.meta.url), 'utf8'));

test('suite definition is valid and covers the acceptance cases', () => {
  assert.deepEqual(validateSuite(suite), []);
  const ids = selectCases(suite, 'staging').map((c) => c.id);
  assert.ok(ids.includes('QA-001'));
  assert.ok(ids.includes('QA-002'));
  assert.ok(ids.includes('QA-003'));
  assert.ok(ids.includes('QA-004'));
  assert.ok(selectCases(suite, 'public-smoke').some((c) => c.id === 'SMOKE-001'));
});

test('public smoke stays read-only and credential-free; staging cases stay off production', () => {
  for (const c of selectCases(suite, 'public-smoke')) {
    assert.equal(c.readOnly, true, c.id);
    assert.notEqual(c.auth.required, true, c.id);
  }
  assert.equal(isForbiddenStagingHost('www.autamedica.com', suite), true);
  assert.equal(isForbiddenStagingHost('paciente.autamedica.com', suite), true);
  assert.equal(isForbiddenStagingHost('staging-recovery.autamedica-web.pages.dev', suite), false);
});

test('staging target resolution refuses production hosts and the production Supabase ref', () => {
  assert.throws(
    () => resolveTarget('staging', { STAGING_WEB_URL: 'https://www.autamedica.com' }, suite),
    /production host/,
  );
  assert.throws(
    () => resolveTarget(
      'staging',
      {
        STAGING_WEB_URL: 'https://staging-recovery.autamedica-web.pages.dev',
        STAGING_PUBLIC_SUPABASE_URL: 'https://qxjjrpksmwwrmubhvjew.supabase.co',
      },
      suite,
    ),
    /production Supabase/,
  );
  const ok = resolveTarget('staging', {
    STAGING_WEB_URL: 'https://staging-recovery.autamedica-web.pages.dev/',
    STAGING_PUBLIC_SUPABASE_URL: 'https://qqevyncgnanpmvauehys.supabase.co',
  }, suite);
  assert.equal(ok.host, 'staging-recovery.autamedica-web.pages.dev');
});

test('public target is fixed and missing-secret blocker names the secret without values', () => {
  assert.equal(resolveTarget('public-smoke', {}, suite).host, 'www.autamedica.com');
  assert.match(missingSecretBlocker({}, ['TESTSPRITE_API_KEY']), /TESTSPRITE_API_KEY/);
  assert.equal(missingSecretBlocker({ TESTSPRITE_API_KEY: 'x' }, ['TESTSPRITE_API_KEY']), null);
});

test('recipe case stops before issuing and credit lines are extracted verbatim', () => {
  const qa4 = suite.cases.find((c) => c.id === 'QA-004');
  assert.ok(qa4.stopBefore.includes('issue'));
  assert.deepEqual(
    extractCreditLines('run started\nCredits used: 6.8 (148.8 -> 142)\ndone'),
    ['Credits used: 6.8 (148.8 -> 142)'],
  );
});
