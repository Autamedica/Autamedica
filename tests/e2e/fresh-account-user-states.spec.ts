import crypto from 'node:crypto';
import { test, expect, type Page, type Response } from '@playwright/test';

const WWW_BASE_URL = (process.env.E2E_WWW_URL || 'https://www.autamedica.com').replace(/\/+$/, '');
const PATIENT_BASE_URL = (process.env.E2E_PATIENT_URL || 'https://paciente.autamedica.com').replace(/\/+$/, '');
const DOCTOR_BASE_URL = (process.env.E2E_DOCTOR_URL || 'https://doctor.autamedica.com').replace(/\/+$/, '');

const SUPABASE_URL = (process.env.PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (process.env.PUBLIC_SUPABASE_ANON_KEY || '').trim();
const ADMIN_API_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const REQUIRE_FRESH_E2E = process.env.REQUIRE_FRESH_E2E === 'true';

const PROD_SUPABASE_REF = 'qxjjrpksmwwrmubhvjew';

interface PageDiagnostics {
  pageErrors: string[];
  serverErrors: string[];
  clientFailures: string[];
}

interface SyntheticUserRecord {
  userId: string;
  email: string;
  role: 'patient' | 'doctor';
}

const createdUsers: SyntheticUserRecord[] = [];

function hasSupabasePrereqs(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && ADMIN_API_KEY);
}

function isProductionWebHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'autamedica.com' || host.endsWith('.autamedica.com');
  } catch {
    return false;
  }
}

function assertIsolatedWriteTarget(): void {
  if (!hasSupabasePrereqs()) return;
  if (SUPABASE_URL.includes(PROD_SUPABASE_REF)) {
    throw new Error(
      `Refusing synthetic fresh-account writes against production Supabase (${PROD_SUPABASE_REF}); target staging or local Supabase instead`,
    );
  }
  for (const webUrl of [WWW_BASE_URL, PATIENT_BASE_URL, DOCTOR_BASE_URL]) {
    if (isProductionWebHost(webUrl)) {
      throw new Error(
        `Refusing synthetic fresh-account writes against production web host (${webUrl}); point E2E_*_URL at staging or local instead`,
      );
    }
  }
}

function attachDiagnostics(page: Page): PageDiagnostics {
  const diagnostics: PageDiagnostics = {
    pageErrors: [],
    serverErrors: [],
    clientFailures: [],
  };

  page.on('pageerror', (err) => {
    diagnostics.pageErrors.push(`${err.name}: ${err.message}`);
  });

  page.on('response', (res: Response) => {
    const status = res.status();
    if (status >= 500) {
      diagnostics.serverErrors.push(`${status} ${res.url()}`);
    }
  });

  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText ?? 'unknown';
    if (!failure.includes('ERR_ABORTED')) {
      diagnostics.clientFailures.push(`${failure} ${req.url()}`);
    }
  });

  return diagnostics;
}

async function assertRouteHealthy(page: Page, url: string, diagnostics: PageDiagnostics): Promise<string> {
  diagnostics.pageErrors.length = 0;
  diagnostics.serverErrors.length = 0;

  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  expect(response, `Expected HTTP response for ${url}`).not.toBeNull();
  expect(response?.status() ?? 0, `Unexpected HTTP >= 500 on ${url}`).toBeLessThan(500);

  await page.waitForTimeout(800);

  const bodyText = await page.evaluate(() => document.body?.innerText?.trim() ?? '');
  expect(bodyText.length, `Blank or empty body rendered at ${url}`).toBeGreaterThan(40);
  expect(diagnostics.pageErrors, `Uncaught pageerror at ${url}`).toEqual([]);
  expect(diagnostics.serverErrors, `Unhandled 5xx response during ${url}`).toEqual([]);

  return bodyText;
}

async function supabaseServiceRequest(
  relPath: string,
  init: RequestInit = {},
): Promise<{ status: number; ok: boolean; body: unknown }> {
  const res = await fetch(`${SUPABASE_URL}${relPath}`, {
    ...init,
    headers: {
      apikey: ADMIN_API_KEY,
      Authorization: `Bearer ${ADMIN_API_KEY}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, ok: res.ok, body };
}

async function provisionSyntheticAccount(
  role: 'patient' | 'doctor',
  runId: string,
  password: string,
): Promise<SyntheticUserRecord> {
  const email = `pilot-fresh-${runId}-${role}@synthetic.autamedica.test`;
  const firstName = role === 'doctor' ? 'Elena' : 'Lucas';
  const lastName = 'Sintetico';

  const res = await supabaseServiceRequest('/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        role,
        first_name: firstName,
        last_name: lastName,
      },
    }),
  });

  if (!res.ok || !res.body || typeof res.body !== 'object' || !('id' in res.body)) {
    throw new Error(`Failed to provision synthetic ${role} user (${res.status})`);
  }

  const userId = String((res.body as { id: unknown }).id);
  const record: SyntheticUserRecord = { userId, email, role };
  createdUsers.push(record);
  return record;
}

async function cleanupSyntheticAccount(record: SyntheticUserRecord): Promise<void> {
  if (record.role === 'doctor') {
    const docSelect = await supabaseServiceRequest(`/rest/v1/doctors?select=id&user_id=eq.${record.userId}`, {
      method: 'GET',
    });
    if (docSelect.ok && Array.isArray(docSelect.body)) {
      for (const row of docSelect.body as Array<{ id?: string }>) {
        if (row.id) {
          await supabaseServiceRequest(`/rest/v1/doctor_presence?doctor_id=eq.${row.id}`, { method: 'DELETE' });
          await supabaseServiceRequest(`/rest/v1/doctor_duty_status?doctor_id=eq.${row.id}`, { method: 'DELETE' });
          await supabaseServiceRequest(`/rest/v1/doctor_licenses?doctor_id=eq.${row.id}`, { method: 'DELETE' });
          await supabaseServiceRequest(`/rest/v1/doctors?id=eq.${row.id}`, { method: 'DELETE' });
        }
      }
    }
  } else {
    const patSelect = await supabaseServiceRequest(`/rest/v1/patients?select=id&user_id=eq.${record.userId}`, {
      method: 'GET',
    });
    if (patSelect.ok && Array.isArray(patSelect.body)) {
      for (const row of patSelect.body as Array<{ id?: string }>) {
        if (row.id) {
          await supabaseServiceRequest(`/rest/v1/patients?id=eq.${row.id}`, { method: 'DELETE' });
        }
      }
    }
  }

  await supabaseServiceRequest(`/rest/v1/profiles?user_id=eq.${record.userId}`, { method: 'DELETE' });
  const authDel = await supabaseServiceRequest(`/auth/v1/admin/users/${encodeURIComponent(record.userId)}`, {
    method: 'DELETE',
  });
  if (!authDel.ok && authDel.status !== 404) {
    throw new Error(`Failed cleaning up synthetic ${record.role} auth user (${authDel.status})`);
  }
}

const PATIENT_HOME_URL =
  PATIENT_BASE_URL === WWW_BASE_URL ? `${PATIENT_BASE_URL}/patients/dashboard` : `${PATIENT_BASE_URL}/`;
const DOCTOR_HOME_URL =
  DOCTOR_BASE_URL === WWW_BASE_URL ? `${DOCTOR_BASE_URL}/doctors/dashboard` : `${DOCTOR_BASE_URL}/`;

async function signInViaUi(
  page: Page,
  portal: 'patients' | 'doctors',
  email: string,
  password: string,
  expectedHostPrefix: string,
): Promise<void> {
  await page.goto(`${WWW_BASE_URL}/auth/login?portal=${portal}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#email')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#password')).toBeVisible();
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('button[type="submit"]');

  await page.waitForURL(
    (url) =>
      !url.pathname.startsWith('/auth/login') &&
      !url.pathname.startsWith('/auth/callback') &&
      url.toString().startsWith(expectedHostPrefix),
    { timeout: 30_000 },
  );
  await page.waitForLoadState('domcontentloaded');
}

test.describe('Issue #1034 — Fresh-account user states across Patient and Doctor portals', () => {
  test.beforeAll(() => {
    assertIsolatedWriteTarget();
    if (!hasSupabasePrereqs() && REQUIRE_FRESH_E2E) {
      throw new Error(
        'REQUIRE_FRESH_E2E=true requires PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, and process.env.SUPABASE_SERVICE_ROLE_KEY',
      );
    }
  });

  test.afterAll(async () => {
    const errors: string[] = [];
    while (createdUsers.length > 0) {
      const record = createdUsers.pop();
      if (!record) continue;
      try {
        await cleanupSyntheticAccount(record);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    if (errors.length > 0) {
      throw new Error(`Synthetic E2E cleanup failed: ${errors.join('; ')}`);
    }
  });

  test('public landing, login surface, and unauthenticated protected redirects stay healthy without 5xx', async ({ page }) => {
    const diagnostics = attachDiagnostics(page);

    const homeText = await assertRouteHealthy(page, `${WWW_BASE_URL}/`, diagnostics);
    expect(homeText.length).toBeGreaterThan(80);

    await assertRouteHealthy(page, `${WWW_BASE_URL}/auth/login?portal=patients`, diagnostics);
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();

    await assertRouteHealthy(page, `${PATIENT_BASE_URL}/patients/profile`, diagnostics);
    expect(page.url()).toContain('/auth/login');

    await assertRouteHealthy(page, `${DOCTOR_BASE_URL}/doctors/perfil`, diagnostics);
    expect(page.url()).toContain('/auth/login');
  });

  test('fresh synthetic Patient: incomplete onboarding state to complete AR profile across portal routes', async ({ page }) => {
    if (!hasSupabasePrereqs()) {
      test.skip(true, 'Skipping authenticated fresh patient E2E: Supabase env vars missing in non-required context');
      return;
    }

    const runId = crypto.randomBytes(5).toString('hex');
    const password = `${crypto.randomBytes(16).toString('base64url')}!A1`;
    const digits = String((parseInt(runId, 16) % 900_000) + 100_000);
    const patientUser = await provisionSyntheticAccount('patient', runId, password);
    const diagnostics = attachDiagnostics(page);

    await signInViaUi(page, 'patients', patientUser.email, password, PATIENT_BASE_URL);

    // Phase 1: Fresh incomplete patient routes
    const homeBody = await assertRouteHealthy(page, PATIENT_HOME_URL, diagnostics);
    await expect(page.locator('#patient-home-immediate-title')).toBeVisible({ timeout: 15_000 });
    expect(
      homeBody.includes('Completa tu perfil') ||
        homeBody.includes('Completar ahora') ||
        homeBody.includes('Completar agora'),
      'Expected visible incomplete-profile or onboarding CTA on fresh patient dashboard',
    ).toBe(true);

    const profileIncompleteBody = await assertRouteHealthy(page, `${PATIENT_BASE_URL}/patients/profile`, diagnostics);
    expect(
      profileIncompleteBody.includes('Tu perfil clínico') ||
        profileIncompleteBody.includes('Seu perfil clínico') ||
        profileIncompleteBody.includes('Integridad del perfil') ||
        profileIncompleteBody.includes('Falta completar'),
      'Expected patient profile integrity / completion guidance for fresh account',
    ).toBe(true);

    await assertRouteHealthy(page, `${PATIENT_BASE_URL}/patients/medical-history`, diagnostics);
    await assertRouteHealthy(page, `${PATIENT_BASE_URL}/patients/prescriptions`, diagnostics);
    await assertRouteHealthy(page, `${PATIENT_BASE_URL}/patients/appointments`, diagnostics);

    // Phase 2: Complete AR patient onboarding via authenticated browser session
    const completionResult = await page.evaluate(
      async ({ dniValue }) => {
        const countryRes = await fetch('/api/patients/care-country', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ care_country: 'AR' }),
        });
        const profileRes = await fetch('/api/patients/profile', {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profile: {
              first_name: 'Lucas',
              last_name: 'Sintetico',
              phone: '+5491100000100',
              nationality_country_code: 'AR',
              residence_country_code: 'AR',
            },
            patient: {
              dni: dniValue,
              birth_date: '1991-04-12',
              gender: 'male',
              address: 'Av. Santa Fe 1500, CABA',
            },
          }),
        });
        const onboardingRes = await fetch('/api/patients/profile/onboarding-complete', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });

        return {
          countryStatus: countryRes.status,
          profileStatus: profileRes.status,
          onboardingStatus: onboardingRes.status,
        };
      },
      { dniValue: `99${digits}` },
    );

    expect(completionResult.countryStatus).toBe(200);
    expect(completionResult.profileStatus).toBe(200);
    expect(completionResult.onboardingStatus).toBe(200);

    // Phase 3: Re-verify completed AR patient routes
    await assertRouteHealthy(page, PATIENT_HOME_URL, diagnostics);
    const completeProfileBody = await assertRouteHealthy(page, `${PATIENT_BASE_URL}/patients/profile`, diagnostics);
    expect(completeProfileBody).toContain('Lucas');
    await assertRouteHealthy(page, `${PATIENT_BASE_URL}/patients/prescriptions`, diagnostics);
  });

  test('fresh synthetic Doctor: pending/incomplete state to complete AR active doctor across portal routes', async ({ page }) => {
    if (!hasSupabasePrereqs()) {
      test.skip(true, 'Skipping authenticated fresh doctor E2E: Supabase env vars missing in non-required context');
      return;
    }

    const runId = crypto.randomBytes(5).toString('hex');
    const password = `${crypto.randomBytes(16).toString('base64url')}!A1`;
    const digits = String((parseInt(runId, 16) % 900_000) + 100_000);
    const licenseNumber = `99${digits}`;
    const doctorUser = await provisionSyntheticAccount('doctor', runId, password);
    const diagnostics = attachDiagnostics(page);

    await signInViaUi(page, 'doctors', doctorUser.email, password, DOCTOR_BASE_URL);

    // Phase 1: Fresh incomplete/pending doctor routes
    const docHomeBody = await assertRouteHealthy(page, DOCTOR_HOME_URL, diagnostics);
    expect(
      docHomeBody.includes('Completar perfil profesional') ||
        docHomeBody.includes('Completa tu perfil') ||
        docHomeBody.includes('Validacion de matricula pendiente'),
      'Expected non-silent incomplete or pending-license guidance for fresh doctor account',
    ).toBe(true);

    const docPerfilBody = await assertRouteHealthy(page, `${DOCTOR_BASE_URL}/doctors/perfil`, diagnostics);
    expect(docPerfilBody).toContain('Configuración profesional');

    const docRxBody = await assertRouteHealthy(page, `${DOCTOR_BASE_URL}/doctors/prescriptions`, diagnostics);
    expect(docRxBody).toContain('Recetas Médicas');

    await assertRouteHealthy(page, `${DOCTOR_BASE_URL}/doctors/agenda`, diagnostics);
    await assertRouteHealthy(page, `${DOCTOR_BASE_URL}/doctors/patients`, diagnostics);

    // Phase 2: Complete AR doctor verification & activate account cleanly
    const doctorRowsRes = await supabaseServiceRequest(
      `/rest/v1/doctors?select=id&user_id=eq.${doctorUser.userId}`,
      { method: 'GET' },
    );
    expect(doctorRowsRes.ok && Array.isArray(doctorRowsRes.body) && doctorRowsRes.body.length === 1).toBe(true);
    const doctorId = (doctorRowsRes.body as Array<{ id: string }>)[0].id;

    const patchProfile = await supabaseServiceRequest(`/rest/v1/profiles?user_id=eq.${doctorUser.userId}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        active: true,
        deleted_at: null,
        sss_validation_status: 'valid',
        nationality_country_code: 'AR',
        residence_country_code: 'AR',
      }),
    });
    expect(patchProfile.ok).toBe(true);

    const patchDoctor = await supabaseServiceRequest(`/rest/v1/doctors?id=eq.${doctorId}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        license_type: 'MN',
        license_number: licenseNumber,
        uf_brazil: null,
        specialty: 'Clinica Medica',
        active: true,
        refeps_id: `REFEPS-AR-${licenseNumber}`,
        professional_address: 'Av. Corrientes 1234, CABA',
      }),
    });
    expect(patchDoctor.ok).toBe(true);

    const insertLicense = await supabaseServiceRequest('/rest/v1/doctor_licenses', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        doctor_id: doctorId,
        license_number: licenseNumber,
        license_type: 'MN',
        status: 'active',
      }),
    });
    expect(insertLicense.ok).toBe(true);

    const onboardingRes = await page.evaluate(async () => {
      const res = await fetch('/api/doctors/onboarding-complete', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      return res.status;
    });
    expect(onboardingRes).toBe(200);

    // Phase 3: Re-verify active verified AR doctor routes render cleanly without pending banner
    const activeHomeBody = await assertRouteHealthy(page, DOCTOR_HOME_URL, diagnostics);
    expect(activeHomeBody).not.toContain('Validacion de matricula pendiente');
    await assertRouteHealthy(page, `${DOCTOR_BASE_URL}/doctors/perfil`, diagnostics);
    await assertRouteHealthy(page, `${DOCTOR_BASE_URL}/doctors/prescriptions`, diagnostics);
  });
});
