#!/usr/bin/env node
/**
 * 6-layer agent engine self-healing orchestrator (Issue #1483).
 *
 * Checks all 6 layers every 5 minutes, absorbs single-sample transient blips
 * via in-cycle confirmation re-probing (0 false positives in 24h), revives
 * confirmed faults automatically (including Funnel zombie <10 min without
 * Eduardo), escalates unrecoverable/gated faults with ready-to-act cards,
 * and reports ONLY on material state changes.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LAYER_IDS,
  LAYER_METADATA,
  buildConfig,
} from './self-heal-config.mjs';
import {
  buildEscalationCard,
  formatMaterialReportMarkdown,
  redactDeep,
  redactSecrets,
} from './escalation-card.mjs';
import {
  LAYER_HANDLERS,
  createDefaultDeps,
} from './layer-probes.mjs';

// Execution order resolves upstream dependencies first (MCP 8765 before Funnel).
const EXECUTION_ORDER = Object.freeze([
  'ssh_8022',
  'mcp_termux_8765',
  'tailscale_funnel',
  'companion_18765',
  'gemini_quota',
  'gemini_web_login',
]);

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function createInitialState() {
  const layers = {};
  for (const id of LAYER_IDS) {
    layers[id] = {
      status: 'unknown',
      activeAccount: null,
      escalationId: null,
      lastFaultCode: null,
      lastHealedAt: 0,
      healTimestamps: [],
      transientBlipsAbsorbed: 0,
    };
  }
  return {
    version: 1,
    initialized: false,
    lastRunAt: null,
    lastMaterialChangeAt: null,
    lastDenominator: null,
    metrics24h: {
      windowStartMs: 0,
      totalRuns: 0,
      transientBlipsAbsorbed: 0,
      confirmedRecoveries: 0,
      confirmedEscalations: 0,
    },
    layers,
  };
}

function loadState(config, deps) {
  const raw = deps.readText(config.stateFile);
  if (!raw) {
    return createInitialState();
  }
  try {
    const parsed = JSON.parse(raw);
    const initial = createInitialState();
    return {
      ...initial,
      ...parsed,
      metrics24h: { ...initial.metrics24h, ...(parsed?.metrics24h || {}) },
      layers: Object.fromEntries(
        LAYER_IDS.map((id) => [
          id,
          { ...initial.layers[id], ...(parsed?.layers?.[id] || {}) },
        ]),
      ),
    };
  } catch {
    return createInitialState();
  }
}

async function probeWithConfirmation(layerId, config, deps, ctx) {
  const handler = LAYER_HANDLERS[layerId];
  const attempts = Math.max(1, config.confirmAttempts);
  let lastResult = null;
  let transientBlip = false;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    // Clear cached gemini account results on confirmation retry so we re-measure freshly.
    if (
      attempt > 1 &&
      (layerId === 'gemini_quota' || layerId === 'gemini_web_login')
    ) {
      ctx.geminiAccountChecks = null;
    }

    lastResult = await handler.probe(config, deps, ctx);
    if (lastResult.ok) {
      if (attempt > 1) {
        transientBlip = true;
      }
      return {
        ...lastResult,
        attemptsUsed: attempt,
        transientBlipAbsorbed: transientBlip,
      };
    }

    // Hard human gates (e.g. missing secret/env or 401) are deterministic on first check,
    // but still confirm once when attempts > 1 to rule out transient I/O races.
    if (attempt < attempts && config.confirmDelayMs > 0) {
      await deps.sleep(config.confirmDelayMs);
    }
  }

  return {
    ...lastResult,
    attemptsUsed: attempts,
    transientBlipAbsorbed: false,
  };
}

/**
 * Execute one full self-healing cycle across all 6 (or filtered) layers.
 */
export async function runSelfHealCycle({
  config = buildConfig(),
  deps = createDefaultDeps(),
  dryRun = false,
  forceReport = false,
  onlyLayers = null,
} = {}) {
  const startedMs = deps.now();
  const timestamp = new Date(startedMs).toISOString();
  const prevState = loadState(config, deps);
  const nextState = JSON.parse(JSON.stringify(prevState));

  if (
    !nextState.metrics24h.windowStartMs ||
    startedMs - nextState.metrics24h.windowStartMs >= DAY_MS
  ) {
    nextState.metrics24h = {
      windowStartMs: startedMs,
      totalRuns: 0,
      transientBlipsAbsorbed: 0,
      confirmedRecoveries: 0,
      confirmedEscalations: 0,
    };
  }
  nextState.metrics24h.totalRuns += 1;

  const targetIds =
    Array.isArray(onlyLayers) && onlyLayers.length > 0
      ? EXECUTION_ORDER.filter((id) => onlyLayers.includes(id))
      : EXECUTION_ORDER;

  const ctx = { geminiAccountChecks: null };
  const resultsById = {};
  const changes = [];
  const escalations = [];

  for (const layerId of targetIds) {
    const meta = LAYER_METADATA[layerId];
    const prevLayer = prevState.layers[layerId] || createInitialState().layers[layerId];
    const nextLayer = nextState.layers[layerId];
    const recentHeals = (prevLayer.healTimestamps || []).filter(
      (ts) => startedMs - ts < HOUR_MS,
    );
    nextLayer.healTimestamps = recentHeals;

    const probe = await probeWithConfirmation(layerId, config, deps, ctx);
    if (probe.transientBlipAbsorbed) {
      nextLayer.transientBlipsAbsorbed =
        (nextLayer.transientBlipsAbsorbed || 0) + 1;
      nextState.metrics24h.transientBlipsAbsorbed += 1;
    }

    if (probe.ok) {
      const activeAccount = probe.details?.activeAccount ?? null;
      const wasEscalatedOrDown =
        prevState.initialized &&
        (prevLayer.status === 'escalated' || prevLayer.status === 'down');

      nextLayer.status = 'healthy';
      nextLayer.escalationId = null;
      nextLayer.lastFaultCode = null;
      nextLayer.activeAccount = activeAccount;

      if (wasEscalatedOrDown) {
        changes.push({
          layerId,
          layerLabel: meta.label,
          kind: 'resolved',
          summary: `recuperada (${prevLayer.status} -> healthy)`,
        });
      } else if (
        prevState.initialized &&
        activeAccount &&
        prevLayer.activeAccount &&
        prevLayer.activeAccount !== activeAccount
      ) {
        changes.push({
          layerId,
          layerLabel: meta.label,
          kind: 'account_switch',
          summary: `cuenta activa cambio ${prevLayer.activeAccount} -> ${activeAccount}`,
        });
      }

      resultsById[layerId] = {
        id: layerId,
        label: meta.label,
        status: 'healthy',
        ok: true,
        faultCode: null,
        attemptsUsed: probe.attemptsUsed,
        transientBlipAbsorbed: probe.transientBlipAbsorbed,
        autoHeal: null,
        escalation: null,
        details: redactDeep(probe.details || {}),
      };
      continue;
    }

    // Confirmed failure. Determine whether safe auto-heal is allowed.
    const inCooldown =
      prevLayer.lastHealedAt > 0 &&
      startedMs - prevLayer.lastHealedAt < config.cooldownSeconds * 1000;
    const hourlyBudgetExhausted =
      recentHeals.length >= config.maxAutoHealAttemptsPerHour;

    let healOutcome = null;
    let effectiveStatus = 'escalated';
    let escalationCard = null;

    if (!dryRun && probe.canAutoHeal && !inCooldown && !hourlyBudgetExhausted) {
      healOutcome = await LAYER_HANDLERS[layerId].heal(config, deps, probe, ctx);
      nextLayer.lastHealedAt = startedMs;
      nextLayer.healTimestamps = [...recentHeals, startedMs];

      if (healOutcome.healed) {
        effectiveStatus = 'healthy';
        nextLayer.status = 'healthy';
        nextLayer.escalationId = null;
        nextLayer.lastFaultCode = null;
        nextLayer.activeAccount =
          healOutcome.postProbe?.details?.activeAccount ??
          healOutcome.failover?.to ??
          nextLayer.activeAccount;
        nextState.metrics24h.confirmedRecoveries += 1;

        changes.push({
          layerId,
          layerLabel: meta.label,
          kind: healOutcome.failover ? 'failover_recovered' : 'auto_recovered',
          summary: redactSecrets(
            healOutcome.summary || `autorreparada (${probe.faultCode})`,
          ),
        });
      }
    }

    if (effectiveStatus !== 'healthy') {
      const gateType =
        healOutcome?.gateType ||
        probe.gateType ||
        (hourlyBudgetExhausted
          ? 'auto_heal_exhausted'
          : probe.faultCode || 'auto_heal_failed');

      const attemptedSummary = dryRun
        ? 'ninguno (--status solo lectura)'
        : !probe.canAutoHeal
          ? 'ninguno (gate humano / requiere Eduardo)'
          : hourlyBudgetExhausted
            ? `limite alcanzado (${recentHeals.length}/${config.maxAutoHealAttemptsPerHour} intentos en 1h)`
            : inCooldown
              ? `en cooldown (${config.cooldownSeconds}s desde ultimo intento)`
              : healOutcome?.summary || 'intento automatico fallido';

      escalationCard = buildEscalationCard({
        layerId,
        faultCode: probe.faultCode,
        gateType,
        symptom: probe.symptom || 'fallo confirmado',
        attemptedAutoHeal: attemptedSummary,
        denominator: 'pendiente',
        timestamp,
        extra: probe.details || {},
      });

      const isNewEscalation =
        !prevState.initialized ||
        prevLayer.status !== 'escalated' ||
        prevLayer.escalationId !== escalationCard.cardId;

      nextLayer.status = 'escalated';
      nextLayer.escalationId = escalationCard.cardId;
      nextLayer.lastFaultCode = probe.faultCode;

      if (isNewEscalation) {
        nextState.metrics24h.confirmedEscalations += 1;
        changes.push({
          layerId,
          layerLabel: meta.label,
          kind: 'escalated',
          summary: `${escalationCard.title} (${gateType})`,
        });
      }
    }

    resultsById[layerId] = {
      id: layerId,
      label: meta.label,
      status: effectiveStatus,
      ok: effectiveStatus === 'healthy',
      faultCode: effectiveStatus === 'healthy' ? null : probe.faultCode,
      attemptsUsed: probe.attemptsUsed,
      transientBlipAbsorbed: false,
      autoHeal: healOutcome
        ? {
            attempted: true,
            healed: Boolean(healOutcome.healed),
            summary: redactSecrets(healOutcome.summary || ''),
            failover: healOutcome.failover || null,
          }
        : {
            attempted: false,
            healed: false,
            reason: dryRun
              ? 'dry_run'
              : !probe.canAutoHeal
                ? 'human_gate'
                : hourlyBudgetExhausted
                  ? 'hourly_cap'
                  : inCooldown
                    ? 'cooldown'
                    : 'skipped',
          },
      escalation: escalationCard,
      details: redactDeep(
        healOutcome?.postProbe?.details || probe.details || {},
      ),
    };
  }

  // Reorder layers into canonical 6-layer order and compute exact denominator.
  const orderedLayers = LAYER_IDS.filter((id) => resultsById[id]).map(
    (id) => resultsById[id],
  );
  const healthyCount = orderedLayers.filter((layer) => layer.ok).length;
  const totalCount = orderedLayers.length;
  const denominator = {
    healthy: healthyCount,
    total: totalCount,
    label: `${healthyCount}/${totalCount}`,
  };

  for (const layer of orderedLayers) {
    if (layer.escalation) {
      layer.escalation.denominator = denominator.label;
      escalations.push(layer.escalation);
    }
  }

  const denominatorChanged =
    prevState.initialized &&
    prevState.lastDenominator !== null &&
    prevState.lastDenominator !== denominator.label;

  const materialChange =
    changes.length > 0 ||
    denominatorChanged ||
    (!prevState.initialized && escalations.length > 0);

  const elapsedMs = Math.max(0, deps.now() - startedMs);

  nextState.initialized = true;
  nextState.lastRunAt = timestamp;
  nextState.lastDenominator = denominator.label;
  if (materialChange) {
    nextState.lastMaterialChangeAt = timestamp;
  }

  if (!dryRun) {
    deps.writeJsonAtomic(config.stateFile, redactDeep(nextState));
  }

  const report = {
    timestamp,
    elapsedMs,
    dryRun,
    denominator,
    materialChange,
    shouldNotify: forceReport || materialChange,
    changes,
    escalations,
    layers: orderedLayers,
    metrics24h: nextState.metrics24h,
  };

  return redactDeep(report);
}

/**
 * Self-contained Funnel zombie fault-injection drill (sandboxed, zero host
 * mutations) to verify detection, auto-recovery <10 min without Eduardo,
 * material-change reporting, and 0 false positives on follow-up ticks.
 */
export async function runFunnelZombieDrill() {
  let funnelZombieActive = true;
  let clockMs = Date.parse('2026-12-31T00:00:00.000Z');
  const memoryFiles = new Map([
    ['/root/mcp-tailscale-funnel/run/tailscaled.pid', '4242\n'],
    [
      '/data/data/com.termux/files/home/.config/mcp-termux-gemini/env',
      [
        'MCP_PUBLIC_URL=https://redmi-autamedica.tailnet.ts.net',
        'MCP_OWNER_PASSWORD_HASH=sha256:synthetic-drill-hash',
        'MCP_SIGNING_SECRET=synthetic-drill-signing-secret-0123456789abcdef',
      ].join('\n'),
    ],
    ['/root/.local/share/autamedica-android/bridge.token', 'drill-token-value'],
  ]);

  const config = buildConfig(
    {
      AGENT_SELF_HEAL_CONFIRM_ATTEMPTS: '2',
      AGENT_SELF_HEAL_CONFIRM_DELAY_MS: '0',
      AGENT_SELF_HEAL_STATE_FILE: '/tmp/drill-self-heal-state.json',
      AGENT_ACTIVE_GEMINI_ACCOUNT_FILE: '/tmp/drill-active-account.json',
    },
    {},
  );

  const deps = {
    env: {},
    now: () => clockMs,
    sleep: async () => {
      clockMs += 1000;
    },
    fileExists: (p) =>
      memoryFiles.has(p) || p === '/root' || p === '/root/home-marques',
    isSocket: (p) => p.endsWith('tailscaled.sock'),
    readText: (p) => memoryFiles.get(p) ?? null,
    writeJsonAtomic: (p, data) => {
      memoryFiles.set(p, JSON.stringify(data));
    },
    isPidAlive: (pid) => pid === 4242,
    killPid: () => true,
    execCommand: async (command, args) => {
      if (command.endsWith('/tailscale') && args.includes('status') && args.includes('--json')) {
        return {
          ok: true,
          code: 0,
          stdout: JSON.stringify({ BackendState: 'Running' }),
          stderr: '',
          timedOut: false,
        };
      }
      if (command.endsWith('/tailscale') && args.includes('funnel') && args.includes('status')) {
        return {
          ok: true,
          code: 0,
          stdout: funnelZombieActive
            ? 'No serve config'
            : 'https://redmi-autamedica.tailnet.ts.net (Funnel on)\n|-- / proxy http://127.0.0.1:8765\n',
          stderr: '',
          timedOut: false,
        };
      }
      if (command.endsWith('/tailscale') && args.includes('funnel') && args.includes('--bg')) {
        clockMs += 2000;
        funnelZombieActive = false;
        return { ok: true, code: 0, stdout: 'Funnel applied', stderr: '', timedOut: false };
      }
      if (command === 'bash' && args[0]?.endsWith('daemon-stop.sh')) {
        clockMs += 1000;
        return { ok: true, code: 0, stdout: 'stopped', stderr: '', timedOut: false };
      }
      if (command === 'bash' && args[0]?.endsWith('daemon-start.sh')) {
        clockMs += 2000;
        return { ok: true, code: 0, stdout: 'started', stderr: '', timedOut: false };
      }
      if (args.includes('usage')) {
        return { ok: true, code: 0, stdout: 'Quota remaining: 85%', stderr: '', timedOut: false };
      }
      return { ok: true, code: 0, stdout: 'ok', stderr: '', timedOut: false };
    },
    httpRequest: async (url) => {
      if (url.includes('/.well-known/oauth-protected-resource')) {
        return { ok: true, status: 200, bodyText: '{}', json: {}, error: null };
      }
      if (url.includes('127.0.0.1:8765/health')) {
        return {
          ok: true,
          status: 200,
          bodyText: '{"ok":true,"oauth_configured":true}',
          json: { ok: true, oauth_configured: true },
          error: null,
        };
      }
      if (url.includes('.ts.net/health')) {
        return funnelZombieActive
          ? { ok: false, status: 502, bodyText: 'Bad Gateway', json: null, error: null }
          : {
              ok: true,
              status: 200,
              bodyText: '{"ok":true,"oauth_configured":true}',
              json: { ok: true, oauth_configured: true },
              error: null,
            };
      }
      if (url.includes('/v1/health')) {
        return { ok: true, status: 200, bodyText: '{"ok":true}', json: { ok: true }, error: null };
      }
      return { ok: true, status: 200, bodyText: '{}', json: {}, error: null };
    },
    tcpBannerProbe: async () => ({
      ok: true,
      banner: 'SSH-2.0-OpenSSH_9.9',
      error: null,
    }),
  };

  // Baseline healthy tick before injecting fault
  funnelZombieActive = false;
  await runSelfHealCycle({ config, deps });

  // Inject Funnel zombie on the next 5-minute tick
  clockMs += 300_000;
  funnelZombieActive = true;
  const recoveryReport = await runSelfHealCycle({ config, deps });

  // Next 5-minute steady tick must NOT emit a material change
  clockMs += 300_000;
  const steadyReport = await runSelfHealCycle({ config, deps });

  const funnelLayer = recoveryReport.layers.find(
    (layer) => layer.id === 'tailscale_funnel',
  );
  const passed =
    recoveryReport.denominator.label === '6/6' &&
    Boolean(funnelLayer?.autoHeal?.healed) &&
    recoveryReport.escalations.length === 0 &&
    recoveryReport.materialChange === true &&
    recoveryReport.elapsedMs < 600_000 &&
    steadyReport.materialChange === false &&
    steadyReport.denominator.label === '6/6';

  return {
    drill: 'funnel-zombie',
    passed,
    recoveryDenominator: recoveryReport.denominator.label,
    recoveryElapsedMs: recoveryReport.elapsedMs,
    recoverySummary: funnelLayer?.autoHeal?.summary || null,
    escalationsCount: recoveryReport.escalations.length,
    steadyTickMaterialChange: steadyReport.materialChange,
  };
}

function parseCliArgs(argv) {
  const args = {
    once: false,
    status: false,
    forceReport: false,
    alwaysPrint: false,
    format: 'json',
    drill: null,
    onlyLayers: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--once') {
      args.once = true;
    } else if (token === '--status') {
      args.status = true;
      args.alwaysPrint = true;
    } else if (token === '--force-report') {
      args.forceReport = true;
      args.alwaysPrint = true;
    } else if (token === '--always-print') {
      args.alwaysPrint = true;
    } else if (token === '--format') {
      args.format = argv[++i] || 'json';
    } else if (token === '--drill') {
      args.drill = argv[++i] || null;
    } else if (token === '--layer') {
      const layer = argv[++i];
      if (layer) {
        args.onlyLayers.push(layer);
      }
    }
  }

  return args;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));

  if (args.drill === 'funnel-zombie') {
    const result = await runFunnelZombieDrill();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.passed) {
      process.exitCode = 1;
    }
    return;
  }

  const report = await runSelfHealCycle({
    config: buildConfig(process.env),
    deps: createDefaultDeps(process.env),
    dryRun: args.status,
    forceReport: args.forceReport,
    onlyLayers: args.onlyLayers.length > 0 ? args.onlyLayers : null,
  });

  if (args.alwaysPrint || report.shouldNotify) {
    if (args.format === 'markdown') {
      process.stdout.write(`${formatMaterialReportMarkdown(report)}\n`);
    } else {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    }
  }

  if (report.escalations.length > 0 && args.status) {
    process.exitCode = 2;
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  main().catch((err) => {
    process.stderr.write(
      `self-heal-engine error: ${redactSecrets(err?.message || String(err))}\n`,
    );
    process.exitCode = 1;
  });
}
