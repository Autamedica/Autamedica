// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PublicProfileEditor } from './PublicProfileEditor';

function buildPayload(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      id: 'doc-social-1',
      care_country: 'AR',
      first_name: 'Ana',
      last_name: 'López',
      avatar_url: null,
      specialty: 'Clínica Médica',
      subspecialty: null,
      bio: 'Atención clínica integral.',
      years_experience: 6,
      education: [],
      certifications: [],
      clinical_focus_areas: [],
      professional_experience: [],
      academic_activity: [],
      public_profile_enabled: true,
      public_profile_slug: 'ana-lopez',
      public_profile_accepts_consultations: true,
      public_profile_headline: null,
      public_profile_published_at: null,
      public_profile_updated_at: null,
      social_links: {
        facebook: null,
        linkedin: null,
        instagram: null,
      },
      social_links_public_consent: false,
      ...overrides,
    },
  };
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body };
}

async function flush() {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function setInputValue(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('PublicProfileEditor social links and consent (#1407)', () => {
  let container: HTMLDivElement;
  let root: Root;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn(async () => jsonResponse(buildPayload()));
    vi.stubGlobal('fetch', fetchMock);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    document.body.removeChild(container);
    vi.unstubAllGlobals();
  });

  it('normalizes valid links, enforces consent checkbox, allows deleting a link, and submits clean PATCH payload', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          buildPayload({
            social_links: {
              facebook: 'https://www.facebook.com/dra.ana.inicial',
              linkedin: null,
              instagram: null,
            },
            social_links_public_consent: false,
          }),
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          buildPayload({
            social_links: {
              facebook: null,
              linkedin: 'https://www.linkedin.com/in/dra-ana-lopez',
              instagram: 'https://www.instagram.com/dra.ana.lopez',
            },
            social_links_public_consent: true,
          }),
        ),
      );

    await act(async () => {
      root.render(React.createElement(PublicProfileEditor, { locale: 'es' }));
    });
    await flush();

    const fbInput = container.querySelector<HTMLInputElement>('#social-facebook');
    const liInput = container.querySelector<HTMLInputElement>('#social-linkedin');
    const igInput = container.querySelector<HTMLInputElement>('#social-instagram');
    const consentBox = container.querySelector<HTMLInputElement>('#social-links-public-consent');

    expect(fbInput?.value).toBe('https://www.facebook.com/dra.ana.inicial');
    expect(consentBox?.checked).toBe(false);

    // Delete existing Facebook link via clear button
    const clearFbBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Borrar enlace de Facebook"]',
    );
    expect(clearFbBtn).not.toBeNull();
    await act(async () => {
      clearFbBtn?.click();
    });
    expect(fbInput?.value).toBe('');

    // Add LinkedIn and Instagram URLs with tracking params and check explicit consent
    await act(async () => {
      if (liInput) {
        setInputValue(liInput, 'linkedin.com/in/dra-ana-lopez/?utm_source=share');
      }
      if (igInput) {
        setInputValue(igInput, 'https://www.instagram.com/Dra.Ana.Lopez/?igsh=abc');
      }
      consentBox?.click();
    });

    await act(async () => {
      liInput?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      igInput?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    expect(liInput?.value).toBe('https://www.linkedin.com/in/dra-ana-lopez');
    expect(igInput?.value).toBe('https://www.instagram.com/dra.ana.lopez');
    expect(consentBox?.checked).toBe(true);

    const form = container.querySelector<HTMLFormElement>('form');
    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const patchCall = fetchMock.mock.calls[1];
    expect(patchCall?.[0]).toBe('/api/doctors/public-profile');
    const sentBody = JSON.parse(String((patchCall?.[1] as RequestInit)?.body ?? '{}')) as {
      social_links: { facebook: string | null; linkedin: string | null; instagram: string | null };
      social_links_public_consent: boolean;
    };
    expect(sentBody.social_links).toEqual({
      facebook: null,
      linkedin: 'https://www.linkedin.com/in/dra-ana-lopez',
      instagram: 'https://www.instagram.com/dra.ana.lopez',
    });
    expect(sentBody.social_links_public_consent).toBe(true);
    expect(container.textContent).toContain('Cambios guardados.');
  });

  it('rejects foreign-domain or invalid social URLs inline without calling PATCH', async () => {
    await act(async () => {
      root.render(React.createElement(PublicProfileEditor, { locale: 'es' }));
    });
    await flush();

    const liInput = container.querySelector<HTMLInputElement>('#social-linkedin');
    await act(async () => {
      if (liInput) {
        setInputValue(liInput, 'https://example.com/in/falso');
      }
    });

    const form = container.querySelector<HTMLFormElement>('form');
    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const fieldError = container.querySelector('#social-linkedin-error');
    expect(fieldError).not.toBeNull();
    expect(fieldError?.textContent).toContain('LinkedIn');
    expect(liInput?.getAttribute('aria-invalid')).toBe('true');
  });
});
