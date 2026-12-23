// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savePatientLocale } from '@/lib/auth/service';
import { LanguageSwitcher } from './LanguageSwitcher';

const updateUser = vi.hoisted(() => vi.fn());
vi.mock('@autamedica/auth', () => ({
  createBrowserClient: () => ({ auth: { updateUser } }),
  resetAuthCircuitBreaker: vi.fn(),
}));

describe('Signed-in patient language switch (#1059)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    updateUser.mockReset();
    document.cookie = 'au-locale=pt; path=/';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(createElement(LanguageSwitcher, { currentLocale: 'pt', onSave: savePatientLocale }));
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    document.cookie = 'au-locale=; path=/; max-age=0';
  });

  it('persists even the current language explicitly without writing a care country', async () => {
    updateUser.mockResolvedValue({ error: null });
    await act(async () => { container.querySelector<HTMLButtonElement>('button[lang="pt-BR"]')?.click(); });
    expect(updateUser).toHaveBeenCalledWith({ data: { patient_locale: 'pt' } });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('button:disabled')).toBeNull();
  });

  it('retains the previous UI and cookie if saving the selected language fails', async () => {
    updateUser.mockResolvedValue({ error: new Error('write failed') });
    await act(async () => { container.querySelector<HTMLButtonElement>('button[lang="es"]')?.click(); });
    expect(updateUser).toHaveBeenCalledWith({ data: { patient_locale: 'es' } });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Não foi possível');
    expect(document.cookie).toContain('au-locale=pt');
    expect(container.querySelector('[aria-pressed="true"]')?.textContent).toBe('PT');
  });
});
