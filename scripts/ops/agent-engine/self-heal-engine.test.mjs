import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAYER_IDS, buildConfig } from './self-heal-config.mjs';
import {
  formatMaterialReportMarkdown,
  redactSecrets,
} from './escalation-card.mjs';
import {
  parseGeminiUsageOutput,
  parseMcpEnvMetadata,
  parseTailscaleFunnelActive,
} from './layer-probes.mjs';
import {
  runFunnelZombieDrill,
  runSelfHealCycle,
} from './self-heal-engine.mjs';

const SYNTHETIC_COMPANION_TOKEN = 'synthetic-companion-bearer-fixture-987654321';

function createHarness(initialOverrides = {}) {
  const world = {
    clockMs: Date.parse('2026-12-31T00:00:00.000Z'),
    tailscaledPid: 4242,
    tailscaledAlive: true,
    tailscaledSocket: true,
    tailscaleBackendState: 'Running',
    tailscaleStatusOk: true,
    funnelActive: true,
    funnelPublicStatus: 200,
    mcpEnvPresent: true,
    mcpEnvContent: [
      'MCP_PUBLIC_URL=https://redmi-autamedica.tailnet.ts.net',
      'MCP_OWNER_PASSWORD_HASH=sha256:synthetic-test-hash',
      'MCP_SIGNING_SECRET=synthetic-test-signing-secret-0123456789abcdef',
    ].join('\n'),
    mcpHealthStatus: 200,
    mcpOAuthConfigured: true,
    oauthDiscoveryStatus: 200,
    companionTokenPresent: true,
    companionStatus: 200,
    companionRevivesOnRestart: true,
    sshUp: true,
    sshBanner: 'SSH-2.0-OpenSSH_9.9',
    sshRevivesOnStart: true,
    mcpRevivesOnStart: true,
    funnelRevivesOnReapply: true,
    geminiUsageByHome: {
      '/root': { code: 0, stdout: 'Quota remaining: 82%' },
      '/root/home-marques': { code: 0, stdout: 'Quota remaining: 91%' },
    },
    transientFaults: new Map(),
    execLog: [],
    files: new Map(),
    ...initialOverrides,
  };

  const stateFile = '/tmp/test-agent-self-heal-state.json';
  const activeAccountFile = '/tmp/test-active-gemini-account.json';
  const pidFile = '/root/mcp-tailscale-funnel/run/tailscaled.pid';
  const envFile = '/data/data/com.termux/files/home/.config/mcp-termux-gemini/env';
  const tokenFile = '/root/.local/share/autamedica-android/bridge.token';

  const config = buildConfig(
    {
      AGENT_SELF_HEAL_CONFIRM_ATTEMPTS: '2',
      AGENT_SELF_HEAL_CONFIRM_DELAY_MS: '0',
      AGENT_SELF_HEAL_COOLDOWN_SEC: '300',
      AGENT_SELF_HEAL_MAX_HEALS_PER_HOUR: '3',
      AGENT_SELF_HEAL_STATE_FILE: stateFile,
      AGENT_ACTIVE_GEMINI_ACCOUNT_FILE: activeAccountFile,
    },
    {},
  );

  function consumeTransient(key) {
    const remaining = world.transientFaults.get(key) || 0;
    if (remaining > 0) {
      world.transientFaults.set(key, remaining - 1);
      return true;
    }
    return false;
  }

  const deps = {
    env: {},
    now: () => world.clockMs,
    sleep: async (ms) => {
      world.clockMs += ms;
    },
    fileExists: (filePath) => {
      if (filePath === envFile) return world.mcpEnvPresent;
      if (filePath === tokenFile) return world.companionTokenPresent;
      if (filePath === '/root' || filePath === '/root/home-marques') return true;
      if (filePath === '/root/home-autamedica12') return false;
      return world.files.has(filePath);
    },
    isSocket: (filePath) =>
      filePath.endsWith('tailscaled.sock') ? world.tailscaledSocket : false,
    readText: (filePath) => {
      if (filePath === pidFile) {
        return world.tailscaledPid ? `${world.tailscaledPid}\n` : null;
      }
      if (filePath === envFile) {
        return world.mcpEnvPresent ? world.mcpEnvContent : null;
      }
      if (filePath === tokenFile) {
        return world.companionTokenPresent ? SYNTHETIC_COMPANION_TOKEN : null;
      }
      return world.files.get(filePath) ?? null;
    },
    writeJsonAtomic: (filePath, data) => {
      world.files.set(filePath, JSON.stringify(data));
    },
    isPidAlive: (pid) => world.tailscaledAlive && pid === world.tailscaledPid,
    killPid: (pid) => {
      if (pid === world.tailscaledPid) {
        world.tailscaledAlive = false;
      }
      return true;
    },
    execCommand: async (command, args = [], opts = {}) => {
      world.execLog.push({ command, args, home: opts.env?.HOME || null });

      if (command.endsWith('/tailscale') && args.includes('status') && args.includes('--json')) {
        if (!world.tailscaleStatusOk || consumeTransient('tailscale_status')) {
          return {
            ok: false,
            code: 1,
            stdout: '',
            stderr: 'tailscaled socket timeout',
            timedOut: true,
          };
        }
        return {
          ok: true,
          code: 0,
          stdout: JSON.stringify({ BackendState: world.tailscaleBackendState }),
          stderr: '',
          timedOut: false,
        };
      }

      if (command.endsWith('/tailscale') && args.includes('funnel') && args.includes('status')) {
        return {
          ok: true,
          code: 0,
          stdout: world.funnelActive
            ? 'https://redmi-autamedica.tailnet.ts.net (Funnel on)\n|-- / proxy http://127.0.0.1:8765\n'
            : 'No serve config',
          stderr: '',
          timedOut: false,
        };
      }

      if (command === 'bash' && args[0]?.endsWith('daemon-stop.sh')) {
        world.clockMs += 1000;
        world.tailscaledAlive = false;
        world.tailscaledSocket = false;
        return { ok: true, code: 0, stdout: 'stopped', stderr: '', timedOut: false };
      }

      if (command === 'bash' && args[0]?.endsWith('daemon-start.sh')) {
        world.clockMs += 2000;
        world.tailscaledAlive = true;
        world.tailscaledSocket = true;
        world.tailscaleStatusOk = true;
        if (world.tailscaleBackendState !== 'NeedsLogin') {
          world.tailscaleBackendState = 'Running';
        }
        return { ok: true, code: 0, stdout: 'started', stderr: '', timedOut: false };
      }

      if (command.endsWith('/tailscale') && args.includes('funnel') && args.includes('--bg')) {
        world.clockMs += 2000;
        if (world.funnelRevivesOnReapply) {
          world.funnelActive = true;
          world.funnelPublicStatus = 200;
        }
        return { ok: true, code: 0, stdout: 'funnel on', stderr: '', timedOut: false };
      }

      if (command === 'bash' && args[0]?.endsWith('start.sh')) {
        assert.equal(
          opts.env?.MCP_START_TUNNEL,
          '0',
          'MCP start.sh must never implicitly open a public tunnel',
        );
        world.clockMs += 1500;
        if (world.mcpRevivesOnStart) {
          world.mcpHealthStatus = 200;
        }
        return { ok: true, code: 0, stdout: 'mcp started', stderr: '', timedOut: false };
      }

      if (command.endsWith('android-open')) {
        world.clockMs += 1000;
        if (world.companionRevivesOnRestart) {
          world.companionStatus = 200;
        }
        return { ok: true, code: 0, stdout: 'opened', stderr: '', timedOut: false };
      }

      if (command === 'sshd') {
        world.clockMs += 500;
        if (world.sshRevivesOnStart) {
          world.sshUp = true;
        }
        return { ok: true, code: 0, stdout: '', stderr: '', timedOut: false };
      }

      if (args.includes('usage')) {
        if (consumeTransient('gemini_usage')) {
          return { ok: false, code: 1, stdout: '', stderr: 'transient network error', timedOut: false };
        }
        const home = opts.env?.HOME || '/root';
        const entry = world.geminiUsageByHome[home] || {
          code: 0,
          stdout: 'Quota remaining: 80%',
        };
        return {
          ok: entry.code === 0,
          code: entry.code,
          stdout: entry.stdout || '',
          stderr: entry.stderr || '',
          timedOut: false,
        };
      }

      return { ok: true, code: 0, stdout: 'ok', stderr: '', timedOut: false };
    },
    httpRequest: async (url, opts = {}) => {
      if (url.includes('/.well-known/oauth-protected-resource')) {
        return {
          ok: world.oauthDiscoveryStatus === 200,
          status: world.oauthDiscoveryStatus,
          bodyText: '{}',
          json: {},
          error: world.oauthDiscoveryStatus === 200 ? null : 'oauth discovery down',
        };
      }

      if (url.includes('127.0.0.1:8765/health')) {
        if (consumeTransient('mcp_health')) {
          return { ok: false, status: 0, bodyText: '', json: null, error: 'timeout' };
        }
        const ok = world.mcpHealthStatus === 200;
        return {
          ok,
          status: world.mcpHealthStatus,
          bodyText: ok
            ? JSON.stringify({ ok: true, oauth_configured: world.mcpOAuthConfigured })
            : '',
          json: ok ? { ok: true, oauth_configured: world.mcpOAuthConfigured } : null,
          error: ok ? null : 'mcp unreachable',
        };
      }

      if (url.includes('.ts.net/health')) {
        if (consumeTransient('funnel_public')) {
          return { ok: false, status: 504, bodyText: 'Gateway Timeout', json: null, error: null };
        }
        const ok = world.funnelPublicStatus === 200;
        return {
          ok,
          status: world.funnelPublicStatus,
          bodyText: ok ? '{"ok":true}' : 'Bad Gateway',
          json: ok ? { ok: true } : null,
          error: null,
        };
      }

      if (url.includes('/v1/health')) {
        if (consumeTransient('companion_health')) {
          return { ok: false, status: 0, bodyText: '', json: null, error: 'ECONNRESET' };
        }
        assert.equal(
          opts.headers?.Authorization,
          `Bearer ${SYNTHETIC_COMPANION_TOKEN}`,
          'Companion probe must send Bearer token from private file',
        );
        const ok = world.companionStatus === 200;
        return {
          ok,
          status: world.companionStatus,
          bodyText: ok ? '{"ok":true}' : '',
          json: ok ? { ok: true } : null,
          error: ok ? null : 'companion unreachable',
        };
      }

      return { ok: false, status: 404, bodyText: '', json: null, error: 'not found' };
    },
    tcpBannerProbe: async () => {
      if (consumeTransient('ssh_banner')) {
        return { ok: false, banner: '', error: 'temporary timeout' };
      }
      return world.sshUp
        ? { ok: true, banner: world.sshBanner, error: null }
        : { ok: false, banner: '', error: 'ECONNREFUSED' };
    },
  };

  return { world, config, deps, stateFile, activeAccountFile };
}

test('checks all 6/6 canonical layers and suppresses notifications when steady', async () => {
  const { config, deps, world } = createHarness();

  const first = await runSelfHealCycle({ config, deps });
  assert.equal(first.denominator.healthy, 6);
  assert.equal(first.denominator.total, 6);
  assert.equal(first.denominator.label, '6/6');
  assert.deepEqual(
    first.layers.map((l) => l.id),
    [...LAYER_IDS],
  );
  assert.equal(first.materialChange, false);
  assert.equal(first.shouldNotify, false);
  assert.equal(first.escalations.length, 0);

  world.clockMs += 300_000;
  const second = await runSelfHealCycle({ config, deps });
  assert.equal(second.denominator.label, '6/6');
  assert.equal(second.materialChange, false);
  assert.equal(second.shouldNotify, false);
});

test('injected Funnel zombie is detected and revived in <10 min without Eduardo', async () => {
  const { world, config, deps } = createHarness();

  // Baseline healthy 6/6
  const baseline = await runSelfHealCycle({ config, deps });
  assert.equal(baseline.denominator.label, '6/6');

  // Inject Funnel zombie: tailscaled PID alive + socket present + MCP 8765 healthy,
  // but Funnel route lost and public HTTPS returns 502.
  world.clockMs += 300_000;
  world.funnelActive = false;
  world.funnelPublicStatus = 502;

  const healed = await runSelfHealCycle({ config, deps });
  const funnel = healed.layers.find((l) => l.id === 'tailscale_funnel');

  assert.equal(healed.denominator.label, '6/6');
  assert.equal(funnel.ok, true);
  assert.equal(funnel.autoHeal.attempted, true);
  assert.equal(funnel.autoHeal.healed, true);
  assert.equal(healed.escalations.length, 0);
  assert.equal(healed.materialChange, true);
  assert.equal(healed.shouldNotify, true);
  assert.ok(healed.elapsedMs < 600_000, 'Funnel recovery must finish well under 10 minutes');

  // Next steady tick emits no material change
  world.clockMs += 300_000;
  const steady = await runSelfHealCycle({ config, deps });
  assert.equal(steady.denominator.label, '6/6');
  assert.equal(steady.materialChange, false);
  assert.equal(steady.shouldNotify, false);
});

test('built-in Funnel zombie drill passes end-to-end', async () => {
  const drill = await runFunnelZombieDrill();
  assert.equal(drill.passed, true);
  assert.equal(drill.recoveryDenominator, '6/6');
  assert.equal(drill.escalationsCount, 0);
  assert.equal(drill.steadyTickMaterialChange, false);
  assert.ok(drill.recoveryElapsedMs < 600_000);
});

test('Funnel respects Eduardo gates (NeedsLogin and missing OAuth env) with ready cards', async () => {
  const loginCase = createHarness({ tailscaleBackendState: 'NeedsLogin' });
  const loginReport = await runSelfHealCycle({
    config: loginCase.config,
    deps: loginCase.deps,
  });
  assert.equal(loginReport.denominator.label, '5/6');
  assert.equal(loginReport.escalations.length, 1);
  assert.equal(loginReport.escalations[0].layerId, 'tailscale_funnel');
  assert.equal(loginReport.escalations[0].gateType, 'gate_login');
  assert.match(loginReport.escalations[0].exactActionForEduardo, /login\.sh/u);

  const secretCase = createHarness({
    funnelActive: false,
    mcpEnvPresent: false,
  });
  const secretReport = await runSelfHealCycle({
    config: secretCase.config,
    deps: secretCase.deps,
  });
  const funnelCard = secretReport.escalations.find(
    (c) => c.layerId === 'tailscale_funnel',
  );
  assert.ok(funnelCard);
  assert.equal(funnelCard.gateType, 'gate_secret');
  assert.equal(
    secretCase.world.execLog.some((e) => e.args.includes('--https=443')),
    false,
    'Funnel must never be exposed publicly when OAuth env is absent',
  );
});

test('MCP Termux 8765 auto-revives via start.sh and escalates if env file is missing', async () => {
  const { config, deps } = createHarness({ mcpHealthStatus: 0 });
  const report = await runSelfHealCycle({ config, deps });
  const mcp = report.layers.find((l) => l.id === 'mcp_termux_8765');

  assert.equal(report.denominator.label, '6/6');
  assert.equal(mcp.autoHeal.healed, true);
  assert.equal(report.materialChange, true);

  const missingEnv = createHarness({
    mcpHealthStatus: 0,
    mcpEnvPresent: false,
  });
  const blocked = await runSelfHealCycle({
    config: missingEnv.config,
    deps: missingEnv.deps,
  });
  const mcpCard = blocked.escalations.find((c) => c.layerId === 'mcp_termux_8765');
  assert.ok(mcpCard);
  assert.equal(mcpCard.gateType, 'gate_secret');
});

test('Companion 18765 auto-revives, escalates on 401, and never leaks bearer token', async () => {
  const { world, config, deps, stateFile } = createHarness({
    companionStatus: 0,
  });
  const recovered = await runSelfHealCycle({ config, deps });
  const comp = recovered.layers.find((l) => l.id === 'companion_18765');
  assert.equal(recovered.denominator.label, '6/6');
  assert.equal(comp.autoHeal.healed, true);

  const serializedReport = JSON.stringify(recovered);
  const persistedState = world.files.get(stateFile) || '';
  assert.equal(serializedReport.includes(SYNTHETIC_COMPANION_TOKEN), false);
  assert.equal(persistedState.includes(SYNTHETIC_COMPANION_TOKEN), false);

  const authFail = createHarness({ companionStatus: 401 });
  const authReport = await runSelfHealCycle({
    config: authFail.config,
    deps: authFail.deps,
  });
  const card = authReport.escalations.find((c) => c.layerId === 'companion_18765');
  assert.ok(card);
  assert.equal(card.gateType, 'gate_secret');
  assert.equal(
    JSON.stringify(authReport).includes(SYNTHETIC_COMPANION_TOKEN),
    false,
  );
});

test('SSH 8022 detects missing banner and revives sshd automatically', async () => {
  const { config, deps } = createHarness({ sshUp: false });
  const report = await runSelfHealCycle({ config, deps });
  const ssh = report.layers.find((l) => l.id === 'ssh_8022');

  assert.equal(report.denominator.label, '6/6');
  assert.equal(ssh.ok, true);
  assert.equal(ssh.autoHeal.healed, true);
  assert.equal(report.materialChange, true);
});

test('Gemini quota auto-fails over to healthy account and escalates when 0/N remain', async () => {
  const failoverCase = createHarness({
    geminiUsageByHome: {
      '/root': { code: 0, stdout: 'Quota exceeded (0% remaining)' },
      '/root/home-marques': { code: 0, stdout: 'Quota remaining: 76%' },
    },
  });
  const failoverReport = await runSelfHealCycle({
    config: failoverCase.config,
    deps: failoverCase.deps,
  });
  const quota = failoverReport.layers.find((l) => l.id === 'gemini_quota');
  assert.equal(failoverReport.denominator.label, '6/6');
  assert.equal(quota.autoHeal.healed, true);
  assert.deepEqual(quota.autoHeal.failover, {
    from: 'autamedica',
    to: 'marques',
  });
  const pointer = JSON.parse(
    failoverCase.world.files.get(failoverCase.activeAccountFile),
  );
  assert.equal(pointer.activeAccount, 'marques');

  const allExhausted = createHarness({
    geminiUsageByHome: {
      '/root': { code: 0, stdout: 'Quota exhausted 0% remaining' },
      '/root/home-marques': { code: 0, stdout: '429 rate limit reached' },
    },
  });
  const exhaustedReport = await runSelfHealCycle({
    config: allExhausted.config,
    deps: allExhausted.deps,
  });
  const card = exhaustedReport.escalations.find((c) => c.layerId === 'gemini_quota');
  assert.ok(card);
  assert.equal(card.gateType, 'quota_exhausted');
});

test('Gemini web login fails over on partial expiry and escalates when all accounts expired', async () => {
  const partialCase = createHarness({
    geminiUsageByHome: {
      '/root': { code: 1, stdout: '401 Not logged in - session expired' },
      '/root/home-marques': { code: 0, stdout: 'Quota remaining: 64%' },
    },
  });
  const partialReport = await runSelfHealCycle({
    config: partialCase.config,
    deps: partialCase.deps,
  });
  assert.equal(partialReport.denominator.label, '6/6');
  assert.equal(partialReport.escalations.length, 0);

  // Also verify isolated gemini_web_login failover branch directly
  const isolatedLogin = createHarness({
    geminiUsageByHome: {
      '/root': { code: 1, stdout: '401 Not logged in - session expired' },
      '/root/home-marques': { code: 0, stdout: 'Quota remaining: 64%' },
    },
  });
  const isolatedReport = await runSelfHealCycle({
    config: isolatedLogin.config,
    deps: isolatedLogin.deps,
    onlyLayers: ['gemini_web_login'],
  });
  assert.equal(isolatedReport.denominator.label, '1/1');
  assert.equal(isolatedReport.layers[0].autoHeal.healed, true);
  assert.deepEqual(isolatedReport.layers[0].autoHeal.failover, {
    from: 'autamedica',
    to: 'marques',
  });

  const allExpired = createHarness({
    geminiUsageByHome: {
      '/root': { code: 1, stdout: 'Login required: oauth token expired' },
      '/root/home-marques': { code: 1, stdout: 'Please log in (401)' },
    },
  });
  const expiredReport = await runSelfHealCycle({
    config: allExpired.config,
    deps: allExpired.deps,
  });
  const loginCard = expiredReport.escalations.find(
    (c) => c.layerId === 'gemini_web_login',
  );
  assert.ok(loginCard);
  assert.equal(loginCard.gateType, 'gate_login');
  assert.match(loginCard.exactActionForEduardo, /agy-login-watcher\.sh/u);
});

test('achieves 0 false positives across 24h (288 x 5-min ticks) with transient blips', async () => {
  const { world, config, deps } = createHarness();
  let materialNotifications = 0;

  // Inject single-sample transient blips spread across 24h on different layers
  const blipSchedule = new Map([
    [12, 'funnel_public'],
    [47, 'mcp_health'],
    [95, 'companion_health'],
    [144, 'ssh_banner'],
    [201, 'tailscale_status'],
    [255, 'gemini_usage'],
  ]);

  for (let tick = 0; tick < 288; tick += 1) {
    const faultKey = blipSchedule.get(tick);
    if (faultKey) {
      // One failed Companion probe must cover both the primary and fallback URLs.
      world.transientFaults.set(faultKey, faultKey === 'companion_health' ? 2 : 1);
    }

    const report = await runSelfHealCycle({ config, deps });
    assert.equal(report.denominator.label, '6/6', `Tick ${tick} must remain 6/6`);
    assert.equal(report.escalations.length, 0, `Tick ${tick} must have 0 false escalations`);
    if (report.shouldNotify) {
      materialNotifications += 1;
    }

    world.clockMs += 300_000;
  }

  assert.equal(materialNotifications, 0, '0 spurious notifications in 24h');

  const finalState = JSON.parse(
    world.files.get('/tmp/test-agent-self-heal-state.json'),
  );
  assert.equal(finalState.metrics24h.confirmedRecoveries, 0);
  assert.equal(finalState.metrics24h.confirmedEscalations, 0);
  assert.ok(
    finalState.metrics24h.transientBlipsAbsorbed >= blipSchedule.size,
    'Transient blips must be absorbed by confirmation re-probe',
  );
});

test('material-change-only reporting avoids duplicate escalation spam and notifies on resolution', async () => {
  const { world, config, deps } = createHarness({
    companionStatus: 0,
    companionRevivesOnRestart: false,
  });

  // Tick 1: failure cannot heal -> escalated -> materialChange=true
  const t1 = await runSelfHealCycle({ config, deps });
  assert.equal(t1.denominator.label, '5/6');
  assert.equal(t1.materialChange, true);
  assert.equal(t1.shouldNotify, true);

  // Tick 2 (same escalation still open) -> materialChange=false (no spam!)
  world.clockMs += 300_000;
  const t2 = await runSelfHealCycle({ config, deps });
  assert.equal(t2.denominator.label, '5/6');
  assert.equal(t2.escalations.length, 1);
  assert.equal(t2.materialChange, false);
  assert.equal(t2.shouldNotify, false);

  // Tick 3: Companion comes back healthy -> resolved -> materialChange=true
  world.clockMs += 300_000;
  world.companionStatus = 200;
  const t3 = await runSelfHealCycle({ config, deps });
  assert.equal(t3.denominator.label, '6/6');
  assert.equal(t3.escalations.length, 0);
  assert.equal(t3.materialChange, true);
  assert.equal(t3.shouldNotify, true);
  assert.ok(t3.changes.some((c) => c.kind === 'resolved'));
});

test('enforces hourly auto-heal storm cap (max 3 attempts per hour)', async () => {
  const { world, config, deps } = createHarness({
    sshUp: false,
    sshRevivesOnStart: false,
  });

  for (let i = 0; i < 3; i += 1) {
    const r = await runSelfHealCycle({ config, deps });
    const ssh = r.layers.find((l) => l.id === 'ssh_8022');
    assert.equal(ssh.autoHeal.attempted, true);
    world.clockMs += 301_000;
  }

  // 4th attempt within the same hour must NOT execute sshd again; escalates with hourly cap
  const execCountBefore = world.execLog.filter((e) => e.command === 'sshd').length;
  const capped = await runSelfHealCycle({ config, deps });
  const execCountAfter = world.execLog.filter((e) => e.command === 'sshd').length;
  const ssh = capped.layers.find((l) => l.id === 'ssh_8022');

  assert.equal(execCountAfter, execCountBefore);
  assert.equal(ssh.autoHeal.attempted, false);
  assert.equal(ssh.autoHeal.reason, 'hourly_cap');
  assert.equal(ssh.escalation.gateType, 'auto_heal_exhausted');
});

test('parsers and secret redaction protect logs and markdown digests', () => {
  const envMeta = parseMcpEnvMetadata(
    [
      'MCP_PUBLIC_URL=https://node1.tail.ts.net/',
      'MCP_OWNER_PASSWORD_HASH=sha256:abc',
      'MCP_SIGNING_SECRET=0123456789abcdef0123456789abcdef',
    ].join('\n'),
  );
  assert.equal(envMeta.publicUrl, 'https://node1.tail.ts.net');
  assert.equal(envMeta.hasValidTsNetUrl, true);
  assert.equal(envMeta.hasOwnerPasswordHash, true);
  assert.equal(envMeta.hasSigningSecret, true);
  assert.equal(Object.hasOwn(envMeta, 'signingSecret'), false);

  assert.equal(
    parseTailscaleFunnelActive(
      'https://node1.tail.ts.net (Funnel on)\n|-- / proxy http://127.0.0.1:8765',
    ),
    true,
  );
  assert.equal(parseTailscaleFunnelActive('No serve config'), false);

  assert.equal(parseGeminiUsageOutput('Quota remaining: 42%').remainingPercent, 42);
  assert.equal(parseGeminiUsageOutput('Used: 95%').remainingPercent, 5);
  assert.equal(parseGeminiUsageOutput('401 unauthenticated').state, 'auth_required');
  assert.equal(parseGeminiUsageOutput('429 quota exceeded').state, 'exhausted');

  // Construct synthetic secret-shaped fixtures dynamically so static diff scanners stay clean
  const fakeJwt = ['eyJ', 'hbGciOiJIUzI1NiJ9', '.', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', '.', 'signature1234567890'].join('');
  const fakePrefixed = ['sbp', '1234567890abcdefghij12345'].join('_');
  const fakeLive = ['sk', 'live', 'abcdef1234567890'].join('_');
  const scrubbed = redactSecrets(
    `Authorization: Bearer ${SYNTHETIC_COMPANION_TOKEN} jwt=${fakeJwt} p=${fakePrefixed} k=${fakeLive}`,
  );
  assert.equal(scrubbed.includes(SYNTHETIC_COMPANION_TOKEN), false);
  assert.equal(scrubbed.includes(fakeJwt), false);
  assert.equal(scrubbed.includes(fakePrefixed), false);
  assert.equal(scrubbed.includes(fakeLive), false);

  const md = formatMaterialReportMarkdown({
    timestamp: '2026-12-31T00:05:00.000Z',
    denominator: { healthy: 5, total: 6, label: '5/6' },
    changes: [{ layerLabel: 'SSH 8022', summary: 'autorreparada' }],
    escalations: [],
  });
  assert.match(md, /\[Motor Agentes N1\] Estado 5\/6/u);
});
