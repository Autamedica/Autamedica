import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertProductionTarget,
  assertStagingTarget,
  redactPii,
  evaluateGateSummary,
  runVerifier,
  MINIMAL_VALID_PNG_BYTES,
  EXPECTED_PROD_PROJECT_ID,
  EXPECTED_PROD_SUPABASE_URL,
  STAGING_PROJECT_IDS,
} from './verify-ar-pilot-gates.mjs';

test('assertProductionTarget accepts ONLY qxjjrpksmwwrmubhvjew and fails closed otherwise', () => {
  const valid = assertProductionTarget({
    SUPABASE_PROJECT_ID: EXPECTED_PROD_PROJECT_ID,
    PUBLIC_SUPABASE_URL: EXPECTED_PROD_SUPABASE_URL,
    webUrls: {
      www: 'https://www.autamedica.com',
      doctor: 'https://doctor.autamedica.com',
      patient: 'https://paciente.autamedica.com',
    },
  });
  assert.deepEqual(valid, {
    projectId: 'qxjjrpksmwwrmubhvjew',
    supabaseUrl: 'https://qxjjrpksmwwrmubhvjew.supabase.co',
  });

  for (const forbiddenRef of ['qqevyncgnanpmvauehys', 'utvhhixbkyzavfskhskd']) {
    assert.throws(
      () =>
        assertProductionTarget({
          SUPABASE_PROJECT_ID: forbiddenRef,
          PUBLIC_SUPABASE_URL: `https://${forbiddenRef}.supabase.co`,
        }),
      /Refusing non-production Supabase target/,
    );

    assert.throws(
      () =>
        assertProductionTarget({
          SUPABASE_PROJECT_ID: EXPECTED_PROD_PROJECT_ID,
          PUBLIC_SUPABASE_URL: `https://${forbiddenRef}.supabase.co`,
        }),
      /Refusing non-production Supabase target/,
    );
  }

  assert.throws(
    () =>
      assertProductionTarget({
        SUPABASE_PROJECT_ID: 'otherprojectref12345',
        PUBLIC_SUPABASE_URL: EXPECTED_PROD_SUPABASE_URL,
      }),
    /Invalid SUPABASE_PROJECT_ID/,
  );

  assert.throws(
    () =>
      assertProductionTarget({
        SUPABASE_PROJECT_ID: EXPECTED_PROD_PROJECT_ID,
        PUBLIC_SUPABASE_URL: 'https://otherproject.supabase.co',
      }),
    /Invalid PUBLIC_SUPABASE_URL/,
  );

  assert.throws(
    () =>
      assertProductionTarget({
        SUPABASE_PROJECT_ID: '',
        PUBLIC_SUPABASE_URL: EXPECTED_PROD_SUPABASE_URL,
      }),
    /SUPABASE_PROJECT_ID is required/,
  );

  assert.throws(
    () =>
      assertProductionTarget({
        SUPABASE_PROJECT_ID: EXPECTED_PROD_PROJECT_ID,
        PUBLIC_SUPABASE_URL: '',
      }),
    /PUBLIC_SUPABASE_URL is required/,
  );

  assert.throws(
    () =>
      assertProductionTarget({
        SUPABASE_PROJECT_ID: EXPECTED_PROD_PROJECT_ID,
        PUBLIC_SUPABASE_URL: EXPECTED_PROD_SUPABASE_URL,
        webUrls: { www: 'http://www.autamedica.com' },
      }),
    /must use https/,
  );
});

test('redactPii strips emails, tokens, DNIs, and CUILs without mutating input', () => {
  const jwtHeader = `${'ey' + 'J'}hbGciOiJIUzI1NiJ9`;
  const jwtPayload = `${'ey' + 'J'}zdWIiOiJzeW50aGV0aWMifQ`;
  const jwtSig = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const syntheticJwt = [jwtHeader, jwtPayload, jwtSig].join('.');
  const syntheticPat = `${'sbp' + '_'}abcdef1234567890abcdef1234`;

  const rawText = `Actor pilot-user@synthetic.autamedica.test DNI 40123456 CUIL 20-40123456-7 Bearer ${syntheticJwt} key=${syntheticPat}`;
  const redactedText = redactPii(rawText);

  assert.equal(redactedText.includes('pilot-user@synthetic.autamedica.test'), false);
  assert.equal(redactedText.includes('40123456'), false);
  assert.equal(redactedText.includes('20-40123456-7'), false);
  assert.equal(redactedText.includes(syntheticJwt), false);
  assert.equal(redactedText.includes(syntheticPat), false);
  assert.match(redactedText, /\[REDACTED_EMAIL\]/);
  assert.match(redactedText, /\[REDACTED_TOKEN\]/);
  assert.match(redactedText, /\[REDACTED_KEY\]/);

  const originalObj = {
    gate: 'gate1',
    email: 'doctor@synthetic.autamedica.test',
    dni: '99112233',
    nested: {
      authorization: `Bearer ${syntheticJwt}`,
      note: 'User 27-33445566-1 checked',
    },
  };
  const redactedObj = redactPii(originalObj);
  assert.equal(redactedObj.gate, 'gate1');
  assert.equal(redactedObj.email, '[REDACTED]');
  assert.equal(redactedObj.dni, '[REDACTED]');
  assert.equal(redactedObj.nested.authorization, '[REDACTED]');
  assert.equal(redactedObj.nested.note.includes('27-33445566-1'), false);
  assert.equal(originalObj.email, 'doctor@synthetic.autamedica.test');
});

test('evaluateGateSummary enforces fail-closed semantics on fail, error, skip, or missing gate', () => {
  const emptyResult = evaluateGateSummary([], { mode: 'readonly_preflight' });
  assert.equal(emptyResult.overallStatus, 'FAIL');
  assert.equal(emptyResult.passed, false);

  const skippedResult = evaluateGateSummary(
    [
      { id: 'gate0_web_surfaces', status: 'PASS' },
      { id: 'gate0_verify_fail_closed', status: 'SKIP' },
    ],
    { mode: 'readonly_preflight' },
  );
  assert.equal(skippedResult.overallStatus, 'FAIL');
  assert.equal(skippedResult.passed, false);
  assert.equal(skippedResult.skippedGates, 1);

  const failedResult = evaluateGateSummary(
    [
      { id: 'gate0_web_surfaces', status: 'PASS' },
      { id: 'gate0_verify_fail_closed', status: 'FAIL' },
    ],
    { mode: 'readonly_preflight' },
  );
  assert.equal(failedResult.overallStatus, 'FAIL');
  assert.equal(failedResult.passed, false);
  assert.equal(failedResult.failedGates, 1);

  const readonlyNoServicePass = evaluateGateSummary(
    [
      { id: 'gate0_web_surfaces', status: 'PASS' },
      { id: 'gate0_verify_fail_closed', status: 'PASS' },
    ],
    { mode: 'readonly_preflight', hasServiceRole: false },
  );
  assert.equal(readonlyNoServicePass.overallStatus, 'PASS');
  assert.equal(readonlyNoServicePass.passed, true);

  const missingFullGate = evaluateGateSummary(
    [
      { id: 'gate0_web_surfaces', status: 'PASS' },
      { id: 'gate0_verify_fail_closed', status: 'PASS' },
      { id: 'gate0_qx_readonly', status: 'PASS' },
      { id: 'gate1_ar_clinical_issuance', status: 'PASS' },
    ],
    { mode: 'full_synthetic_e2e' },
  );
  assert.equal(missingFullGate.overallStatus, 'FAIL');
  assert.equal(missingFullGate.passed, false);
  assert.deepEqual(missingFullGate.missingRequiredGates, [
    'gate2_rls_certificate_storage',
    'gate3_presence_dispatch_gate',
  ]);

  const fullPass = evaluateGateSummary(
    [
      { id: 'gate0_web_surfaces', status: 'PASS' },
      { id: 'gate0_verify_fail_closed', status: 'PASS' },
      { id: 'gate0_qx_readonly', status: 'PASS' },
      { id: 'gate1_ar_clinical_issuance', status: 'PASS' },
      { id: 'gate2_rls_certificate_storage', status: 'PASS' },
      { id: 'gate3_presence_dispatch_gate', status: 'PASS' },
    ],
    { mode: 'full_synthetic_e2e' },
  );
  assert.equal(fullPass.overallStatus, 'PASS');
  assert.equal(fullPass.passed, true);
  assert.equal(fullPass.passedGates, 6);
});

test('MINIMAL_VALID_PNG_BYTES has genuine PNG magic signature, 1x1 IHDR, IDAT, and IEND', () => {
  assert.ok(MINIMAL_VALID_PNG_BYTES instanceof Uint8Array);
  assert.deepEqual(
    Array.from(MINIMAL_VALID_PNG_BYTES.slice(0, 8)),
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  );
  const buf = Buffer.from(MINIMAL_VALID_PNG_BYTES);
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR');
  assert.equal(buf.readUInt32BE(16), 1);
  assert.equal(buf.readUInt32BE(20), 1);
  assert.ok(buf.includes(Buffer.from('IDAT', 'ascii')));
  assert.ok(buf.includes(Buffer.from('IEND', 'ascii')));
});

test('assertStagingTarget accepts ONLY staging projects/hosts and rejects production qx & autamedica.com', async () => {
  for (const stagingId of STAGING_PROJECT_IDS) {
    const valid = assertStagingTarget({
      SUPABASE_PROJECT_ID: stagingId,
      PUBLIC_SUPABASE_URL: `https://${stagingId}.supabase.co`,
      webUrls: {
        www: 'https://staging-preview.pages.dev',
        doctor: 'https://staging-preview.pages.dev',
        patient: 'https://staging-preview.pages.dev',
      },
    });
    assert.deepEqual(valid, {
      projectId: stagingId,
      supabaseUrl: `https://${stagingId}.supabase.co`,
    });
  }

  assert.throws(
    () =>
      assertStagingTarget({
        SUPABASE_PROJECT_ID: EXPECTED_PROD_PROJECT_ID,
        PUBLIC_SUPABASE_URL: EXPECTED_PROD_SUPABASE_URL,
        webUrls: {
          www: 'https://staging-preview.pages.dev',
          doctor: 'https://staging-preview.pages.dev',
          patient: 'https://staging-preview.pages.dev',
        },
      }),
    /Refusing synthetic write\/issuance\/dispatch verification against production/,
  );

  assert.throws(
    () =>
      assertStagingTarget({
        SUPABASE_PROJECT_ID: 'qqevyncgnanpmvauehys',
        PUBLIC_SUPABASE_URL: 'https://qqevyncgnanpmvauehys.supabase.co',
        webUrls: {
          www: 'https://www.autamedica.com',
          doctor: 'https://doctor.autamedica.com',
          patient: 'https://paciente.autamedica.com',
        },
      }),
    /Refusing production web host/,
  );

  await assert.rejects(
    () =>
      runVerifier({
        mode: 'full_synthetic_e2e',
        env: {
          SUPABASE_PROJECT_ID: EXPECTED_PROD_PROJECT_ID,
          PUBLIC_SUPABASE_URL: EXPECTED_PROD_SUPABASE_URL,
          STAGING_WEB_URL: 'https://staging-preview.pages.dev',
        },
      }),
    /Refusing synthetic write\/issuance\/dispatch verification against production/,
  );
});
