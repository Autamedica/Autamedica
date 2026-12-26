// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchApiMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api-client', () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      public readonly status: number,
    ) {
      super(message);
      this.name = 'ApiError';
    }
  },
  fetchApi: (...args: unknown[]) => fetchApiMock(...args),
}));

import { AdminPreferencesBar } from './AdminPreferencesBar';
import {
  DoctorAdminDashboard,
  parseDoctorDashboardUrlFilters,
} from './DoctorAdminDashboard';

describe('/admin/doctors SSR/client hydration consistency (Ref #1282)', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  let consoleErrorCalls: unknown[][] = [];
  let restoreConsoleError: (() => void) | null = null;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    window.localStorage.clear();
    document.cookie = 'au-locale=; path=/; max-age=0';
    document.cookie = 'au-admin-tz=; path=/; max-age=0';
    document.cookie = 'au-admin-country=; path=/; max-age=0';
    window.history.replaceState({}, '', '/admin/doctors');

    fetchApiMock.mockReset();
    fetchApiMock.mockResolvedValue({
      items: [],
      qaScope: 'real_only',
      qaIncluded: false,
      qaExcludedCount: 0,
      sanitation: {
        totalAccounts: 0,
        realTotal: 0,
        qaTotal: 0,
        realMissingCountry: 0,
        qaExpired: 0,
      },
      actorRole: 'admin',
      canMutateCountryQa: true,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    consoleErrorCalls = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      consoleErrorCalls.push(args);
    });
    restoreConsoleError = () => spy.mockRestore();

    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) {
      const activeRoot = root;
      root = null;
      await act(async () => {
        activeRoot.unmount();
      });
    }
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    restoreConsoleError?.();
    restoreConsoleError = null;
    window.history.replaceState({}, '', '/admin/doctors');
  });

  function assertNoHydrationErrors(recoverableErrors: unknown[]) {
    expect(recoverableErrors).toEqual([]);
    const hydrationWarnings = consoleErrorCalls
      .flat()
      .filter((arg) => /hydrat/i.test(String(arg)));
    expect(hydrationWarnings).toEqual([]);
  }

  it('hydrates AdminPreferencesBar without mismatch even when SSR and client cross a minute boundary', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Reproduce exact Sentry event boundary: SSR at 08:51:59.900Z -> client hydration at 08:52:00.200Z
    vi.setSystemTime(new Date('2026-12-25T08:51:59.900Z'));

    const props = {
      initialLocale: 'es' as const,
      initialTimeZone: 'America/Argentina/Buenos_Aires',
      initialCountry: 'AR' as const,
      currentPath: '/admin/doctors',
      canViewExecutive: true,
    };

    const ssrHtml = renderToString(createElement(AdminPreferencesBar, props));
    expect(ssrHtml).toContain('--:--');
    expect(ssrHtml).not.toContain('05:51');

    vi.setSystemTime(new Date('2026-12-25T08:52:00.200Z'));
    container.innerHTML = ssrHtml;

    const recoverableErrors: unknown[] = [];
    await act(async () => {
      root = hydrateRoot(container, createElement(AdminPreferencesBar, props), {
        onRecoverableError: (err) => {
          recoverableErrors.push(err);
        },
      });
    });

    assertNoHydrationErrors(recoverableErrors);
    expect(container.textContent).toContain('05:52');
    expect(container.textContent).toContain('UTC-3');
  });

  it('hydrates DoctorAdminDashboard cleanly when initialFilters are passed from SSR with active URL params', async () => {
    const query = '?q=garcia&sisa=pending_review&status=active&qaScope=all&country=BR';
    window.history.replaceState({}, '', `/admin/doctors${query}`);

    const initialFilters = parseDoctorDashboardUrlFilters(query);
    expect(initialFilters).toEqual({
      searchQuery: 'garcia',
      sisaFilter: 'pending_review',
      statusFilter: 'active',
      qaScope: 'all',
      countryFilter: 'BR',
    });

    const props = { initialLocale: 'es' as const, initialFilters };
    const ssrHtml = renderToString(createElement(DoctorAdminDashboard, props));
    container.innerHTML = ssrHtml;

    const recoverableErrors: unknown[] = [];
    await act(async () => {
      root = hydrateRoot(container, createElement(DoctorAdminDashboard, props), {
        onRecoverableError: (err) => {
          recoverableErrors.push(err);
        },
      });
    });

    assertNoHydrationErrors(recoverableErrors);
    expect(container.querySelector<HTMLInputElement>('#search')?.value).toBe('garcia');
    expect(container.querySelector<HTMLSelectElement>('#sisa-filter')?.value).toBe('pending_review');
    expect(container.querySelector<HTMLSelectElement>('#status-filter')?.value).toBe('active');
    expect(container.querySelector<HTMLSelectElement>('#doctor-qa-scope')?.value).toBe('all');
    expect(container.querySelector<HTMLSelectElement>('#doctor-country-filter')?.value).toBe('BR');
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(fetchApiMock).toHaveBeenCalledWith('/api/admin/doctors?qaScope=all&withMeta=1');
  });

  it('hydrates DoctorAdminDashboard without mismatch when mounted without initialFilters and restores URL filters post-hydration', async () => {
    // SSR renders with default state
    window.history.replaceState({}, '', '/admin/doctors');
    const ssrHtml = renderToString(
      createElement(DoctorAdminDashboard, { initialLocale: 'es' }),
    );

    // Client loads with populated URL query params (e.g., navigation from AdminPreferencesBar)
    const query = '?q=silva&sisa=pending_review&status=active&qaScope=all&country=BR';
    window.history.replaceState({}, '', `/admin/doctors${query}`);
    container.innerHTML = ssrHtml;

    const recoverableErrors: unknown[] = [];
    await act(async () => {
      root = hydrateRoot(
        container,
        createElement(DoctorAdminDashboard, { initialLocale: 'es' }),
        {
          onRecoverableError: (err) => {
            recoverableErrors.push(err);
          },
        },
      );
    });

    assertNoHydrationErrors(recoverableErrors);
    expect(container.querySelector<HTMLInputElement>('#search')?.value).toBe('silva');
    expect(container.querySelector<HTMLSelectElement>('#sisa-filter')?.value).toBe('pending_review');
    expect(container.querySelector<HTMLSelectElement>('#status-filter')?.value).toBe('active');
    expect(container.querySelector<HTMLSelectElement>('#doctor-qa-scope')?.value).toBe('all');
    expect(container.querySelector<HTMLSelectElement>('#doctor-country-filter')?.value).toBe('BR');
    expect(container.querySelector('[role="status"]')).not.toBeNull();

    const finalParams = new URLSearchParams(window.location.search);
    expect(finalParams.get('q')).toBe('silva');
    expect(finalParams.get('sisa')).toBe('pending_review');
    expect(finalParams.get('status')).toBe('active');
    expect(finalParams.get('qaScope')).toBe('all');
    expect(finalParams.get('country')).toBe('BR');
    expect(fetchApiMock).toHaveBeenCalledTimes(1);
    expect(fetchApiMock).toHaveBeenCalledWith('/api/admin/doctors?qaScope=all&withMeta=1');
  });
});
