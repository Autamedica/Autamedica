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
  for (let attempt = 0; attempt < 60; attempt++) {
    await pause(10000);
    const base = new URL(baseUrl);
    if (base.protocol !== 'https:' || !(base.hostname === 'empresa.autamedica.com' || base.hostname.endsWith('.autamedica-companies-drl.pages.dev'))) throw new Error('Bricks runtime must verify companies/empresa, never web/Brazil');
    const url = new URL('/payments/mobile-bricks', base);
    url.search = `amountMinor=3800000&currency=ARS&locale=es-AR&probe=${Date.now()}`;
    const response = await request(url, {
      redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    await response?.body?.cancel();
    if (response?.status === 200 && response.headers.get('X-Autamedica-Bricks-AR-Key') === 'canonical') return;
  }
  throw new Error(`empresa mobile-bricks did not resolve the production ${keyName} binding`);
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
