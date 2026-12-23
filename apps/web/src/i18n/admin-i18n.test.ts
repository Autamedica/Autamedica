import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { es, getI18n, pt } from './index';
import {
  ADMIN_NAV_ITEMS,
  getAdminBreadcrumbs,
  getVisibleAdminNavItems,
  resolveActiveAdminNavItem,
} from '../lib/admin/navigation';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_SRC_DIR = resolve(TEST_DIR, '..');

function collectLeafPaths(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      collectLeafPaths(item, `${prefix}[${index}]`),
    );
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value as Record<string, unknown>).flatMap(
      ([key, nested]) =>
        collectLeafPaths(nested, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [];
}

function getValueAtPath(root: unknown, path: string): unknown {
  const tokens = path.replace(/\[(\d+)\]/g, '.$1').split('.');
  let current: unknown = root;
  for (const token of tokens) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[token];
  }
  return current;
}

describe('Admin i18n PT/ES parity (Ref #1072)', () => {
  it('maintains 100% key parity between es.admin and pt.admin with non-empty strings', () => {
    const esPaths = collectLeafPaths(es.admin).sort();
    const ptPaths = collectLeafPaths(pt.admin).sort();

    expect(esPaths.length).toBeGreaterThan(100);
    const missingInPt = esPaths.filter((path) => !ptPaths.includes(path));
    const extraInPt = ptPaths.filter((path) => !esPaths.includes(path));

    expect(missingInPt).toEqual([]);
    expect(extraInPt).toEqual([]);

    for (const keyPath of esPaths) {
      const esVal = getValueAtPath(es.admin, keyPath);
      const ptVal = getValueAtPath(pt.admin, keyPath);
      expect(typeof esVal).toBe('string');
      expect(typeof ptVal).toBe('string');
      expect((esVal as string).trim().length).toBeGreaterThan(0);
      expect((ptVal as string).trim().length).toBeGreaterThan(0);
    }
  });

  it('maintains key parity for unauthorized admin page copy', () => {
    const esPaths = collectLeafPaths(es.pages.unauthorized).sort();
    const ptPaths = collectLeafPaths(pt.pages?.unauthorized).sort();

    expect(ptPaths).toEqual(esPaths);
    for (const keyPath of esPaths) {
      expect(String(getValueAtPath(es.pages.unauthorized, keyPath)).trim().length).toBeGreaterThan(0);
      expect(String(getValueAtPath(pt.pages?.unauthorized, keyPath)).trim().length).toBeGreaterThan(0);
    }
  });

  it('provides non-empty localized labels for every canonical nav item and core status', () => {
    const esDict = getI18n('es').dict;
    const ptDict = getI18n('pt').dict;

    for (const item of ADMIN_NAV_ITEMS) {
      expect(esDict.admin.nav[item.key].trim().length).toBeGreaterThan(0);
      expect(ptDict.admin.nav[item.key].trim().length).toBeGreaterThan(0);
    }

    const requiredStatuses = [
      'healthy',
      'degraded',
      'outage',
      'maintenance',
      'ready',
      'unavailable',
      'pending',
      'pending_payment',
      'approved',
      'refunded',
      'signed',
      'draft',
      'issued',
      'completed',
      'cancelled',
      'active',
      'inactive',
      'prospect',
      'qualified',
      'contacted',
      'meeting_scheduled',
      'proposal_sent',
      'won',
      'lost',
      'do_not_contact',
      'opt_out',
    ] as const;

    for (const status of requiredStatuses) {
      expect(esDict.admin.statuses[status].trim().length).toBeGreaterThan(0);
      expect(ptDict.admin.statuses[status].trim().length).toBeGreaterThan(0);
    }
  });
});

describe('Admin canonical navigation and breadcrumbs (Ref #1072)', () => {
  it('defines unique keys and unique canonical routes with no duplicates', () => {
    const keys = ADMIN_NAV_ITEMS.map((item) => item.key);
    const hrefs = ADMIN_NAV_ITEMS.map((item) => item.href);

    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('gates executive route visibility by role flag', () => {
    const restricted = getVisibleAdminNavItems(false).map((item) => item.href);
    const full = getVisibleAdminNavItems(true).map((item) => item.href);

    expect(restricted).not.toContain('/admin/executive');
    expect(full).toContain('/admin/executive');
    expect(restricted).toContain('/admin/b2c-whatsapp');
    expect(restricted).toContain('/admin/investors');
  });

  it('resolves active modules accurately including trailing slashes and subpaths', () => {
    expect(resolveActiveAdminNavItem('/admin')?.key).toBe('home');
    expect(resolveActiveAdminNavItem('/admin/')?.key).toBe('home');
    expect(resolveActiveAdminNavItem('/admin/doctors')?.key).toBe('doctors');
    expect(resolveActiveAdminNavItem('/admin/doctors/')?.key).toBe('doctors');
    expect(resolveActiveAdminNavItem('/admin/doctors/123?tab=license')?.key).toBe('doctors');
    expect(resolveActiveAdminNavItem('/admin/b2c-whatsapp')?.key).toBe('b2cWhatsapp');
  });

  it('builds breadcrumbs with home and current module', () => {
    expect(getAdminBreadcrumbs('/admin')).toEqual([
      { key: 'home', href: '/admin', current: true },
    ]);
    expect(getAdminBreadcrumbs('/admin/finance')).toEqual([
      { key: 'home', href: '/admin', current: false },
      { key: 'finance', href: '/admin/finance', current: true },
    ]);
  });
});

describe('Admin shell wiring and branding contract (Ref #1072)', () => {
  const authenticatedPages = [
    'index.astro',
    'executive.astro',
    'governance.astro',
    'doctors.astro',
    'growth.astro',
    'crm.astro',
    'b2c-whatsapp.astro',
    'telemedicine.astro',
    'patients.astro',
    'clinical.astro',
    'finance.astro',
    'investors.astro',
  ];

  it('wires AdminHeader and getI18n into every authenticated admin page without duplicate navs', () => {
    for (const page of authenticatedPages) {
      const source = readFileSync(resolve(WEB_SRC_DIR, 'pages/admin', page), 'utf8');
      expect(source).toContain('AdminHeader');
      expect(source).toContain('getI18n');
      expect(source).not.toContain('<nav');
      expect(source).not.toContain('Cerrar sesión');
      expect(source).not.toContain('Volver a Admin');
      expect(source).not.toContain('Finance Hub');
    }

    const unauthorized = readFileSync(resolve(WEB_SRC_DIR, 'pages/admin/unauthorized.astro'), 'utf8');
    expect(unauthorized).toContain('getI18n');
    expect(unauthorized).not.toContain('Cerrar Sesión');
  });

  it('avoids rendering duplicate AdminPreferencesBar inside child dashboards', () => {
    for (const component of ['ExecutiveKpiDashboard.tsx', 'OperationalGovernanceCenter.tsx']) {
      const source = readFileSync(resolve(WEB_SRC_DIR, 'components/admin', component), 'utf8');
      expect(source).not.toContain('AdminPreferencesBar');
    }
  });

  it('uses white and sky #0ea5e9 branding without decorative cyan/amber/navy classes in shared admin shell', () => {
    for (const file of [
      'components/admin/AdminHeader.astro',
      'components/admin/AdminPreferencesBar.tsx',
    ]) {
      const source = readFileSync(resolve(WEB_SRC_DIR, file), 'utf8');
      expect(source).toContain('#0ea5e9');
      expect(source).not.toMatch(/\b(bg|text|border)-(cyan|amber|indigo|violet|navy)-/);
    }
  });

  it('enforces single formatting contract: zero raw toLocale date/time or raw Intl.NumberFormat in admin components', () => {
    const adminComponentsDir = resolve(WEB_SRC_DIR, 'components/admin');
    const files = readdirSync(adminComponentsDir).filter((file) => file.endsWith('.tsx'));

    expect(files.length).toBeGreaterThan(15);
    for (const file of files) {
      const source = readFileSync(resolve(adminComponentsDir, file), 'utf8');
      expect(source, `${file} must use AdminTimestamp/operator-context instead of raw toLocale*`).not.toMatch(
        /\.toLocale(String|DateString|TimeString)\(/,
      );
      expect(source, `${file} must use formatAdminCurrency/formatAdminNumber instead of raw Intl.NumberFormat`).not.toContain(
        'new Intl.NumberFormat(',
      );
    }
  });

  it('passes initialLocale and preserves query string in auth redirect on every authenticated admin page', () => {
    for (const page of authenticatedPages) {
      const source = readFileSync(resolve(WEB_SRC_DIR, 'pages/admin', page), 'utf8');
      expect(source, `${page} must pass initialLocale={locale}`).toContain('initialLocale={locale}');
      expect(source, `${page} must preserve Astro.url.search in returnTo`).toContain('Astro.url.search');
    }
  });

  it('exposes IANA timezone selector, operating country selector, and context-preserving links in AdminPreferencesBar', () => {
    const barSource = readFileSync(resolve(WEB_SRC_DIR, 'components/admin/AdminPreferencesBar.tsx'), 'utf8');
    expect(barSource).toContain('ADMIN_TIMEZONE_OPTIONS');
    expect(barSource).toContain('buildAdminModuleHref');
    expect(barSource).toContain('admin-mobile-nav-drawer');
  });
});
