import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const keyName = 'PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY';

export function canonicalPublicKey(settings) {
  const binding = settings?.result?.deployment_configs?.production?.env_vars?.[keyName];
  const key = typeof binding?.value === 'string' ? binding.value.trim() : '';
  if (settings?.success !== true || settings.result?.name !== 'autamedica-web' ||
      binding?.type !== 'plain_text' || !key) {
    throw new Error(`autamedica-web production requires non-empty plain_text ${keyName}`);
  }
  return key;
}

export function withBricksBinding(toml, key) {
  const section = /^\[env\.production\.vars\][ \t]*$/m;
  if (!section.test(toml) || toml.includes(keyName)) {
    throw new Error('Unexpected Wrangler production vars configuration');
  }
  return toml.replace(section, heading => `${heading}\n${keyName} = ${JSON.stringify(key)}`);
}

export async function verifyRuntime(request = fetch, pause = sleep) {
  // Request the same public SSR page as the Android WebView. No SDK or payment runs.
  for (let attempt = 0; attempt < 6; attempt++) {
    await pause(5000);
    const url = new URL('https://www.autamedica.com/payments/mobile-bricks');
    url.search = `amountMinor=3800000&currency=ARS&locale=es-AR&probe=${Date.now()}`;
    const response = await request(url, {
      redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    await response?.body?.cancel();
    if (response?.status === 200 && response.headers.get('X-Autamedica-Bricks-AR-Key') === 'canonical') return;
  }
  throw new Error(`mobile-bricks did not resolve the production ${keyName} binding`);
}

async function main(mode) {
  if (mode === 'runtime') return verifyRuntime();
  if (mode !== 'check' && mode !== 'prepare') throw new Error('Expected check, prepare or runtime');

  let settings;
  try {
    settings = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    // Never print the Cloudflare response or JSON parser excerpts.
    throw new Error('Cannot read Cloudflare Pages configuration');
  }
  const key = canonicalPublicKey(settings);
  if (mode === 'prepare') {
    // Wrangler owns production vars. Keep the binding for www only, never in the shared build.
    const config = 'apps/web/wrangler.toml';
    const updated = withBricksBinding(readFileSync(config, 'utf8'), key);
    copyFileSync(config, join(process.env.RUNNER_TEMP, 'wrangler-before-bricks.toml'));
    writeFileSync(config, updated);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]).catch(error => {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  });
}
