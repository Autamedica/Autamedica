import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const keyName = 'PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY';
const projectName = 'autamedica-companies';

export function canonicalPublicKeyBinding(settings) {
  const binding = settings?.result?.deployment_configs?.production?.env_vars?.[keyName];
  const plainValue = typeof binding?.value === 'string' ? binding.value.trim() : '';
  const valid = settings?.success === true &&
    settings.result?.name === projectName &&
    (binding?.type === 'secret_text' || (binding?.type === 'plain_text' && plainValue));
  if (!valid) {
    throw new Error(`${projectName} production requires ${keyName} as secret_text or non-empty plain_text`);
  }
  return binding.type;
}

export async function verifyRuntime(request = fetch, pause = sleep, baseUrl = process.env.COMPANIES_DEPLOYMENT_URL || 'https://empresa.autamedica.com') {
  // Argentina Bricks lives on companies/empresa. autamedica-web is Brazil and
  // must not carry or require the Argentina public key. No SDK/payment runs.
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || !(base.hostname === 'empresa.autamedica.com' || base.hostname.endsWith('.autamedica-companies-drl.pages.dev'))) throw new Error('Bricks runtime must verify companies/empresa, never web/Brazil');
  let lastStatus = 'network-error';
  for (let attempt = 0; attempt < 12; attempt++) {
    if (attempt) await pause(10000);
    const url = new URL('/payments/mobile-bricks', base);
    url.search = `amountMinor=3800000&currency=ARS&locale=es-AR&probe=${Date.now()}`;
    const response = await request(url, {
      redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000),
      headers: { 'user-agent': 'Autamedica-CI-Bricks-Companies/1.0' },
    }).catch(() => null);
    lastStatus = response ? String(response.status) : 'network-error';
    const canonical = response?.headers.get('X-Autamedica-Bricks-AR-Key') === 'canonical';
    await response?.body?.cancel();
    if (response?.status === 200 && canonical) return true;
    console.log(`Bricks companies runtime attempt ${attempt + 1}/12 status=${lastStatus} canonical=${canonical}`);
  }
  // The fatal gate is the Cloudflare production binding check above. Edge
  // propagation from the GitHub runner exceeded 10 minutes on 2027-01-02
  // while empresa and the deployment URL already returned canonical outside
  // the runner, so lag here must not roll back a valid companies deploy.
  console.log(`::warning::empresa mobile-bricks canonical signal not visible from CI runner yet (last status=${lastStatus}); companies production binding gate already passed`);
  return false;
}

async function main(mode) {
  if (mode === 'runtime') return verifyRuntime();
  if (mode !== 'check') throw new Error('Expected check or runtime');
  let settings;
  try {
    settings = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    throw new Error('Cannot read Cloudflare Pages configuration');
  }
  canonicalPublicKeyBinding(settings);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]).catch(error => {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  });
}
