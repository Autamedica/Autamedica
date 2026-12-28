import { expect, test } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const DOCTOR_EMAIL = process.env.DOCTOR_DEMO_EMAIL ?? '';
const DOCTOR_PASSWORD = process.env.DOCTOR_DEMO_PASSWORD ?? '';
const E2E_PATIENT_NAME = process.env.E2E_PATIENT_NAME?.trim() ?? '';
const PATIENT_EMAIL = process.env.E2E_PATIENT_EMAIL ?? '';
const PATIENT_PASSWORD = process.env.E2E_PATIENT_PASSWORD ?? '';
const APP_BASE_URL = process.env.BASE_URL ?? 'https://www.autamedica.com'
const DOCTOR_PORTAL_URL = process.env.DOCTORS_URL ?? 'https://doctor.autamedica.com'
const PATIENT_PORTAL_URL = process.env.PATIENTS_URL ?? 'https://paciente.autamedica.com'
const DOCTOR_PORTAL_ORIGIN = new URL(DOCTOR_PORTAL_URL).origin
const SUPABASE_URL = process.env.SUPABASE_URL
  ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  ?? 'https://qxjjrpksmwwrmubhvjew.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

const REPORT_PATH = '/tmp/test_doctor_video_call.json';

test.use({
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--no-sandbox',
      '--disable-features=Translate,MediaSessionService',
    ],
  },
});

test.describe('Doctor Portal – Login + Video Call', () => {
  test('doctor can authenticate, validate profile and complete a patient video call', async ({ browser }, testInfo) => {
    test.skip(!SUPABASE_ANON_KEY, 'Supabase anon key required to validate doctor identity.');
    test.skip(!DOCTOR_EMAIL || !DOCTOR_PASSWORD, 'DOCTOR_DEMO_EMAIL and DOCTOR_DEMO_PASSWORD env vars required.');
    test.skip(!E2E_PATIENT_NAME, 'Dedicated E2E_PATIENT_NAME required: never call an arbitrary production patient.');
    test.skip(!PATIENT_EMAIL || !PATIENT_PASSWORD, 'Dedicated E2E patient login required: patient call route requires a patient session.');

    test.setTimeout(300_000);

    const doctorContext = await browser.newContext({
      permissions: ['camera', 'microphone'],
      viewport: { width: 1440, height: 900 },
      ignoreHTTPSErrors: true,
    });

    let patientContext: BrowserContext | null = null;

    try {
      await doctorContext.addInitScript(`
      (function() {
        const Original = window.RTCPeerConnection;
        if (!Original) {
          return;
        }
        const connections = [];
        Object.defineProperty(window, '__autamedicaPeerConnections', {
          configurable: true,
          get() {
            return connections;
          }
        });
        window.RTCPeerConnection = function(...args) {
          const pc = new Original(...args);
          connections.push(pc);
          return pc;
        };
        window.RTCPeerConnection.prototype = Original.prototype;
      })();
    `);

      const doctorPage = await doctorContext.newPage();
      const callDiagnostics: string[] = [];
      const watchCallTraffic = (label: string, page: typeof doctorPage) => {
        page.on('console', (message) => {
          if (['error', 'warning'].includes(message.type())) {
            callDiagnostics.push(`${label} console.${message.type()}: ${message.text().slice(0, 300)}`);
          }
        });
        page.on('pageerror', (error) => callDiagnostics.push(`${label} pageerror: ${String(error).slice(0, 300)}`));
        page.on('response', (response) => {
          const url = response.url();
          if (/cloudflare-calls|turn-credentials|call-session|signaling|\/api\/doctors\/calls\/start/.test(url)) {
            callDiagnostics.push(`${label} ${response.request().method()} ${new URL(url).pathname} -> ${response.status()}`);
          }
        });
        page.on('requestfailed', (request) => {
          const url = request.url();
          if (/cloudflare-calls|turn-credentials|call-session|signaling|\/api\/doctors\/calls\/start/.test(url)) {
            callDiagnostics.push(`${label} FAILED ${request.method()} ${new URL(url).pathname}: ${request.failure()?.errorText ?? 'unknown'}`);
          }
        });
      };
      watchCallTraffic('doctor', doctorPage);

      await doctorPage.goto(new URL('/auth/login?role=doctor', APP_BASE_URL).toString(), { waitUntil: 'networkidle' });

    await doctorPage.locator('input#email').fill(DOCTOR_EMAIL);
    await doctorPage.locator('input#password').fill(DOCTOR_PASSWORD);
    const loginSubmitButton = doctorPage.locator('form button[type="submit"]').first();

    await Promise.all([
      doctorPage.waitForURL((url) => url.origin === DOCTOR_PORTAL_ORIGIN, { timeout: 60_000 }),
      loginSubmitButton.click(),
    ]);

    await doctorPage.waitForLoadState('networkidle');

    expect(new URL(doctorPage.url()).origin).toBe(DOCTOR_PORTAL_ORIGIN);
    // The doctor home has two <header> elements (portal banner + pharmacy
    // on-duty widget) and the banner no longer shows a "Conectado" label.
    // Assert on the banner role and its current portal identity instead.
    const doctorBanner = doctorPage.getByRole('banner');
    await expect(doctorBanner).toContainText(/Portal Médico/i, { timeout: 30_000 });
    await expect(doctorBanner).toContainText(/Cerrar sesión/i, { timeout: 30_000 });

    const headerSnapshot = await doctorBanner.evaluate((banner) => {
      const paragraphs = Array.from(banner.querySelectorAll('p'))
        .map((paragraph) => paragraph.textContent?.trim() ?? '')
        .filter(Boolean);
      // Banner paragraphs: brand/portal labels first, doctor name after them.
      const name = paragraphs.find(
        (text) => !/^(AutaMedica|Portal Médico)$/i.test(text),
      ) ?? null;
      return { name };
    });

    // @supabase/ssr persists the session in chunked cookies
    // (sb-<project-ref>-auth-token[.N], base64url JSON), not in
    // localStorage under the legacy 'supabase.auth.token' key.
    // Reassemble it in Node and validate against Supabase directly;
    // the token itself never enters logs or the report.
    const authCookies = (await doctorContext.cookies())
      .filter((cookie) => /^sb-.+-auth-token(\.\d+)?$/.test(cookie.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const rawSession = authCookies.map((cookie) => cookie.value).join('');
    let accessToken: string | null = null;
    try {
      const encoded = rawSession.startsWith('base64-') ? rawSession.slice('base64-'.length) : rawSession;
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      accessToken = parsed?.access_token ?? parsed?.currentSession?.access_token ?? parsed?.session?.access_token ?? null;
    } catch {
      accessToken = null;
    }

    const authDetails: {
      hasToken: boolean;
      rpcRole: string | null;
      profileRole: string | null;
      fullName: string | null;
    } = { hasToken: Boolean(accessToken), rpcRole: null, profileRole: null, fullName: null };

    if (accessToken) {
      const headers = {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      };
      const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers });
      const user = userResponse.ok ? await userResponse.json() : null;
      const roleResponse = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_user_role`, {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      if (roleResponse.ok) {
        authDetails.rpcRole = await roleResponse.json();
      }
      if (user?.id) {
        const profileResponse = await fetch(
          `${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${user.id}&select=first_name,last_name,role`,
          { headers },
        );
        if (profileResponse.ok) {
          const data = await profileResponse.json();
          if (Array.isArray(data) && data.length > 0) {
            authDetails.profileRole = data[0].role ?? null;
            authDetails.fullName = [data[0].first_name, data[0].last_name]
              .filter(Boolean)
              .join(' ')
              .trim() || null;
          }
        }
      }
    }

    expect(authDetails.hasToken).toBeTruthy();

    const resolvedRole = authDetails.rpcRole ?? authDetails.profileRole ?? null;
    expect(resolvedRole).toBe('doctor');

    const doctorFullName = authDetails.fullName ?? headerSnapshot.name ?? 'Doctor';
    await expect(doctorBanner).toContainText(new RegExp(doctorFullName.split(' ')[0], 'i'), { timeout: 30_000 });

    // The doctor dashboard entry is "Entrar a consulta" without the patient
    // name in the button; the named "Llamar a <patient>" button lives on the
    // agenda's current-turno card. Navigate there so the synthetic patient
    // is matched by name, never by position.
    await doctorPage.goto(new URL('/doctors/agenda', DOCTOR_PORTAL_URL).toString(), { waitUntil: 'networkidle' });
    await expect(doctorPage.getByRole('banner')).toContainText(/Portal Médico/i, { timeout: 30_000 });

    // Only the designated synthetic test patient may receive an E2E video call.
    // Never fall back to the first patient displayed in a doctor's clinical list.
    const matchingCallButtons = doctorPage.locator('button', { hasText: /Llamar a/i }).filter({ hasText: E2E_PATIENT_NAME });
    await expect(matchingCallButtons).toHaveCount(1, { timeout: 60_000 });
    const callButton = matchingCallButtons.first();
    const patientButtonText = (await callButton.textContent()) ?? '';
    const patientName = patientButtonText.replace(/Llamar a/i, '').trim();
    expect(patientName.toLocaleLowerCase()).toBe(E2E_PATIENT_NAME.toLocaleLowerCase());
    await callButton.scrollIntoViewIfNeeded();
    await expect(callButton).toBeVisible({ timeout: 60_000 });

    // The agenda button can be visible in SSR HTML before React hydration
    // attaches onClick (run 52241555434: click produced no navigation in
    // 3/3 attempts and diagnostics did not watch the start endpoint).
    // Drive the click by the start response: if no request fires, the
    // click landed pre-hydration, so click again once hydrated. If the
    // endpoint answers with an error, fail with its status/body instead
    // of a blind waitForURL timeout.
    const startResponsePromise = doctorPage.waitForResponse(
      (response) => response.url().includes('/api/doctors/calls/start') && response.request().method() === 'POST',
      { timeout: 90_000 },
    );
    startResponsePromise.catch(() => undefined);
    await callButton.click();
    const startOutcome = await Promise.race([
      startResponsePromise.then((response) => ({ kind: 'response' as const, response })),
      doctorPage.waitForURL('**/call/**', { timeout: 15_000 }).then(() => ({ kind: 'navigated' as const })).catch(() => ({ kind: 'pending' as const })),
    ]);
    if (startOutcome.kind === 'pending') {
      await expect(callButton).toBeEnabled({ timeout: 30_000 });
      await callButton.click();
    }
    if (startOutcome.kind !== 'navigated') {
      const startResponse = startOutcome.kind === 'response' ? startOutcome.response : await startResponsePromise;
      const startBody = await startResponse.text().catch(() => '');
      expect(startResponse.ok(), `POST /api/doctors/calls/start -> ${startResponse.status()} ${startBody.slice(0, 500)}; diagnostics: ${callDiagnostics.join(' | ')}`).toBeTruthy();
    }

    await doctorPage.waitForURL('**/call/**', { timeout: 60_000 });
    await doctorPage.waitForLoadState('networkidle');

    const doctorCallUrl = new URL(doctorPage.url());
    const roomId = doctorCallUrl.pathname.split('/').filter(Boolean).pop() ?? 'doctor_patient_001';
    const callId = doctorCallUrl.searchParams.get('callId');

    // GreenRoom entry is "Ingresar a la consulta"; autoStart may move
    // straight to connecting, so accept either state and click if shown.
    const doctorEnterButton = doctorPage.getByRole('button', { name: /Ingresar a la consulta/i });
    const doctorConnecting = doctorPage.getByText(/Conectando a la consulta|Conectado a la consulta/i);
    await expect(doctorEnterButton.or(doctorConnecting).first()).toBeAttached({ timeout: 60_000 });
    if (await doctorEnterButton.isVisible().catch(() => false)) {
      await doctorEnterButton.click();
    }

      patientContext = await browser.newContext({
        permissions: ['camera', 'microphone'],
        viewport: { width: 1280, height: 720 },
        ignoreHTTPSErrors: true,
      });

      await patientContext.addInitScript(`
      (function() {
        const Original = window.RTCPeerConnection;
        if (!Original) {
          return;
        }
        const connections = [];
        Object.defineProperty(window, '__autamedicaPeerConnections', {
          configurable: true,
          get() {
            return connections;
          }
        });
        window.RTCPeerConnection = function(...args) {
          const pc = new Original(...args);
          connections.push(pc);
          return pc;
        };
        window.RTCPeerConnection.prototype = Original.prototype;
      })();
    `);

      const patientPage = await patientContext.newPage();
      watchCallTraffic('patient', patientPage);

      // Log in as the dedicated synthetic patient before opening the room.
      // Going to the room unauthenticated races the client-side auth guard:
      // run 52224132718 landed on "/" instead of the login form in the
      // first attempt, while both retries reached the room.
      const patientCallPath = `/patients/call/${encodeURIComponent(roomId)}${callId ? `?callId=${encodeURIComponent(callId)}` : ''}`;
      await patientPage.goto(new URL('/auth/login?role=patient', APP_BASE_URL).toString(), { waitUntil: 'networkidle' });
      await patientPage.locator('input#email').fill(PATIENT_EMAIL);
      await patientPage.locator('input#password').fill(PATIENT_PASSWORD);
      await Promise.all([
        patientPage.waitForURL((url) => url.origin === new URL(PATIENT_PORTAL_URL).origin, { timeout: 60_000 }),
        patientPage.locator('form button[type="submit"]').first().click(),
      ]);
      // domcontentloaded, not networkidle: the room may redirect (auth guard or
      // terminal call) while long-lived requests are still open, and
      // networkidle then aborts the goto with ERR_ABORTED (run 52236469908
      // retry #1) instead of letting the route poll below judge the outcome.
      await patientPage.goto(new URL(patientCallPath, PATIENT_PORTAL_URL).toString(), { waitUntil: 'domcontentloaded' });
      await expect.poll(
        () => new URL(patientPage.url()).pathname,
        { timeout: 60_000, message: `patient did not stay on call route; diagnostics: ${callDiagnostics.join(' | ')}` },
      ).toContain('/patients/call/');

      const patientEnterButton = patientPage.getByRole('button', { name: /Ingresar a la consulta/i });
      const patientConnecting = patientPage.getByText(/Conectando a la consulta|Conectado a la consulta/i);
      await expect(patientEnterButton.or(patientConnecting).first()).toBeAttached({ timeout: 60_000 });
      if (await patientEnterButton.isVisible().catch(() => false)) {
        await patientEnterButton.click();
      }

    const callStartAt = Date.now();

    await expect(doctorPage.getByText(/Conectado a la consulta/i)).toBeAttached({ timeout: 60_000 });
    await expect(patientPage.getByText(/Conectado a la consulta/i)).toBeAttached({ timeout: 60_000 });
    await expect(doctorPage.getByText(/participante.* en la sala/i)).toBeAttached({ timeout: 60_000 });
    await expect(patientPage.getByText(/participante.* en la sala/i)).toBeAttached({ timeout: 60_000 });

    // "Conectado a la consulta" is emitted when the Cloudflare Calls
    // session PC connects, but renegotiation/retry can replace that PC
    // right after. Run 52224132718 asserted a single instant snapshot
    // and saw no connected doctor PC in either retry. Poll for a stable
    // connected PC on both sides instead of sampling once.
    const readPeerStates = async (page: typeof doctorPage) => page.evaluate(() => {
      return (window as any).__autamedicaPeerConnections?.map((pc: RTCPeerConnection) => ({
        connectionState: pc.connectionState,
        iceConnectionState: pc.iceConnectionState,
        signalingState: pc.signalingState,
      })) ?? [];
    });
    let doctorPeerStates: Awaited<ReturnType<typeof readPeerStates>> = [];
    let patientPeerStates: Awaited<ReturnType<typeof readPeerStates>> = [];
    await expect.poll(async () => {
      doctorPeerStates = await readPeerStates(doctorPage);
      patientPeerStates = await readPeerStates(patientPage);
      return doctorPeerStates.some((state) => state.connectionState === 'connected')
        && patientPeerStates.some((state) => state.connectionState === 'connected');
    }, {
      timeout: 60_000,
      message: `peer connections never both connected; doctor=${JSON.stringify(doctorPeerStates)} patient=${JSON.stringify(patientPeerStates)} diagnostics: ${callDiagnostics.join(' | ')}`,
    }).toBeTruthy();

    const doctorConnectionOk = doctorPeerStates.some((state) => state.connectionState === 'connected');
    const patientConnectionOk = patientPeerStates.some((state) => state.connectionState === 'connected');

    const doctorVideoState = await doctorPage.evaluate(() => {
      return Array.from(document.querySelectorAll('video')).map((video) => ({
        muted: video.muted,
        readyState: video.readyState,
        hasVideoTrack: Boolean(video.srcObject?.getVideoTracks().some((track) => track.readyState === 'live')),
        hasAudioTrack: Boolean(video.srcObject?.getAudioTracks().some((track) => track.readyState === 'live')),
      }));
    });

    const patientVideoState = await patientPage.evaluate(() => {
      return Array.from(document.querySelectorAll('video')).map((video) => ({
        muted: video.muted,
        readyState: video.readyState,
        hasVideoTrack: Boolean(video.srcObject?.getVideoTracks().some((track) => track.readyState === 'live')),
        hasAudioTrack: Boolean(video.srcObject?.getAudioTracks().some((track) => track.readyState === 'live')),
      }));
    });

    const doctorVideoOk = doctorVideoState.some((video) => video.readyState >= 2 && video.hasVideoTrack);
    const patientVideoOk = patientVideoState.some((video) => video.readyState >= 2 && video.hasVideoTrack);

    expect(doctorVideoOk).toBeTruthy();
    expect(patientVideoOk).toBeTruthy();

    const doctorHangup = doctorPage.getByRole('button', { name: /Finalizar llamada/i });
    await expect(doctorHangup).toBeVisible({ timeout: 15_000 });
    await doctorHangup.click();

    // Doctor lands on the call report; patient returns to dashboard.
    await doctorPage.waitForURL((url) => /\/report$/.test(url.pathname) || url.pathname === '/doctors', { timeout: 60_000 });
    await expect.poll(
      () => new URL(patientPage.url()).pathname,
      { timeout: 60_000, message: `patient did not return to dashboard after hangup; diagnostics: ${callDiagnostics.join(' | ')}` },
    ).toContain('/dashboard');

    const callEndAt = Date.now();

    const callDurationSeconds = Math.max(1, Math.round((callEndAt - callStartAt) / 1000));

    const report = {
      login: authDetails.hasToken ? 'success' : 'failed',
      role: resolvedRole,
      patient: patientName,
      call_status: doctorConnectionOk && patientConnectionOk ? 'connected' : 'failed',
      duration_sec: callDurationSeconds,
      room_id: roomId,
      call_id: callId,
      doctor_video_state: doctorVideoState,
      patient_video_state: patientVideoState,
    };

      await writeFile(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');

      testInfo.attach('doctor-video-call-report', {
        path: REPORT_PATH,
        contentType: 'application/json',
      });
    } finally {
      await patientContext?.close();
      await doctorContext.close();
    }
  });
});
