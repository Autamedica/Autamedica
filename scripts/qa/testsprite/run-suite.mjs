#!/usr/bin/env node
/**
 * TestSprite QA suite runner (#1565).
 *
 * Drives the TestSprite MCP server (@testsprite/testsprite-mcp) over stdio
 * JSON-RPC, discovering the testcase tool from tools/list instead of
 * hardcoding a tool name. Spends credits only when TESTSPRITE_API_KEY is
 * present in the environment and a single unambiguous testcase tool was
 * discovered; otherwise it writes a report naming the concrete blocker.
 * Secret values are never written to the report.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

export const PUBLIC_BASE_URL = 'https://www.autamedica.com';
export const STAGING_SUPABASE_REF = 'qqevyncgnanpmvauehys';
export const PRODUCTION_SUPABASE_REF = 'qxjjrpksmwwrmubhvjew';
export const QA_CREDENTIAL_SECRET_NAMES = ['DOCTOR_DEMO_EMAIL', 'DOCTOR_DEMO_PASSWORD'];

export function isForbiddenStagingHost(hostname, suite) {
  const host = String(hostname ?? '').toLowerCase();
  const exact = suite?.safety?.forbiddenStagingHosts ?? ['autamedica.com'];
  const suffixes = suite?.safety?.forbiddenStagingHostSuffixes ?? ['.autamedica.com'];
  return exact.includes(host) || suffixes.some((suffix) => host.endsWith(suffix));
}

export function selectCases(suite, mode) {
  return (suite?.cases ?? []).filter((c) => Array.isArray(c.modes) && c.modes.includes(mode));
}

export function validateSuite(suite) {
  const errors = [];
  if (!suite || typeof suite !== 'object') return ['suite is not an object'];
  if (!suite.project) errors.push('suite.project is required');
  const cases = Array.isArray(suite.cases) ? suite.cases : [];
  if (cases.length === 0) errors.push('suite.cases is empty');
  const ids = new Set();
  for (const c of cases) {
    if (!c.id) { errors.push('case without id'); continue; }
    if (ids.has(c.id)) errors.push(`duplicate case id: ${c.id}`);
    ids.add(c.id);
    const modes = Array.isArray(c.modes) ? c.modes : [];
    if (modes.includes('public-smoke')) {
      if (c.readOnly !== true) errors.push(`${c.id}: public-smoke cases must be readOnly`);
      if (c.auth?.required === true) errors.push(`${c.id}: public-smoke cases must not require credentials`);
    }
    if (modes.includes('staging')) {
      if (c.target !== 'staging' && c.target !== 'target') {
        errors.push(`${c.id}: staging cases must declare a staging/target target, got '${c.target}'`);
      }
      if (c.auth?.required === true && (c.auth.secretNames ?? []).length === 0) {
        errors.push(`${c.id}: authenticated staging cases must reference credential secret names`);
      }
    }
    if (c.id === 'QA-004') {
      const stop = Array.isArray(c.stopBefore) ? c.stopBefore : [];
      if (!stop.includes('issue')) errors.push('QA-004: must stop before issuing a prescription');
    }
    for (const name of c.auth?.secretNames ?? []) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(name)) errors.push(`${c.id}: invalid secret name '${name}'`);
      if (name === 'TESTSPRITE_API_KEY') errors.push(`${c.id}: cases must not reference the TestSprite key directly`);
    }
    const blob = JSON.stringify(c.steps ?? []);
    if (blob.includes(PRODUCTION_SUPABASE_REF)) errors.push(`${c.id}: steps must not reference the production Supabase ref`);
  }
  if (!(suite.safety?.forbiddenSupabaseRefs ?? []).includes(PRODUCTION_SUPABASE_REF)) {
    errors.push('safety.forbiddenSupabaseRefs must include the production Supabase ref');
  }
  return errors;
}

export function missingSecretBlocker(env, names) {
  const missing = names.filter((n) => !String(env?.[n] ?? '').trim());
  return missing.length ? `Missing required secret(s): ${missing.join(', ')}` : null;
}

export function extractCreditLines(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .filter((line) => /credit/i.test(line))
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 50);
}

export function resolveTarget(mode, env, suite) {
  if (mode === 'public-smoke') return { url: PUBLIC_BASE_URL, host: new URL(PUBLIC_BASE_URL).hostname };
  if (mode !== 'staging') throw new Error(`unknown mode: ${mode}`);
  const raw = String(env.STAGING_WEB_URL ?? '').trim().replace(/\/+$/, '');
  if (!raw) throw new Error('STAGING_WEB_URL is required for staging mode (secret or workflow input)');
  const url = new URL(raw);
  if (url.protocol !== 'https:') throw new Error('staging target must be https');
  if (isForbiddenStagingHost(url.hostname, suite)) {
    throw new Error(`refusing production host for staging mode: ${url.hostname}`);
  }
  const supabaseUrl = String(env.STAGING_PUBLIC_SUPABASE_URL ?? '').trim();
  if (supabaseUrl) {
    if (supabaseUrl.includes(PRODUCTION_SUPABASE_REF)) {
      throw new Error('refusing production Supabase ref for staging mode');
    }
    if (supabaseUrl !== `https://${STAGING_SUPABASE_REF}.supabase.co`) {
      throw new Error(`STAGING_PUBLIC_SUPABASE_URL must be the isolated staging project https://${STAGING_SUPABASE_REF}.supabase.co`);
    }
  }
  return { url: url.href.replace(/\/+$/, ''), host: url.hostname };
}

function redact(text, env) {
  let out = String(text ?? '');
  for (const name of ['TESTSPRITE_API_KEY', ...QA_CREDENTIAL_SECRET_NAMES]) {
    const value = String(env?.[name] ?? '');
    if (value) out = out.split(value).join('[redacted]');
  }
  return out;
}

function buildCaseArguments(tool, testCase, targetUrl, suite) {
  const props = tool?.inputSchema?.properties ?? {};
  const prompt = [
    `Test case ${testCase.id}: ${testCase.title}`,
    'Steps:', ...(testCase.steps ?? []).map((s) => `- ${s}`),
    'Assertions:', ...(testCase.assertions ?? []).map((s) => `- ${s}`),
    ...(testCase.stopBefore?.length ? [`Stop before: ${testCase.stopBefore.join(', ')}`] : []),
  ].join('\n');
  const args = {};
  for (const key of Object.keys(props)) {
    if (/api.?key|secret|token|password/i.test(key)) continue; // credentials stay in env, never in tool args/logs
    if (/desc|prompt|testcase|case|instruction|objective/i.test(key)) args[key] = prompt;
    else if (/url|target|base|host/i.test(key)) args[key] = targetUrl;
    else if (/project/i.test(key)) args[key] = suite.project;
    else if (/name|title/i.test(key)) args[key] = `${testCase.id} ${testCase.title}`;
  }
  return args;
}

async function runMcp({ suite, cases, target, env, report }) {
  const child = spawn('npx', ['-y', '@testsprite/testsprite-mcp@latest'], {
    env: { ...process.env, TESTSPRITE_API_KEY: env.TESTSPRITE_API_KEY },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const rl = createInterface({ input: child.stdout });
  const pending = new Map();
  let nextId = 1;
  let stderrTail = '';
  child.stdin.on('error', () => { /* surfaced via rpc timeout/spawn error below */ });
  child.on('error', (err) => {
    for (const [, entry] of pending) entry.reject(err);
    pending.clear();
  });
  child.stderr.on('data', (d) => { stderrTail = (stderrTail + d.toString()).slice(-4000); });
  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      if (msg.id != null && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    } catch { /* non-JSON server noise is ignored for routing */ }
  });
  const rpc = (method, params, timeoutMs = 240_000) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`timeout waiting for ${method}`));
    }, timeoutMs).unref?.();
  });
  const notify = (method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);

  try {
    await rpc('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'autamedica-testsprite-qa', version: '1.0.0' },
    });
    notify('notifications/initialized', {});
    const list = await rpc('tools/list', {});
    const tools = list?.result?.tools ?? [];
    report.toolsDiscovered = tools.map((t) => t.name);
    const candidates = tools.filter((t) => /testcase/i.test(t.name));
    const preferred = candidates.filter((t) => /execut|generat/i.test(t.name));
    const tool = preferred.length === 1 ? preferred[0] : (candidates.length === 1 ? candidates[0] : null);
    if (!tool) {
      report.blocker = `No single unambiguous TestSprite testcase tool discovered via tools/list (found: ${report.toolsDiscovered.join(', ') || 'none'}). Refusing to guess a tool or spend credits; map the tool explicitly before enabling execution.`;
      return { ok: false };
    }
    report.toolUsed = tool.name;
    let allOk = true;
    for (const testCase of cases) {
      const started = new Date().toISOString();
      const args = buildCaseArguments(tool, testCase, target.url, suite);
      const res = await rpc('tools/call', { name: tool.name, arguments: args });
      const text = redact(JSON.stringify(res?.result ?? res?.error ?? {}), env);
      const creditLines = extractCreditLines(text);
      report.credits.reportedLines.push(...creditLines.map((l) => `[${testCase.id}] ${l}`));
      const ok = !res?.error && res?.result?.isError !== true;
      if (!ok) allOk = false;
      report.results.push({ id: testCase.id, ok, startedAt: started, toolOutput: text.slice(0, 4000) });
    }
    return { ok: allOk };
  } catch (err) {
    report.blocker = `TestSprite MCP run failed: ${redact(err?.message ?? String(err), env)}${stderrTail ? ` | server stderr tail: ${redact(stderrTail, env).slice(-1000)}` : ''}`;
    return { ok: false };
  } finally {
    rl.close();
    child.kill('SIGTERM');
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  const mode = args.mode;
  const suitePath = args.suite ?? 'tests/testsprite/suite.json';
  const reportDir = args['report-dir'] ?? 'reports/testsprite';
  const suite = JSON.parse(readFileSync(suitePath, 'utf8'));
  mkdirSync(reportDir, { recursive: true });
  const report = {
    issue: 1565,
    project: suite.project,
    mode,
    startedAt: new Date().toISOString(),
    commit: process.env.GITHUB_SHA ?? null,
    runUrl: process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : null,
    targetHost: null,
    cases: [],
    credits: { reportedLines: [], note: 'Only credit figures reported in the TestSprite tool output are listed; nothing is invented.' },
    blocker: null,
    toolsDiscovered: [],
    toolUsed: null,
    results: [],
  };
  const finish = (ok) => {
    report.finishedAt = new Date().toISOString();
    report.credits.reportedLines = [...new Set(report.credits.reportedLines)];
    const lines = [
      `# TestSprite QA run — ${report.project}`,
      '',
      `- Issue: #1565`,
      `- Mode: ${report.mode}`,
      `- Target host: ${report.targetHost ?? 'n/a'}`,
      `- Cases: ${report.cases.map((c) => c.id).join(', ') || 'none'}`,
      `- Started: ${report.startedAt}`,
      `- Commit: ${report.commit ?? 'n/a'}`,
      `- Run: ${report.runUrl ?? 'local'}`,
      `- Tool used: ${report.toolUsed ?? 'none'}`,
      '',
      '## Credits (per run)',
      '',
      ...(report.credits.reportedLines.length
        ? report.credits.reportedLines.map((l) => `- ${l}`)
        : ['- credits: not reported in TestSprite tool output for this run (no figure invented)']),
      '',
      ...(report.blocker ? ['## Blocker', '', `- ${report.blocker}`, ''] : []),
      ...(report.results.length ? ['## Results', '', ...report.results.map((r) => `- ${r.id}: ${r.ok ? 'tool call completed' : 'tool call error'} (${r.startedAt})`)] : []),
    ];
    writeFileSync(join(reportDir, 'report.md'), `${lines.join('\n')}\n`);
    writeFileSync(join(reportDir, 'results.json'), JSON.stringify(report, null, 2));
    process.stdout.write(`${lines.join('\n')}\n`);
    return ok ? 0 : 1;
  };

  if (!['public-smoke', 'staging'].includes(mode)) {
    report.blocker = `Unknown --mode '${mode}'; expected public-smoke or staging.`;
    return finish(false);
  }
  const validationErrors = validateSuite(suite);
  if (validationErrors.length) {
    report.blocker = `Suite validation failed: ${validationErrors.join('; ')}`;
    return finish(false);
  }
  report.cases = selectCases(suite, mode).map((c) => ({ id: c.id, title: c.title }));
  let target;
  try {
    target = resolveTarget(mode, process.env, suite);
    report.targetHost = target.host;
  } catch (err) {
    report.blocker = err.message;
    return finish(false);
  }
  const secretBlocker = missingSecretBlocker(process.env, ['TESTSPRITE_API_KEY']);
  if (secretBlocker) {
    report.blocker = `${secretBlocker}. Create the TESTSPRITE_API_KEY GitHub Actions secret (value from the TestSprite dashboard; never in this repo or chat) to enable execution. No credits were spent.`;
    return finish(false);
  }
  if (mode === 'staging') {
    const credBlocker = missingSecretBlocker(process.env, QA_CREDENTIAL_SECRET_NAMES);
    if (credBlocker) {
      report.blocker = `${credBlocker}. Staging login/recipe cases QA-003/QA-004 require those existing secret names to reference disposable accounts in the isolated staging project. No credits were spent.`;
      return finish(false);
    }
  }
  const { ok } = await runMcp({ suite, cases: selectCases(suite, mode), target, env: process.env, report });
  return finish(ok);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`::error::${err?.message ?? String(err)}`);
      process.exit(1);
    });
}
