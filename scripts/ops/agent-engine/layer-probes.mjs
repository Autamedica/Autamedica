/**
 * Health probes and safe self-healing actions for all 6 canonical layers:
 * 1. tailscale_funnel
 * 2. mcp_termux_8765
 * 3. companion_18765
 * 4. ssh_8022
 * 5. gemini_quota
 * 6. gemini_web_login
 *
 * Every I/O dependency is injectable for deterministic CI testing without
 * touching live host processes or credentials.
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { redactSecrets } from './escalation-card.mjs';

export function createDefaultDeps(env = process.env) {
  return {
    env,
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    fileExists: (filePath) => {
      try {
        return fs.existsSync(filePath);
      } catch {
        return false;
      }
    },
    isSocket: (filePath) => {
      try {
        return fs.statSync(filePath).isSocket();
      } catch {
        return false;
      }
    },
    readText: (filePath) => {
      try {
        return fs.readFileSync(filePath, 'utf8');
      } catch {
        return null;
      }
    },
    writeJsonAtomic: (filePath, data, mode = 0o600) => {
      const dir = path.dirname(filePath);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, {
        encoding: 'utf8',
        mode,
      });
      try {
        fs.chmodSync(tmp, mode);
      } catch {
        // Filesystems without POSIX chmod support keep default permissions.
      }
      fs.renameSync(tmp, filePath);
    },
    isPidAlive: (pid) => {
      if (!Number.isInteger(pid) || pid <= 1) {
        return false;
      }
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    },
    killPid: (pid, signal = 'SIGTERM') => {
      if (!Number.isInteger(pid) || pid <= 1) {
        return false;
      }
      try {
        process.kill(pid, signal);
        return true;
      } catch {
        return false;
      }
    },
    execCommand: (command, args = [], opts = {}) =>
      new Promise((resolve) => {
        const timeoutMs = opts.timeoutMs ?? 10000;
        execFile(
          command,
          args,
          {
            env: opts.env || env,
            timeout: timeoutMs,
            maxBuffer: 512 * 1024,
          },
          (error, stdout, stderr) => {
            if (!error) {
              resolve({
                ok: true,
                code: 0,
                stdout: String(stdout || ''),
                stderr: String(stderr || ''),
                timedOut: false,
              });
              return;
            }
            resolve({
              ok: false,
              code: typeof error.code === 'number' ? error.code : 1,
              stdout: String(stdout || ''),
              stderr: String(stderr || error.message || ''),
              timedOut: Boolean(error.killed),
            });
          },
        );
      }),
    httpRequest: async (url, opts = {}) => {
      const timeoutMs = opts.timeoutMs ?? 5000;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          method: opts.method || 'GET',
          headers: opts.headers || {},
          redirect: 'manual',
          signal: controller.signal,
        });
        const bodyText = await response.text();
        let json = null;
        try {
          json = JSON.parse(bodyText);
        } catch {
          json = null;
        }
        return {
          ok: response.ok,
          status: response.status,
          bodyText,
          json,
          error: null,
        };
      } catch (err) {
        return {
          ok: false,
          status: 0,
          bodyText: '',
          json: null,
          error: redactSecrets(err?.message || String(err)),
        };
      } finally {
        clearTimeout(timer);
      }
    },
    tcpBannerProbe: (host, port, timeoutMs = 5000) =>
      new Promise((resolve) => {
        let settled = false;
        const finish = (result) => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timer);
          socket.destroy();
          resolve(result);
        };
        const socket = net.createConnection({ host, port });
        const timer = setTimeout(() => {
          finish({ ok: false, banner: '', error: `timeout after ${timeoutMs}ms` });
        }, timeoutMs);
        socket.setEncoding('utf8');
        socket.once('data', (chunk) => {
          finish({ ok: true, banner: String(chunk).trim(), error: null });
        });
        socket.once('error', (err) => {
          finish({ ok: false, banner: '', error: err?.message || String(err) });
        });
        socket.once('end', () => {
          finish({ ok: false, banner: '', error: 'connection closed before banner' });
        });
      }),
  };
}

/**
 * Extract ONLY non-secret metadata from MCP env file.
 * Secret values are never parsed or returned.
 */
export function parseMcpEnvMetadata(content) {
  if (!content || typeof content !== 'string') {
    return {
      exists: false,
      publicUrl: null,
      hasValidTsNetUrl: false,
      hasOwnerPasswordHash: false,
      hasSigningSecret: false,
    };
  }
  const lines = content.split(/\r?\n/u);
  let publicUrl = null;
  let hasOwnerPasswordHash = false;
  let hasSigningSecret = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    if (line.startsWith('MCP_PUBLIC_URL=')) {
      const candidate = line
        .slice('MCP_PUBLIC_URL='.length)
        .trim()
        .replace(/^['"]|['"]$/gu, '');
      if (candidate) {
        publicUrl = candidate.replace(/\/+$/u, '');
      }
    } else if (/^MCP_OWNER_PASSWORD_HASH=.+/u.test(line)) {
      hasOwnerPasswordHash = true;
    } else if (/^MCP_SIGNING_SECRET=.{32,}/u.test(line)) {
      hasSigningSecret = true;
    }
  }

  const hasValidTsNetUrl =
    typeof publicUrl === 'string' &&
    /^https:\/\/[a-z0-9.-]+\.ts\.net$/iu.test(publicUrl);

  return {
    exists: true,
    publicUrl,
    hasValidTsNetUrl,
    hasOwnerPasswordHash,
    hasSigningSecret,
  };
}

/**
 * Verify that `tailscale funnel status` shows Funnel active and proxying
 * HTTPS traffic to the local MCP target port.
 */
export function parseTailscaleFunnelActive(output, targetPort = '8765') {
  if (!output || typeof output !== 'string') {
    return false;
  }
  if (/no serve config|not configured|funnel off/iu.test(output)) {
    return false;
  }
  const hasFunnelOn = /funnel on/iu.test(output);
  const hasHttps = /https:\/\//iu.test(output);
  const hasTarget = new RegExp(
    `(?:127\\.0\\.0\\.1|localhost):${targetPort}\\b`,
    'u',
  ).test(output);
  return hasFunnelOn && hasHttps && hasTarget;
}

/**
 * Parse `agy usage` output into structured quota and authentication state.
 */
export function parseGeminiUsageOutput(output, exitCode = 0) {
  const text = String(output || '');

  if (
    /(?:not logged in|login required|please log in|unauthenticated|session expired|oauth.*expired|token expired|invalid_grant|\b401\b)/iu.test(
      text,
    )
  ) {
    return {
      state: 'auth_required',
      remainingPercent: null,
      resetAt: null,
      summary: 'autenticacion requerida',
    };
  }

  const resetMatch = text.match(
    /(?:resets?\s+(?:at|in)|reset)\s*[:=]?\s*([^\n,;]{3,40})/iu,
  );
  const resetAt = resetMatch ? resetMatch[1].trim() : null;

  let remainingPercent = null;
  const remainingMatch =
    text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(?:remaining|left|disponible|libre)/iu) ||
    text.match(/(?:remaining|left|disponible|quota)\s*[:=]?\s*(\d{1,3}(?:\.\d+)?)\s*%/iu);
  if (remainingMatch) {
    remainingPercent = Math.max(0, Math.min(100, Number(remainingMatch[1])));
  } else {
    const usedMatch =
      text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(?:used|usado|consumido)/iu) ||
      text.match(/(?:used|usado)\s*[:=]?\s*(\d{1,3}(?:\.\d+)?)\s*%/iu);
    if (usedMatch) {
      remainingPercent = Math.max(0, Math.min(100, 100 - Number(usedMatch[1])));
    }
  }

  const explicitlyExhausted =
    /(?:quota exceeded|quota exhausted|exhausted|limit reached|rate.?limit|cuota agotada|\b429\b)/iu.test(
      text,
    ) || remainingPercent === 0;

  if (explicitlyExhausted) {
    return {
      state: 'exhausted',
      remainingPercent: 0,
      resetAt,
      summary: 'cuota agotada',
    };
  }

  if (exitCode !== 0 && remainingPercent === null) {
    return {
      state: 'error',
      remainingPercent: null,
      resetAt,
      summary: `error consulta cuota (exit=${exitCode})`,
    };
  }

  return {
    state: 'ok',
    remainingPercent: remainingPercent === null ? 100 : remainingPercent,
    resetAt,
    summary:
      remainingPercent === null
        ? 'cuota disponible'
        : `cuota disponible (${remainingPercent}%)`,
  };
}

function parsePid(raw) {
  const value = Number.parseInt(String(raw || '').trim(), 10);
  return Number.isInteger(value) && value > 1 ? value : null;
}

function splitCommand(cmdString) {
  const trimmed = String(cmdString || '').trim();
  if (!trimmed) {
    return null;
  }
  const parts = trimmed.split(/\s+/u);
  return { command: parts[0], args: parts.slice(1) };
}

function readActiveGeminiAccount(config, deps) {
  const raw = deps.readText(config.activeGeminiAccountFile);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed?.activeAccount === 'string'
      ? parsed.activeAccount
      : null;
  } catch {
    return null;
  }
}

async function evaluateGeminiAccounts(config, deps, ctx) {
  if (ctx.geminiAccountChecks) {
    return ctx.geminiAccountChecks;
  }

  const accounts = config.gemini.accounts.filter(
    (account) => !account.optional || deps.fileExists(account.homeDir),
  );
  const results = [];

  for (const account of accounts) {
    const command =
      account.launcher && deps.fileExists(account.launcher)
        ? account.launcher
        : config.gemini.cliBin;
    const args = ['usage'];
    const execRes = await deps.execCommand(command, args, {
      env: { ...deps.env, HOME: account.homeDir },
      timeoutMs: config.probeTimeoutMs,
    });
    const combinedOutput = `${execRes.stdout}\n${execRes.stderr}`.trim();
    const parsed = parseGeminiUsageOutput(combinedOutput, execRes.code);
    results.push({
      id: account.id,
      homeDir: account.homeDir,
      state: parsed.state,
      remainingPercent: parsed.remainingPercent,
      resetAt: parsed.resetAt,
      summary: parsed.summary,
    });
  }

  ctx.geminiAccountChecks = results;
  return results;
}

// ---------------------------------------------------------------------------
// 1. Tailscale Funnel
// ---------------------------------------------------------------------------

async function probeTailscaleFunnel(config, deps) {
  const { funnel, mcp, probeTimeoutMs } = config;
  const pid = parsePid(deps.readText(funnel.pidFile));
  const pidAlive = pid !== null && deps.isPidAlive(pid);
  const socketExists = deps.isSocket(funnel.socketPath);

  if (!pidAlive && !socketExists) {
    return {
      ok: false,
      faultCode: 'daemon_down',
      canAutoHeal: true,
      symptom: 'tailscaled userspace detenido (sin PID vivo ni socket)',
      details: { pidAlive: false, socketExists: false },
    };
  }

  if (!pidAlive && socketExists) {
    return {
      ok: false,
      faultCode: 'funnel_zombie',
      canAutoHeal: true,
      symptom: 'Funnel zombie: socket tailscaled presente con PID muerto',
      details: { pidAlive: false, socketExists: true, zombie: true },
    };
  }

  if (pidAlive && !socketExists) {
    return {
      ok: false,
      faultCode: 'funnel_zombie',
      canAutoHeal: true,
      symptom: 'Funnel zombie: PID tailscaled vivo sin socket disponible',
      details: { pidAlive: true, socketExists: false, zombie: true },
    };
  }

  const statusRes = await deps.execCommand(
    funnel.tailscaleBin,
    [`--socket=${funnel.socketPath}`, 'status', '--json'],
    { timeoutMs: probeTimeoutMs },
  );

  if (!statusRes.ok) {
    return {
      ok: false,
      faultCode: 'funnel_zombie',
      canAutoHeal: true,
      symptom: `Funnel zombie: tailscale status fallo (${redactSecrets(statusRes.stderr || 'timeout')})`,
      details: { pidAlive: true, socketExists: true, zombie: true, timedOut: statusRes.timedOut },
    };
  }

  let statusJson = null;
  try {
    statusJson = JSON.parse(statusRes.stdout);
  } catch {
    statusJson = null;
  }

  const backendState = statusJson?.BackendState || 'Unknown';
  if (backendState === 'NeedsLogin' || backendState === 'NeedsMachineAuth') {
    return {
      ok: false,
      faultCode: 'gate_login',
      gateType: 'gate_login',
      canAutoHeal: false,
      symptom: `Tailscale en estado ${backendState}; requiere autenticacion de Eduardo`,
      details: { backendState },
    };
  }

  if (backendState !== 'Running') {
    return {
      ok: false,
      faultCode: 'funnel_zombie',
      canAutoHeal: true,
      symptom: `Funnel zombie: tailscaled con BackendState=${backendState}`,
      details: { backendState, zombie: true },
    };
  }

  const funnelRes = await deps.execCommand(
    funnel.tailscaleBin,
    [`--socket=${funnel.socketPath}`, 'funnel', 'status'],
    { timeoutMs: probeTimeoutMs },
  );

  const funnelActive =
    funnelRes.ok &&
    parseTailscaleFunnelActive(funnelRes.stdout, String(mcp.port));
  if (!funnelActive) {
    return {
      ok: false,
      faultCode: 'funnel_zombie',
      canAutoHeal: true,
      symptom: `Funnel zombie: tailscaled Running pero sin ruta Funnel activa a 127.0.0.1:${mcp.port}`,
      details: { backendState, funnelActive: false, zombie: true },
    };
  }

  const envMeta = parseMcpEnvMetadata(deps.readText(funnel.mcpEnvFile));
  const publicUrl = funnel.publicUrl || envMeta.publicUrl;

  if (publicUrl) {
    const publicRes = await deps.httpRequest(`${publicUrl}/health`, {
      timeoutMs: probeTimeoutMs,
    });
    if (!publicRes.ok || publicRes.status !== 200) {
      const localRes = await deps.httpRequest(mcp.healthUrl, {
        timeoutMs: probeTimeoutMs,
      });
      if (localRes.ok && localRes.status === 200) {
        return {
          ok: false,
          faultCode: 'funnel_zombie',
          canAutoHeal: true,
          symptom: `Funnel zombie: salud publica fallo (HTTP ${publicRes.status || 'timeout'}) mientras MCP local 8765 responde 200`,
          details: {
            backendState,
            funnelActive: true,
            publicStatus: publicRes.status,
            localMcpOk: true,
            zombie: true,
          },
        };
      }
      return {
        ok: false,
        faultCode: 'upstream_mcp_down',
        canAutoHeal: false,
        symptom: `Funnel degradado porque MCP local 8765 no responde (HTTP ${localRes.status || 'error'})`,
        details: { backendState, publicStatus: publicRes.status, localMcpOk: false },
      };
    }
  }

  return {
    ok: true,
    faultCode: null,
    canAutoHeal: false,
    symptom: null,
    details: {
      backendState,
      funnelActive: true,
      publicHealthChecked: Boolean(publicUrl),
    },
  };
}

async function healTailscaleFunnel(config, deps, probeResult) {
  const { funnel, mcp, probeTimeoutMs } = config;

  if (probeResult.gateType === 'gate_login') {
    return {
      healed: false,
      escalated: true,
      gateType: 'gate_login',
      summary: 'Tailscale requiere login interactivo (gate Eduardo)',
    };
  }

  if (funnel.requireOAuthConfigured) {
    const envMeta = parseMcpEnvMetadata(deps.readText(funnel.mcpEnvFile));
    const hasEnvGate =
      envMeta.exists &&
      envMeta.hasValidTsNetUrl &&
      envMeta.hasOwnerPasswordHash &&
      envMeta.hasSigningSecret;
    if (!hasEnvGate) {
      return {
        healed: false,
        escalated: true,
        gateType: 'gate_secret',
        summary: 'Gate OAuth/env incompleto; Funnel no se expone sin configuracion valida',
      };
    }

    const localHealth = await deps.httpRequest(mcp.healthUrl, {
      timeoutMs: probeTimeoutMs,
    });
    if (!localHealth.ok || localHealth.json?.oauth_configured !== true) {
      return {
        healed: false,
        escalated: true,
        gateType: 'gate_secret',
        summary: 'MCP local 8765 no confirma oauth_configured=true; Funnel bloqueado por seguridad',
      };
    }
  }

  const actions = [];
  const needsDaemonRestart =
    probeResult.faultCode === 'daemon_down' ||
    probeResult.details?.zombie === true;

  if (needsDaemonRestart) {
    const stopRes = await deps.execCommand('bash', [funnel.daemonStopScript], {
      timeoutMs: probeTimeoutMs,
    });
    if (!stopRes.ok) {
      const pid = parsePid(deps.readText(funnel.pidFile));
      if (pid) {
        deps.killPid(pid, 'SIGTERM');
      }
    }
    actions.push('daemon-stop');

    const startRes = await deps.execCommand('bash', [funnel.daemonStartScript], {
      timeoutMs: probeTimeoutMs * 2,
    });
    if (!startRes.ok) {
      return {
        healed: false,
        escalated: false,
        summary: `Fallo daemon-start.sh (${redactSecrets(startRes.stderr || 'error')})`,
      };
    }
    actions.push('daemon-start');
  }

  const statusAfter = await deps.execCommand(
    funnel.tailscaleBin,
    [`--socket=${funnel.socketPath}`, 'status', '--json'],
    { timeoutMs: probeTimeoutMs },
  );
  if (statusAfter.ok) {
    try {
      const parsed = JSON.parse(statusAfter.stdout);
      if (parsed?.BackendState === 'NeedsLogin') {
        return {
          healed: false,
          escalated: true,
          gateType: 'gate_login',
          summary: 'tailscaled reiniciado pero requiere login interactivo (NeedsLogin)',
        };
      }
    } catch {
      // Handled by funnel reapply + post-probe below.
    }
  }

  const reapplyRes = await deps.execCommand(
    funnel.tailscaleBin,
    [
      `--socket=${funnel.socketPath}`,
      'funnel',
      '--bg',
      '--https=443',
      funnel.targetUrl,
    ],
    { timeoutMs: probeTimeoutMs * 2 },
  );
  actions.push(reapplyRes.ok ? 'funnel-reapply' : 'funnel-reapply-failed');

  const postProbe = await probeTailscaleFunnel(config, deps);
  return {
    healed: postProbe.ok,
    escalated: postProbe.gateType === 'gate_login',
    gateType: postProbe.gateType || null,
    summary: postProbe.ok
      ? `Funnel revivido automaticamente (${actions.join(' -> ')})`
      : `Funnel sigue degradado tras ${actions.join(' -> ')}: ${postProbe.symptom}`,
    postProbe,
  };
}

// ---------------------------------------------------------------------------
// 2. MCP Termux 8765
// ---------------------------------------------------------------------------

async function probeMcpTermux(config, deps) {
  const { mcp, probeTimeoutMs } = config;
  const res = await deps.httpRequest(mcp.healthUrl, {
    timeoutMs: probeTimeoutMs,
  });

  if (!res.ok || res.status !== 200) {
    return {
      ok: false,
      faultCode: 'mcp_down',
      canAutoHeal: true,
      symptom: `MCP Termux ${mcp.port} sin respuesta saludable (HTTP ${res.status || 'error'}${res.error ? `: ${res.error}` : ''})`,
      details: { status: res.status },
    };
  }

  if (mcp.requireOAuthConfigured && res.json?.oauth_configured !== true) {
    return {
      ok: false,
      faultCode: 'gate_secret',
      gateType: 'gate_secret',
      canAutoHeal: false,
      symptom: 'MCP Termux 8765 responde pero oauth_configured!=true',
      details: { status: res.status, oauthConfigured: Boolean(res.json?.oauth_configured) },
    };
  }

  return {
    ok: true,
    faultCode: null,
    canAutoHeal: false,
    symptom: null,
    details: {
      status: res.status,
      oauthConfigured: res.json?.oauth_configured ?? null,
    },
  };
}

async function healMcpTermux(config, deps) {
  const { mcp, probeTimeoutMs } = config;

  if (!deps.fileExists(mcp.envFile)) {
    return {
      healed: false,
      escalated: true,
      gateType: 'gate_secret',
      summary: 'Falta archivo privado MCP_ENV_FILE; requiere setup_owner.py por Eduardo',
    };
  }

  const pid = parsePid(deps.readText(mcp.pidFile));
  if (pid && deps.isPidAlive(pid)) {
    deps.killPid(pid, 'SIGTERM');
  }

  const startRes = await deps.execCommand('bash', [mcp.startScript], {
    env: { ...deps.env, MCP_START_TUNNEL: '0' },
    timeoutMs: probeTimeoutMs * 2,
  });

  if (!startRes.ok) {
    return {
      healed: false,
      escalated: false,
      summary: `Fallo start.sh de MCP Termux (${redactSecrets(startRes.stderr || 'error')})`,
    };
  }

  const postProbe = await probeMcpTermux(config, deps);
  return {
    healed: postProbe.ok,
    escalated: postProbe.gateType === 'gate_secret',
    gateType: postProbe.gateType || null,
    summary: postProbe.ok
      ? 'MCP Termux 8765 revivido automaticamente via start.sh'
      : `MCP Termux 8765 sigue degradado tras start.sh: ${postProbe.symptom}`,
    postProbe,
  };
}

// ---------------------------------------------------------------------------
// 3. Companion 18765
// ---------------------------------------------------------------------------

function resolveCompanionToken(config, deps) {
  const fromEnv = String(deps.env[config.companion.tokenEnvName] || '').trim();
  if (fromEnv) {
    return fromEnv;
  }
  const fromFile = deps.readText(config.companion.tokenPath);
  return fromFile ? fromFile.trim() : '';
}

async function probeCompanion(config, deps) {
  const { companion, probeTimeoutMs } = config;
  const token = resolveCompanionToken(config, deps);
  if (!token) {
    return {
      ok: false,
      faultCode: 'gate_secret',
      gateType: 'gate_secret',
      canAutoHeal: false,
      symptom: `Token Companion ausente en ${companion.tokenEnvName} y ${companion.tokenPath}`,
      details: { tokenPresent: false },
    };
  }

  const candidates = [companion.primaryUrl];
  if (companion.fallbackUrl && companion.fallbackUrl !== companion.primaryUrl) {
    candidates.push(companion.fallbackUrl);
  }

  let lastRes = null;
  for (const baseUrl of candidates) {
    const url = `${baseUrl.replace(/\/+$/u, '')}${companion.healthPath}`;
    const res = await deps.httpRequest(url, {
      timeoutMs: probeTimeoutMs,
      headers: { Authorization: `Bearer ${token}` },
    });
    lastRes = { ...res, url };

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        faultCode: 'gate_secret',
        gateType: 'gate_secret',
        canAutoHeal: false,
        symptom: `Companion rechazo autenticacion (HTTP ${res.status}); verificar token privado`,
        details: { status: res.status, url },
      };
    }

    if (res.ok && res.status === 200 && res.json?.ok !== false && res.json?.status !== 'error') {
      return {
        ok: true,
        faultCode: null,
        canAutoHeal: false,
        symptom: null,
        details: { status: res.status, url },
      };
    }
  }

  return {
    ok: false,
    faultCode: 'companion_unreachable',
    canAutoHeal: true,
    symptom: `Companion 18765 sin respuesta saludable (HTTP ${lastRes?.status || 'error'}${lastRes?.error ? `: ${lastRes.error}` : ''})`,
    details: { status: lastRes?.status || 0 },
  };
}

async function healCompanion(config, deps, probeResult) {
  if (probeResult.gateType === 'gate_secret') {
    return {
      healed: false,
      escalated: true,
      gateType: 'gate_secret',
      summary: 'Token Companion ausente o rechazado (gate Eduardo)',
    };
  }

  const parsed = splitCommand(config.companion.restartCmd);
  if (!parsed) {
    return {
      healed: false,
      escalated: false,
      summary: 'Sin comando de relanzamiento configurado para Companion',
    };
  }

  const restartRes = await deps.execCommand(parsed.command, parsed.args, {
    timeoutMs: config.probeTimeoutMs * 2,
  });

  if (config.confirmDelayMs > 0) {
    await deps.sleep(Math.min(config.confirmDelayMs, 2000));
  }

  const postProbe = await probeCompanion(config, deps);
  return {
    healed: postProbe.ok,
    escalated: postProbe.gateType === 'gate_secret',
    gateType: postProbe.gateType || null,
    summary: postProbe.ok
      ? 'Companion 18765 revivido automaticamente'
      : `Companion 18765 no respondio tras intento de relanzamiento (exit=${restartRes.code})`,
    postProbe,
  };
}

// ---------------------------------------------------------------------------
// 4. SSH 8022
// ---------------------------------------------------------------------------

async function probeSsh(config, deps) {
  const { ssh, probeTimeoutMs } = config;
  const res = await deps.tcpBannerProbe(ssh.host, ssh.port, probeTimeoutMs);

  if (res.ok && res.banner.startsWith(ssh.expectedBannerPrefix)) {
    return {
      ok: true,
      faultCode: null,
      canAutoHeal: false,
      symptom: null,
      details: { port: ssh.port, bannerPrefix: ssh.expectedBannerPrefix },
    };
  }

  return {
    ok: false,
    faultCode: 'ssh_down',
    canAutoHeal: true,
    symptom: `SSH ${ssh.port} sin banner valido (${redactSecrets(res.error || res.banner || 'vacio')})`,
    details: { port: ssh.port },
  };
}

async function healSsh(config, deps) {
  const parsed = splitCommand(config.ssh.startCmd);
  if (!parsed) {
    return {
      healed: false,
      escalated: false,
      summary: 'Sin comando startCmd configurado para SSH 8022',
    };
  }

  const startRes = await deps.execCommand(parsed.command, parsed.args, {
    timeoutMs: config.probeTimeoutMs,
  });
  if (!startRes.ok) {
    return {
      healed: false,
      escalated: false,
      summary: `Fallo arranque de sshd (${redactSecrets(startRes.stderr || 'error')})`,
    };
  }

  const postProbe = await probeSsh(config, deps);
  return {
    healed: postProbe.ok,
    escalated: false,
    summary: postProbe.ok
      ? `SSH ${config.ssh.port} revivido automaticamente`
      : `SSH ${config.ssh.port} sigue sin banner tras relanzar sshd`,
    postProbe,
  };
}

// ---------------------------------------------------------------------------
// 5. Cuota Gemini por cuenta
// ---------------------------------------------------------------------------

async function probeGeminiQuota(config, deps, ctx) {
  const accounts = await evaluateGeminiAccounts(config, deps, ctx);
  if (accounts.length === 0) {
    return {
      ok: false,
      faultCode: 'quota_probe_error',
      canAutoHeal: false,
      symptom: 'No hay cuentas Gemini configuradas para chequear cuota',
      details: { accounts: [] },
    };
  }

  const savedActive = readActiveGeminiAccount(config, deps);
  const activeAccount =
    accounts.find((acc) => acc.id === savedActive) || accounts[0];
  const minPct = config.gemini.minHealthyPercent;

  const isAccountHealthy = (acc) =>
    acc.state === 'ok' &&
    (acc.remainingPercent === null || acc.remainingPercent >= minPct);

  const healthyAccounts = accounts
    .filter(isAccountHealthy)
    .sort((a, b) => (b.remainingPercent ?? 100) - (a.remainingPercent ?? 100));

  if (isAccountHealthy(activeAccount)) {
    return {
      ok: true,
      faultCode: null,
      canAutoHeal: false,
      symptom: null,
      details: {
        activeAccount: activeAccount.id,
        remainingPercent: activeAccount.remainingPercent,
        healthyAccounts: healthyAccounts.length,
        totalAccounts: accounts.length,
        accounts,
      },
    };
  }

  if (healthyAccounts.length > 0) {
    const candidate = healthyAccounts[0];
    return {
      ok: false,
      faultCode: 'quota_failover_needed',
      canAutoHeal: true,
      symptom: `Cuenta activa ${activeAccount.id} sin cuota suficiente (${activeAccount.summary}); respaldo disponible: ${candidate.id} (${candidate.remainingPercent}%)`,
      details: {
        activeAccount: activeAccount.id,
        fallbackAccount: candidate.id,
        fallbackHomeDir: candidate.homeDir,
        healthyAccounts: healthyAccounts.length,
        totalAccounts: accounts.length,
        accounts,
      },
    };
  }

  const allAuthRequired = accounts.every((acc) => acc.state === 'auth_required');
  if (allAuthRequired) {
    return {
      ok: false,
      faultCode: 'gate_login',
      gateType: 'gate_login',
      canAutoHeal: false,
      symptom: `0/${accounts.length} cuentas Gemini autenticadas para medir cuota`,
      details: { activeAccount: activeAccount.id, healthyAccounts: 0, totalAccounts: accounts.length, accounts },
    };
  }

  const anyExhausted = accounts.some(
    (acc) =>
      acc.state === 'exhausted' ||
      (acc.remainingPercent !== null && acc.remainingPercent < minPct),
  );

  return {
    ok: false,
    faultCode: anyExhausted ? 'quota_exhausted' : 'quota_probe_error',
    gateType: anyExhausted ? 'quota_exhausted' : 'default',
    canAutoHeal: false,
    symptom: anyExhausted
      ? `Cuota Gemini agotada en 0/${accounts.length} cuentas disponibles`
      : `Error consultando cuota Gemini en ${accounts.length} cuentas`,
    details: { activeAccount: activeAccount.id, healthyAccounts: 0, totalAccounts: accounts.length, accounts },
  };
}

async function healGeminiQuota(config, deps, probeResult, ctx) {
  if (
    probeResult.faultCode !== 'quota_failover_needed' ||
    !probeResult.details?.fallbackAccount
  ) {
    return {
      healed: false,
      escalated: true,
      gateType: probeResult.gateType || 'quota_exhausted',
      summary: probeResult.symptom || 'Sin cuentas Gemini con cuota disponible',
    };
  }

  const fromAccount = probeResult.details.activeAccount;
  const toAccount = probeResult.details.fallbackAccount;
  deps.writeJsonAtomic(config.activeGeminiAccountFile, {
    activeAccount: toAccount,
    homeDir: probeResult.details.fallbackHomeDir,
    previousAccount: fromAccount,
    reason: 'quota_failover',
    switchedAt: new Date(deps.now()).toISOString(),
  });

  const postProbe = await probeGeminiQuota(config, deps, ctx);
  return {
    healed: postProbe.ok,
    escalated: false,
    failover: { from: fromAccount, to: toAccount },
    summary: `Failover automatico de cuota Gemini: ${fromAccount} -> ${toAccount}`,
    postProbe,
  };
}

// ---------------------------------------------------------------------------
// 6. Login Gemini web
// ---------------------------------------------------------------------------

async function probeGeminiWebLogin(config, deps, ctx) {
  const accounts = await evaluateGeminiAccounts(config, deps, ctx);
  if (accounts.length === 0) {
    return {
      ok: false,
      faultCode: 'gate_login',
      gateType: 'gate_login',
      canAutoHeal: false,
      symptom: 'No hay cuentas Gemini configuradas para validar login',
      details: { authenticatedCount: 0, totalAccounts: 0 },
    };
  }

  const savedActive = readActiveGeminiAccount(config, deps);
  const activeAccount =
    accounts.find((acc) => acc.id === savedActive) || accounts[0];
  const authenticatedAccounts = accounts.filter(
    (acc) => acc.state !== 'auth_required' && acc.state !== 'error',
  );
  const expiredAccounts = accounts
    .filter((acc) => acc.state === 'auth_required')
    .map((acc) => acc.id);

  if (authenticatedAccounts.length === 0) {
    return {
      ok: false,
      faultCode: 'gate_login',
      gateType: 'gate_login',
      canAutoHeal: false,
      symptom: `Login Gemini web/CLI vencido en todas las cuentas (${accounts.map((a) => a.id).join(', ')})`,
      details: {
        activeAccount: activeAccount.id,
        authenticatedCount: 0,
        totalAccounts: accounts.length,
        expiredAccounts,
      },
    };
  }

  if (activeAccount.state === 'auth_required') {
    const candidate = authenticatedAccounts[0];
    return {
      ok: false,
      faultCode: 'login_failover_needed',
      canAutoHeal: true,
      symptom: `Sesion vencida en ${activeAccount.id}; cuenta autenticada disponible: ${candidate.id}`,
      details: {
        activeAccount: activeAccount.id,
        fallbackAccount: candidate.id,
        fallbackHomeDir: candidate.homeDir,
        authenticatedCount: authenticatedAccounts.length,
        totalAccounts: accounts.length,
        expiredAccounts,
      },
    };
  }

  let oauthDiscoveryOk = true;
  if (config.gemini.checkOAuthDiscovery) {
    const oauthRes = await deps.httpRequest(config.mcp.oauthMetadataUrl, {
      timeoutMs: config.probeTimeoutMs,
    });
    oauthDiscoveryOk = oauthRes.ok && oauthRes.status === 200;
    if (!oauthDiscoveryOk) {
      return {
        ok: false,
        faultCode: 'oauth_discovery_down',
        gateType: 'default',
        canAutoHeal: false,
        symptom: `OAuth discovery para Gemini web fallo (HTTP ${oauthRes.status || 'error'})`,
        details: {
          activeAccount: activeAccount.id,
          authenticatedCount: authenticatedAccounts.length,
          totalAccounts: accounts.length,
          oauthDiscoveryOk: false,
        },
      };
    }
  }

  return {
    ok: true,
    faultCode: null,
    canAutoHeal: false,
    symptom: null,
    details: {
      activeAccount: activeAccount.id,
      authenticatedCount: authenticatedAccounts.length,
      totalAccounts: accounts.length,
      expiredAccounts,
      oauthDiscoveryOk,
    },
  };
}

async function healGeminiWebLogin(config, deps, probeResult, ctx) {
  if (
    probeResult.faultCode === 'login_failover_needed' &&
    probeResult.details?.fallbackAccount
  ) {
    const fromAccount = probeResult.details.activeAccount;
    const toAccount = probeResult.details.fallbackAccount;
    deps.writeJsonAtomic(config.activeGeminiAccountFile, {
      activeAccount: toAccount,
      homeDir: probeResult.details.fallbackHomeDir,
      previousAccount: fromAccount,
      reason: 'login_failover',
      switchedAt: new Date(deps.now()).toISOString(),
    });
    const postProbe = await probeGeminiWebLogin(config, deps, ctx);
    return {
      healed: postProbe.ok,
      escalated: false,
      failover: { from: fromAccount, to: toAccount },
      summary: `Failover automatico por login vencido: ${fromAccount} -> ${toAccount}`,
      postProbe,
    };
  }

  return {
    healed: false,
    escalated: true,
    gateType: probeResult.gateType || 'gate_login',
    summary: 'Login Gemini web requiere autorizacion interactiva de Eduardo (sin bypass)',
  };
}

export const LAYER_HANDLERS = Object.freeze({
  tailscale_funnel: Object.freeze({
    probe: probeTailscaleFunnel,
    heal: healTailscaleFunnel,
  }),
  mcp_termux_8765: Object.freeze({
    probe: probeMcpTermux,
    heal: healMcpTermux,
  }),
  companion_18765: Object.freeze({
    probe: probeCompanion,
    heal: healCompanion,
  }),
  ssh_8022: Object.freeze({
    probe: probeSsh,
    heal: healSsh,
  }),
  gemini_quota: Object.freeze({
    probe: probeGeminiQuota,
    heal: healGeminiQuota,
  }),
  gemini_web_login: Object.freeze({
    probe: probeGeminiWebLogin,
    heal: healGeminiWebLogin,
  }),
});
