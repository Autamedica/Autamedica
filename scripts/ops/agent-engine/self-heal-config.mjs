/**
 * Configuration and canonical schema for the 6-layer agent engine self-healer.
 *
 * All credentials are referenced strictly by private filesystem path or
 * environment variable name — never by literal value.
 */

export const LAYER_IDS = Object.freeze([
  'tailscale_funnel',
  'mcp_termux_8765',
  'companion_18765',
  'ssh_8022',
  'gemini_quota',
  'gemini_web_login',
]);

export const LAYER_METADATA = Object.freeze({
  tailscale_funnel: Object.freeze({
    id: 'tailscale_funnel',
    label: 'Tailscale Funnel',
    category: 'ingress',
    eduardoGate: 'login_or_secret',
  }),
  mcp_termux_8765: Object.freeze({
    id: 'mcp_termux_8765',
    label: 'MCP Termux 8765',
    category: 'bridge',
    eduardoGate: 'secret',
  }),
  companion_18765: Object.freeze({
    id: 'companion_18765',
    label: 'Companion 18765',
    category: 'device',
    eduardoGate: 'device_permission_or_secret',
  }),
  ssh_8022: Object.freeze({
    id: 'ssh_8022',
    label: 'SSH 8022',
    category: 'transport',
    eduardoGate: 'none',
  }),
  gemini_quota: Object.freeze({
    id: 'gemini_quota',
    label: 'Cuota Gemini por cuenta',
    category: 'quota',
    eduardoGate: 'quota_exhausted',
  }),
  gemini_web_login: Object.freeze({
    id: 'gemini_web_login',
    label: 'Login Gemini web',
    category: 'auth',
    eduardoGate: 'interactive_login',
  }),
});

export const DEFAULT_GEMINI_ACCOUNTS = Object.freeze([
  Object.freeze({
    id: 'autamedica',
    homeDir: '/root',
    launcher: '/root/agy-autamedica.sh',
  }),
  Object.freeze({
    id: 'marques',
    homeDir: '/root/home-marques',
    launcher: '/root/agy-marques.sh',
  }),
  Object.freeze({
    id: 'autamedica12',
    homeDir: '/root/home-autamedica12',
    launcher: '/root/.local/bin/agy',
    optional: true,
  }),
]);

/**
 * Build runtime configuration from environment variables and explicit overrides.
 * Never reads or returns credential values.
 */
export function buildConfig(env = process.env, overrides = {}) {
  const termuxHome = env.TERMUX_HOME || '/data/data/com.termux/files/home';
  const stateDir =
    env.AGENT_SELF_HEAL_STATE_DIR ||
    `${termuxHome}/.local/state/autamedica-agent-engine`;
  const tailscaleBase = env.MCP_TAILSCALE_BASE || '/root/mcp-tailscale-funnel';
  const mcpAppDir = env.MCP_APP_DIR || `${termuxHome}/mcp-termux-gemini`;
  const mcpStateDir =
    env.MCP_STATE_DIR || `${termuxHome}/.local/state/mcp-termux-gemini`;

  const base = {
    intervalSeconds: Number(env.AGENT_SELF_HEAL_INTERVAL_SEC || 300),
    // Two consecutive failing probes inside the same 5-minute run prevent
    // single-sample transient blips from causing false positives while still
    // detecting and reviving real faults (e.g. Funnel zombie) in <10 min.
    confirmAttempts: Number(env.AGENT_SELF_HEAL_CONFIRM_ATTEMPTS || 2),
    confirmDelayMs: Number(env.AGENT_SELF_HEAL_CONFIRM_DELAY_MS || 3000),
    cooldownSeconds: Number(env.AGENT_SELF_HEAL_COOLDOWN_SEC || 300),
    maxAutoHealAttemptsPerHour: Number(env.AGENT_SELF_HEAL_MAX_HEALS_PER_HOUR || 3),
    probeTimeoutMs: Number(env.AGENT_SELF_HEAL_PROBE_TIMEOUT_MS || 5000),
    stateFile:
      env.AGENT_SELF_HEAL_STATE_FILE || `${stateDir}/self-heal-state.json`,
    activeGeminiAccountFile:
      env.AGENT_ACTIVE_GEMINI_ACCOUNT_FILE ||
      `${stateDir}/active-gemini-account.json`,
    funnel: {
      baseDir: tailscaleBase,
      tailscaleBin: `${tailscaleBase}/bin/tailscale`,
      socketPath: `${tailscaleBase}/run/tailscaled.sock`,
      pidFile: `${tailscaleBase}/run/tailscaled.pid`,
      daemonStartScript: `${tailscaleBase}/scripts/daemon-start.sh`,
      daemonStopScript: `${tailscaleBase}/scripts/daemon-stop.sh`,
      loginScript: `${tailscaleBase}/scripts/login.sh`,
      mcpEnvFile:
        env.MCP_ENV_FILE || `${termuxHome}/.config/mcp-termux-gemini/env`,
      targetUrl: env.MCP_FUNNEL_TARGET_URL || 'http://127.0.0.1:8765',
      publicUrl: env.MCP_PUBLIC_URL || null,
      requireOAuthConfigured: env.MCP_FUNNEL_REQUIRE_OAUTH !== '0',
    },
    mcp: {
      host: '127.0.0.1',
      port: Number(env.MCP_PORT || 8765),
      healthUrl: env.MCP_HEALTH_URL || 'http://127.0.0.1:8765/health',
      oauthMetadataUrl:
        env.MCP_OAUTH_METADATA_URL ||
        'http://127.0.0.1:8765/.well-known/oauth-protected-resource',
      envFile:
        env.MCP_ENV_FILE || `${termuxHome}/.config/mcp-termux-gemini/env`,
      startScript: `${mcpAppDir}/termux/start.sh`,
      pidFile: `${mcpStateDir}/server.pid`,
      requireOAuthConfigured: env.MCP_REQUIRE_OAUTH !== '0',
    },
    companion: {
      primaryUrl: env.AUTAMEDICA_ANDROID_URL || 'http://127.0.0.1:18765',
      fallbackUrl: env.AUTAMEDICA_ANDROID_FALLBACK_URL || 'http://127.0.0.1:18775',
      healthPath: '/v1/health',
      tokenEnvName: 'AUTAMEDICA_ANDROID_TOKEN',
      tokenPath:
        env.AUTAMEDICA_ANDROID_TOKEN_PATH ||
        '/root/.local/share/autamedica-android/bridge.token',
      restartCmd:
        env.COMPANION_RESTART_CMD ||
        '/usr/local/bin/android-open com.autamedica.companion.debug',
    },
    ssh: {
      host: '127.0.0.1',
      port: Number(env.TERMUX_SSH_PORT || 8022),
      startCmd: env.TERMUX_SSH_START_CMD || 'sshd',
      expectedBannerPrefix: 'SSH-2.0-',
    },
    gemini: {
      cliBin: env.AGY_BIN || '/root/.local/bin/agy',
      minHealthyPercent: Number(env.GEMINI_QUOTA_MIN_PERCENT || 10),
      lowWarningPercent: Number(env.GEMINI_QUOTA_LOW_PERCENT || 20),
      loginWatcherScript: env.AGY_LOGIN_WATCHER || '/root/agy-login-watcher.sh',
      accounts: DEFAULT_GEMINI_ACCOUNTS.map((account) => ({ ...account })),
      checkOAuthDiscovery: env.GEMINI_CHECK_OAUTH_DISCOVERY !== '0',
    },
  };

  return deepMerge(base, overrides);
}

function deepMerge(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return target;
  }
  const output = { ...target };
  for (const [key, value] of Object.entries(source)) {
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      target[key] &&
      typeof target[key] === 'object' &&
      !Array.isArray(target[key])
    ) {
      output[key] = deepMerge(target[key], value);
    } else if (value !== undefined) {
      output[key] = value;
    }
  }
  return output;
}
