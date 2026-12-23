import type { TranslationDict } from '../../i18n/es';
import { buildAdminModuleHref } from './operator-context';

export { buildAdminModuleHref };
export type AdminNavKey = keyof TranslationDict['admin']['nav'];

export interface AdminNavItem {
  key: AdminNavKey;
  href: string;
  requiresExecutive?: boolean;
  primary?: boolean;
}

/**
 * Canonical navigation registry for the admin portal.
 * One destination per function with no duplicate routes.
 */
export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  { key: 'home', href: '/admin', primary: true },
  { key: 'executive', href: '/admin/executive', requiresExecutive: true, primary: true },
  { key: 'governance', href: '/admin/governance', primary: true },
  { key: 'doctors', href: '/admin/doctors', primary: true },
  { key: 'growth', href: '/admin/growth' },
  { key: 'crm', href: '/admin/crm' },
  { key: 'b2cWhatsapp', href: '/admin/b2c-whatsapp' },
  { key: 'telemedicine', href: '/admin/telemedicine' },
  { key: 'patients', href: '/admin/patients' },
  { key: 'clinical', href: '/admin/clinical' },
  { key: 'finance', href: '/admin/finance' },
  { key: 'investors', href: '/admin/investors' },
] as const;

export function getVisibleAdminNavItems(canViewExecutive: boolean): AdminNavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) => !item.requiresExecutive || canViewExecutive);
}

/**
 * Normalizes trailing slashes and strips query/hash segments while preserving `/`.
 */
export function normalizeAdminPath(pathname: string): string {
  const clean = pathname.split('?')[0]?.split('#')[0] ?? '';
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.slice(0, -1);
  }
  return clean || '/';
}

/**
 * Resolves the active canonical admin module for a pathname.
 * `/admin` matches strictly so subpages only highlight their own module.
 */
export function resolveActiveAdminNavItem(pathname: string): AdminNavItem | undefined {
  const normalized = normalizeAdminPath(pathname);
  if (normalized === '/admin') {
    return ADMIN_NAV_ITEMS.find((item) => item.href === '/admin');
  }
  return ADMIN_NAV_ITEMS.find(
    (item) =>
      item.href !== '/admin' &&
      (normalized === item.href || normalized.startsWith(`${item.href}/`)),
  );
}

export interface AdminBreadcrumb {
  key: AdminNavKey;
  href: string;
  current: boolean;
}

/**
 * Builds breadcrumbs using the canonical admin navigation registry.
 */
export function getAdminBreadcrumbs(pathname: string): AdminBreadcrumb[] {
  const active = resolveActiveAdminNavItem(pathname);
  if (!active || active.href === '/admin') {
    return [{ key: 'home', href: '/admin', current: true }];
  }
  return [
    { key: 'home', href: '/admin', current: false },
    { key: active.key, href: active.href, current: true },
  ];
}
