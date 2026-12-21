import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(CURRENT_DIR, '../../..');
const PAGES_ROOT = path.join(WEB_ROOT, 'src/pages');
const LAYOUTS_ROOT = path.join(WEB_ROOT, 'src/layouts');

const MAIN_LAYOUT_WRAPPERS = new Set([
  'Layout.astro',
  'PatientAppLayout.astro',
  'PrescriptionArticle.astro',
  'CountryPrescriptionLanding.astro',
]);

const ALT_LAYOUTS = new Set(['AuthLayout.astro', 'CallLayout.astro']);

function collectAstroFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectAstroFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.astro')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function resolveImportToFile(astroFilePath: string, specifier: string): string | null {
  const basePath = specifier.startsWith('@/')
    ? path.join(WEB_ROOT, 'src', specifier.slice(2))
    : path.resolve(path.dirname(astroFilePath), specifier);

  const candidates = [
    basePath,
    `${basePath}.tsx`,
    `${basePath}.ts`,
    `${basePath}.astro`,
    path.join(basePath, 'index.tsx'),
    path.join(basePath, 'index.ts'),
  ];

  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function extractClientIslands(astroFilePath: string, source: string): string[] {
  const importedModules = new Map<string, string>();
  const importRegex = /import\s+(?:(\w+)|\{([^}]+)\})\s+from\s+['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;

  while ((match = importRegex.exec(source)) !== null) {
    const defaultName = match[1];
    const namedBlock = match[2];
    const specifier = match[3];
    if (!specifier) continue;

    if (defaultName) {
      importedModules.set(defaultName, specifier);
    }
    if (namedBlock) {
      for (const rawPart of namedBlock.split(',')) {
        const cleaned = rawPart.trim();
        if (!cleaned) continue;
        const aliasParts = cleaned.split(/\s+as\s+/);
        const localName = (aliasParts[1] ?? aliasParts[0])?.trim();
        if (localName) {
          importedModules.set(localName, specifier);
        }
      }
    }
  }

  const clientTagRegex = /<([A-Z][A-Za-z0-9_]*)\b[^>]*\bclient:(?:load|visible|idle|media|only)\b/g;
  const uncoveredIslands: string[] = [];

  while ((match = clientTagRegex.exec(source)) !== null) {
    const componentName = match[1];
    if (!componentName || componentName === 'SentryInit') continue;

    const specifier = importedModules.get(componentName);
    if (!specifier) {
      uncoveredIslands.push(`${componentName} (unresolved import)`);
      continue;
    }

    const resolvedFile = resolveImportToFile(astroFilePath, specifier);
    if (!resolvedFile) {
      uncoveredIslands.push(`${componentName} -> ${specifier} (missing file)`);
      continue;
    }

    const componentSource = readFileSync(resolvedFile, 'utf8');
    const hasBoundary =
      componentSource.includes('ErrorBoundary') ||
      componentSource.includes('withErrorBoundary');

    if (!hasBoundary) {
      uncoveredIslands.push(`${componentName} (${path.relative(WEB_ROOT, resolvedFile)})`);
    }
  }

  return uncoveredIslands;
}

describe('Sentry coverage across Astro layouts and standalone pages', () => {
  it('keeps a single client Sentry config entrypoint', () => {
    expect(existsSync(path.join(WEB_ROOT, 'sentry.client.config.js'))).toBe(false);
    const clientConfig = readFileSync(path.join(WEB_ROOT, 'sentry.client.config.ts'), 'utf8');
    expect(clientConfig).toContain('initClientSentry');
  });

  it('wires SentryBootstrap and SentryInit into all shared layouts', () => {
    const layoutSource = readFileSync(path.join(LAYOUTS_ROOT, 'Layout.astro'), 'utf8');
    const authLayoutSource = readFileSync(path.join(LAYOUTS_ROOT, 'AuthLayout.astro'), 'utf8');
    const callLayoutSource = readFileSync(path.join(LAYOUTS_ROOT, 'CallLayout.astro'), 'utf8');
    const patientLayoutSource = readFileSync(path.join(LAYOUTS_ROOT, 'PatientAppLayout.astro'), 'utf8');

    for (const [name, src] of [
      ['Layout.astro', layoutSource],
      ['AuthLayout.astro', authLayoutSource],
      ['CallLayout.astro', callLayoutSource],
    ] as const) {
      expect(src, `${name} must render <SentryBootstrap />`).toContain('<SentryBootstrap');
      expect(src, `${name} must render <SentryInit client:load />`).toContain('<SentryInit');
    }

    expect(patientLayoutSource).toContain("from '@/layouts/Layout.astro'");
  });

  it('covers 100% of Astro pages (no uncovered standalone or alt-layout route)', () => {
    const pages = collectAstroFiles(PAGES_ROOT);
    expect(pages.length).toBeGreaterThan(200);

    const uncoveredPages: string[] = [];
    const uncoveredIslands: string[] = [];
    const hardcodedDsnPages: string[] = [];
    let mainLayoutCount = 0;
    let altLayoutCount = 0;
    let redirectOnlyCount = 0;
    let standaloneCount = 0;

    for (const pagePath of pages) {
      const relPath = path.relative(PAGES_ROOT, pagePath).replaceAll('\\', '/');
      const source = readFileSync(pagePath, 'utf8');

      if (/https:\/\/[a-f0-9]+@[^'"`\s]*ingest[^'"`\s]*sentry\.io/i.test(source)) {
        hardcodedDsnPages.push(relPath);
      }

      const layoutMatches = [...source.matchAll(/import\s+\w+\s+from\s+['"][^'"]*\/([^/'"]+\.astro)['"]/g)].map(
        (m) => m[1],
      );

      if (layoutMatches.some((name) => name && MAIN_LAYOUT_WRAPPERS.has(name))) {
        mainLayoutCount += 1;
        continue;
      }

      if (layoutMatches.some((name) => name && ALT_LAYOUTS.has(name))) {
        altLayoutCount += 1;
        const missing = extractClientIslands(pagePath, source);
        for (const item of missing) {
          uncoveredIslands.push(`${relPath}: ${item}`);
        }
        continue;
      }

      const hasHtmlMarkup = /<!doctype|<html\b/i.test(source);
      const isServerRedirectOnly = !hasHtmlMarkup && /\bAstro\.redirect\s*\(/.test(source);
      if (isServerRedirectOnly) {
        redirectOnlyCount += 1;
        continue;
      }

      standaloneCount += 1;
      const hasBootstrap =
        source.includes('SentryBootstrap') && /<SentryBootstrap\b/.test(source);
      if (!hasBootstrap) {
        uncoveredPages.push(relPath);
      }

      const missing = extractClientIslands(pagePath, source);
      for (const item of missing) {
        uncoveredIslands.push(`${relPath}: ${item}`);
      }
    }

    expect(hardcodedDsnPages, 'Pages must not hardcode Sentry DSN literals').toEqual([]);
    expect(
      uncoveredPages,
      'Every standalone Astro page without main layout must include <SentryBootstrap />',
    ).toEqual([]);
    expect(
      uncoveredIslands,
      'Every React island on standalone/alt-layout pages must be wrapped in ErrorBoundary',
    ).toEqual([]);

    expect(mainLayoutCount + altLayoutCount + redirectOnlyCount + standaloneCount).toBe(pages.length);
    expect(altLayoutCount).toBeGreaterThanOrEqual(11);
    expect(standaloneCount).toBeGreaterThanOrEqual(10);
  });
});
