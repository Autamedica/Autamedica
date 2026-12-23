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

function extractClientIslands(
  astroFilePath: string,
  source: string,
  resolveFile: (astroPath: string, specifier: string) => string | null = resolveImportToFile,
  readComponentSource: (resolvedPath: string) => string = (p) => readFileSync(p, 'utf8'),
): string[] {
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

    const resolvedFile = resolveFile(astroFilePath, specifier);
    if (!resolvedFile) {
      uncoveredIslands.push(`${componentName} -> ${specifier} (missing file)`);
      continue;
    }

    const componentSource = readComponentSource(resolvedFile);
    const hasBoundary =
      componentSource.includes('ErrorBoundary') ||
      componentSource.includes('withErrorBoundary');

    if (!hasBoundary) {
      uncoveredIslands.push(`${componentName} (${path.relative(WEB_ROOT, resolvedFile)})`);
    }
  }

  return uncoveredIslands;
}

interface PageCoverageAudit {
  category: 'main-layout' | 'alt-layout' | 'redirect-only' | 'standalone';
  hasHardcodedDsn: boolean;
  hasSentryBootstrap: boolean;
  uncoveredIslands: string[];
}

function analyzeAstroPageSource(
  pagePath: string,
  source: string,
  resolveFile: (astroPath: string, specifier: string) => string | null = resolveImportToFile,
  readComponentSource: (resolvedPath: string) => string = (p) => readFileSync(p, 'utf8'),
): PageCoverageAudit {
  const hasHardcodedDsn = /https:\/\/[a-f0-9]+@[^'"`\s]*ingest[^'"`\s]*sentry\.io/i.test(source);
  const layoutMatches = [
    ...source.matchAll(/import\s+\w+\s+from\s+['"][^'"]*\/([^/'"]+\.astro)['"]/g),
  ].map((m) => m[1]);

  if (layoutMatches.some((name) => name && MAIN_LAYOUT_WRAPPERS.has(name))) {
    return {
      category: 'main-layout',
      hasHardcodedDsn,
      hasSentryBootstrap: true,
      uncoveredIslands: [],
    };
  }

  if (layoutMatches.some((name) => name && ALT_LAYOUTS.has(name))) {
    return {
      category: 'alt-layout',
      hasHardcodedDsn,
      hasSentryBootstrap: true,
      uncoveredIslands: extractClientIslands(pagePath, source, resolveFile, readComponentSource),
    };
  }

  const hasHtmlMarkup = /<!doctype|<html\b/i.test(source);
  const isServerRedirectOnly = !hasHtmlMarkup && /\bAstro\.redirect\s*\(/.test(source);
  if (isServerRedirectOnly) {
    return {
      category: 'redirect-only',
      hasHardcodedDsn,
      hasSentryBootstrap: true,
      uncoveredIslands: [],
    };
  }

  const hasSentryBootstrap =
    source.includes('SentryBootstrap') && /<SentryBootstrap\b/.test(source);

  return {
    category: 'standalone',
    hasHardcodedDsn,
    hasSentryBootstrap,
    uncoveredIslands: extractClientIslands(pagePath, source, resolveFile, readComponentSource),
  };
}

describe('Sentry coverage across Astro layouts and standalone pages', () => {
  it('keeps a single client Sentry config entrypoint', () => {
    expect(existsSync(path.join(WEB_ROOT, 'sentry.client.config.js'))).toBe(false);
    const clientConfig = readFileSync(path.join(WEB_ROOT, 'sentry.client.config.ts'), 'utf8');
    expect(clientConfig).toContain('initClientSentry');
  });

  it('wires SentryBootstrap and SentryInit into every shared layout in src/layouts', () => {
    const layoutFiles = collectAstroFiles(LAYOUTS_ROOT)
      .map((fullPath) => path.basename(fullPath))
      .filter((name) => name !== 'SentryBootstrap.astro');

    expect(layoutFiles.length).toBeGreaterThanOrEqual(4);

    const uncoveredLayouts: string[] = [];
    for (const name of layoutFiles) {
      const src = readFileSync(path.join(LAYOUTS_ROOT, name), 'utf8');
      const wrapsMainLayout = /from\s+['"][^'"]*Layout\.astro['"]/.test(src);
      if (wrapsMainLayout) {
        continue;
      }

      const hasBootstrap = src.includes('<SentryBootstrap');
      const hasInit = src.includes('<SentryInit');
      if (!hasBootstrap || !hasInit) {
        uncoveredLayouts.push(name);
      }
    }

    expect(
      uncoveredLayouts,
      'Every Astro layout must render <SentryBootstrap /> and <SentryInit /> (or wrap Layout.astro)',
    ).toEqual([]);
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
      const audit = analyzeAstroPageSource(pagePath, source);

      if (audit.hasHardcodedDsn) {
        hardcodedDsnPages.push(relPath);
      }

      if (audit.category === 'main-layout') {
        mainLayoutCount += 1;
        continue;
      }

      if (audit.category === 'alt-layout') {
        altLayoutCount += 1;
        for (const item of audit.uncoveredIslands) {
          uncoveredIslands.push(`${relPath}: ${item}`);
        }
        continue;
      }

      if (audit.category === 'redirect-only') {
        redirectOnlyCount += 1;
        continue;
      }

      standaloneCount += 1;
      if (!audit.hasSentryBootstrap) {
        uncoveredPages.push(relPath);
      }
      for (const item of audit.uncoveredIslands) {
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
    // farmacia/[pharmacyId]/express.astro now redirects to /farmacia/solicitar (Ref #1059),
    // leaving 5 AuthLayout + 5 CallLayout pages.
    expect(altLayoutCount).toBeGreaterThanOrEqual(10);
    expect(standaloneCount).toBeGreaterThanOrEqual(11);
  });

  it('fails the inventory check for a new standalone page until SentryBootstrap and ErrorBoundary are added', () => {
    const fakePagePath = path.join(PAGES_ROOT, 'new-standalone-route.astro');
    const fakeComponentPath = path.join(WEB_ROOT, 'src/components/FakeIsland.tsx');

    const uncoveredPageSource = `
      <!doctype html>
      <html><head><title>New</title></head><body><main>Hello</main></body></html>
    `;
    const uncoveredAudit = analyzeAstroPageSource(fakePagePath, uncoveredPageSource);
    expect(uncoveredAudit.category).toBe('standalone');
    expect(uncoveredAudit.hasSentryBootstrap).toBe(false);

    const uncoveredIslandPageSource = `
      ---
      import SentryBootstrap from '@/layouts/SentryBootstrap.astro';
      import { FakeIsland } from '@/components/FakeIsland';
      ---
      <!doctype html>
      <html><head><SentryBootstrap layout="standalone" /></head><body><FakeIsland client:load /></body></html>
    `;
    const uncoveredIslandAudit = analyzeAstroPageSource(
      fakePagePath,
      uncoveredIslandPageSource,
      () => fakeComponentPath,
      () => 'export function FakeIsland() { return <div />; }',
    );
    expect(uncoveredIslandAudit.hasSentryBootstrap).toBe(true);
    expect(uncoveredIslandAudit.uncoveredIslands).toEqual([
      'FakeIsland (src/components/FakeIsland.tsx)',
    ]);

    const coveredAudit = analyzeAstroPageSource(
      fakePagePath,
      uncoveredIslandPageSource,
      () => fakeComponentPath,
      () => 'export const FakeIsland = withErrorBoundary(function Inner() { return <div />; });',
    );
    expect(coveredAudit.hasSentryBootstrap).toBe(true);
    expect(coveredAudit.uncoveredIslands).toEqual([]);
  });
});
