// @vitest-environment happy-dom
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  motionDuration,
  motionEasing,
  motionTokens,
  reducedMotionTransition,
  semanticTokens,
} from '@autamedica/ui';
import { es, getI18n, pt } from '@/i18n/index';
import {
  formatLocalCurrency,
  formatLocalDate,
  formatPlural,
} from '@/i18n/formatters';
import { ButtonAM } from '@/components/ui/ButtonAM';
import { InputAM } from '@/components/ui/InputAM';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingState } from '@/components/ui/LoadingState';
import { SkeletonDashboard } from '@/components/ui/Skeleton';
import { StateFeedback } from '@/components/ui/StateFeedback';
import {
  createStatePanelVariants,
  getMotionTransition,
} from '@/components/ui/motion/MotionPrimitives';
import { DesignSystemWorkbench } from '@/components/ui/design-system/DesignSystemWorkbench';
import { FlowPrototypes } from '@/components/ui/design-system/FlowPrototypes';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(TEST_DIR, '../../..');
const REPO_ROOT = resolve(WEB_ROOT, '../..');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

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

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  );
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Design System Senior — Phase 2 Semantic Tokens & WCAG 2.1 AA Contrast', () => {
  it('enforces WCAG AA contrast ratios across light clinical surfaces', () => {
    const t = semanticTokens.light;
    expect(contrastRatio(t.textPrimary, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.textSecondary, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.textMuted, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.accentOnAction, t.accentAction)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.successText, t.successSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.warningText, t.warningSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.dangerText, t.dangerSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.infoText, t.infoSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.disabledText, t.disabledSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.borderInteractive, t.bg)).toBeGreaterThanOrEqual(3.0);
  });

  it('enforces WCAG AA contrast ratios across scoped dark video-call surfaces', () => {
    const t = semanticTokens.dark;
    expect(contrastRatio(t.textPrimary, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.textSecondary, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.accentOnAction, t.accentAction)).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(t.successText, t.successSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.warningText, t.warningSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.dangerText, t.dangerSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.infoText, t.infoSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.disabledText, t.disabledSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.borderInteractive, t.bg)).toBeGreaterThanOrEqual(3.0);
  });
});

describe('Design System Senior — ES/PT i18n Parity & Local Formatters', () => {
  it('maintains 100% key parity between es.ui and pt.ui with non-empty strings', () => {
    const esPaths = collectLeafPaths(es.ui);
    const ptPaths = collectLeafPaths(pt.ui);

    expect(esPaths.length).toBeGreaterThan(60);
    expect(ptPaths).toEqual(esPaths);

    for (const keyPath of esPaths) {
      const esVal = getValueAtPath(es.ui, keyPath);
      const ptVal = getValueAtPath(pt.ui, keyPath);
      expect(typeof esVal).toBe('string');
      expect(typeof ptVal).toBe('string');
      expect((esVal as string).trim().length).toBeGreaterThan(0);
      expect((ptVal as string).trim().length).toBeGreaterThan(0);
    }
  });

  it('formats plurals, dates, and regional currency accurately in ES and PT', () => {
    const esForms = {
      zero: getI18n('es').dict.ui.designSystem.prototypes.patientCountZero,
      one: getI18n('es').dict.ui.designSystem.prototypes.patientCountOne,
      other: getI18n('es').dict.ui.designSystem.prototypes.patientCountOther,
    };
    expect(formatPlural('es', 0, esForms)).toBe('Sin consultas programadas');
    expect(formatPlural('es', 1, esForms)).toBe('1 consulta programada');
    expect(formatPlural('es', 3, esForms)).toBe('3 consultas programadas');

    const ptForms = {
      zero: getI18n('pt').dict.ui.designSystem.prototypes.patientCountZero,
      one: getI18n('pt').dict.ui.designSystem.prototypes.patientCountOne,
      other: getI18n('pt').dict.ui.designSystem.prototypes.patientCountOther,
    };
    expect(formatPlural('pt', 0, ptForms)).toBe('Nenhuma consulta agendada');
    expect(formatPlural('pt', 1, ptForms)).toBe('1 consulta agendada');
    expect(formatPlural('pt', 4, ptForms)).toBe('4 consultas agendadas');

    expect(formatLocalDate('es', '2026-12-19T14:00:00Z')).toContain('2026');
    expect(formatLocalDate('pt', '2026-12-19T14:00:00Z')).toContain('2026');
    expect(formatLocalDate('es', 'not-a-date')).toBe('');

    const ars = formatLocalCurrency('es', 25000);
    const brl = formatLocalCurrency('pt', 79);
    expect(ars).toContain('$');
    expect(brl).toContain('R$');
  });
});

describe('Design System Senior — Components, States & Accessibility (happy-dom)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    document.body.removeChild(container);
  });

  it('renders StateFeedback error with assertive alert role and working retry button in ES and PT', async () => {
    const onRetry = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(StateFeedback, {
          kind: 'error',
          locale: 'pt',
          action: { label: 'Tentar novamente', onClick: onRetry },
        }),
      );
    });

    const alertNode = container.querySelector('[role="alert"]');
    expect(alertNode).toBeTruthy();
    expect(alertNode?.getAttribute('aria-live')).toBe('assertive');
    expect(container.textContent).toContain('Não foi possível carregar estas informações');

    const retryBtn = container.querySelector('button');
    expect(retryBtn?.className).toContain('min-h-[44px]');

    await act(async () => {
      retryBtn?.click();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders loading, skeleton, and error legacy adapters with aria-live and localized defaults', async () => {
    await act(async () => {
      root.render(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(LoadingState, { locale: 'pt' }),
          React.createElement(SkeletonDashboard, { locale: 'pt' }),
          React.createElement(ErrorState, { locale: 'pt', onRetry: vi.fn() }),
        ),
      );
    });

    expect(container.querySelectorAll('[role="status"]').length).toBe(2);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(container.textContent).toContain('Carregando...');
    expect(container.textContent).toContain('Tentar novamente');
  });

  it('associates label, hint, error, and aria-invalid properly in InputAM', async () => {
    await act(async () => {
      root.render(
        React.createElement(InputAM, {
          locale: 'es',
          required: true,
          label: 'Correo electrónico',
          hint: 'Recibirás confirmaciones aquí.',
          error: 'Correo inválido',
        }),
      );
    });

    const input = container.querySelector('input');
    const label = container.querySelector('label');
    const errorNode = container.querySelector('[role="alert"]');

    expect(input).toBeTruthy();
    expect(label?.getAttribute('for')).toBe(input?.id);
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(input?.getAttribute('aria-required')).toBe('true');
    expect(input?.getAttribute('aria-describedby')).toContain(`${input?.id}-hint`);
    expect(input?.getAttribute('aria-describedby')).toContain(`${input?.id}-error`);
    expect(errorNode?.textContent).toBe('Correo inválido');
  });

  it('announces ButtonAM loading and disabledReason via aria-busy and aria-describedby', async () => {
    await act(async () => {
      root.render(
        React.createElement(
          'div',
          null,
          React.createElement(ButtonAM, { loading: true, locale: 'pt' }, 'Salvar'),
          React.createElement(
            ButtonAM,
            { disabled: true, locale: 'es', disabledReason: 'Completá el formulario.' },
            'Enviar',
          ),
        ),
      );
    });

    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons[0]?.getAttribute('aria-busy')).toBe('true');
    expect(buttons[0]?.disabled).toBe(true);
    expect(buttons[0]?.textContent).toContain('Carregando...');

    const describedId = buttons[1]?.getAttribute('aria-describedby');
    expect(describedId).toBeTruthy();
    const reasonEl = describedId ? document.getElementById(describedId) : null;
    expect(reasonEl?.textContent).toBe('Completá el formulario.');
  });

  it('renders DesignSystemWorkbench with landmarks, ES/PT toggle, theme/viewport controls, and keyboard tab navigation', async () => {
    await act(async () => {
      root.render(React.createElement(DesignSystemWorkbench, { initialLocale: 'es' }));
    });

    expect(container.querySelector('a.skip-nav')?.getAttribute('href')).toBe('#ds-main');
    expect(container.querySelector('header')).toBeTruthy();
    expect(container.querySelector('nav')).toBeTruthy();
    expect(container.querySelector('main#ds-main')).toBeTruthy();
    expect(container.querySelector('footer')).toBeTruthy();
    expect(container.textContent).toContain('Sistema de Diseño AutaMedica');

    // Switch locale to PT
    const ptButton = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'PT',
    );
    expect(ptButton).toBeTruthy();
    await act(async () => {
      ptButton?.click();
    });
    expect(container.textContent).toContain('Sistema de Design AutaMedica');
    expect(container.textContent).toContain('Matriz interativa de estados');

    // Toggle dark surface
    const darkToggle = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Superfície clínica escura'),
    );
    await act(async () => {
      darkToggle?.click();
    });
    expect(container.querySelector('[data-au-theme="dark"]')).toBeTruthy();

    // Toggle mobile viewport preview
    const mobileToggle = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('375px'),
    );
    await act(async () => {
      mobileToggle?.click();
    });
    expect(container.querySelector('[data-viewport-mode="mobile"]')).toBeTruthy();

    // Keyboard navigation across state tabs (error -> ArrowRight -> success)
    const errorTab = container.querySelector('#ds-state-tab-error') as HTMLButtonElement | null;
    expect(errorTab?.getAttribute('aria-selected')).toBe('true');
    await act(async () => {
      errorTab?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
    });
    expect(container.querySelector('#ds-state-tab-success')?.getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('drives navigable FlowPrototypes across auth validation, patient booking, doctor rx, and dark videocall', async () => {
    await act(async () => {
      root.render(React.createElement(FlowPrototypes, { locale: 'pt', initialFlow: 'auth' }));
    });

    // Trigger validation error on empty auth form
    const authSubmit = container.querySelector('button[type="submit"]') as HTMLButtonElement | null;
    await act(async () => {
      authSubmit?.click();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Informe um e-mail institucional ou pessoal válido.',
    );

    // Fill valid email and confirm
    const authInput = container.querySelector('input[type="email"]') as HTMLInputElement | null;
    expect(authInput).toBeTruthy();
    await act(async () => {
      if (authInput) setNativeInputValue(authInput, 'medica@autamedica.com.br');
    });
    await act(async () => {
      authSubmit?.click();
    });
    expect(container.textContent).toContain('Acesso validado para o perfil selecionado.');

    // Navigate to patient booking tab and confirm slot
    const patientTab = container.querySelector('#ds-proto-tab-patient') as HTMLButtonElement | null;
    await act(async () => {
      patientTab?.click();
    });
    expect(container.textContent).toContain('1 consulta agendada');
    expect(container.textContent).toContain('R$');

    const confirmBookingBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Confirmar teleconsulta'),
    );
    await act(async () => {
      confirmBookingBtn?.click();
    });
    expect(container.textContent).toContain('2 consultas agendadas');

    // Navigate to videocall dark surface and trigger offline banner
    const videoTab = container.querySelector('#ds-proto-tab-videocall') as HTMLButtonElement | null;
    await act(async () => {
      videoTab?.click();
    });
    expect(container.querySelector('#ds-proto-panel-videocall')?.getAttribute('data-au-theme')).toBe(
      'dark',
    );

    const offlineBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Simular queda de rede'),
    );
    await act(async () => {
      offlineBtn?.click();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Sem conexão com a internet',
    );
  });

  it('toggles Reduced Motion in DesignSystemWorkbench and propagates data-motion-reduced without blocking keyboard tabs', async () => {
    await act(async () => {
      root.render(React.createElement(DesignSystemWorkbench, { initialLocale: 'pt' }));
    });

    expect(container.querySelector('[data-motion-mode="standard"]')).toBeTruthy();

    const reducedToggle = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Reduzir movimento'),
    );
    expect(reducedToggle).toBeTruthy();

    await act(async () => {
      reducedToggle?.click();
    });

    expect(container.querySelector('[data-motion-mode="reduced"]')).toBeTruthy();
    expect(container.querySelector('[data-motion-reduced="true"]')).toBeTruthy();
    expect(container.textContent).toContain(
      'Modo de movimento reduzido ativo: todas as transições são resolvidas em 0 ms.',
    );

    const errorTab = container.querySelector('#ds-state-tab-error') as HTMLButtonElement | null;
    await act(async () => {
      errorTab?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
    });
    expect(container.querySelector('#ds-state-tab-success')?.getAttribute('aria-selected')).toBe(
      'true',
    );
  });
});

describe('Design System Senior — Motion Tokens & Reduced Motion WCAG Contract', () => {
  it('exposes calibrated clinical motion tokens and collapses to 0ms under reduced motion', () => {
    expect(motionDuration.instant.ms).toBe(0);
    expect(motionDuration.fast.ms).toBe(150);
    expect(motionDuration.base.ms).toBe(200);
    expect(motionDuration.moderate.ms).toBe(260);
    expect(motionDuration.slow.ms).toBe(320);
    expect(motionEasing.standard.tuple).toHaveLength(4);
    expect(motionEasing.editorial.tuple).toHaveLength(4);
    expect(motionTokens.reduced).toEqual(reducedMotionTransition);
    expect(reducedMotionTransition.duration).toBe(0);

    const standardTransition = getMotionTransition('stateSwap', false);
    const reducedTransition = getMotionTransition('stateSwap', true);
    expect(standardTransition).toMatchObject({ duration: 0.26 });
    expect(reducedTransition).toEqual({ duration: 0 });

    const reducedVariants = createStatePanelVariants(true);
    expect(reducedVariants.initial).toEqual({ opacity: 1, y: 0 });
    expect(reducedVariants.animate).toEqual({
      opacity: 1,
      y: 0,
      transition: reducedMotionTransition,
    });
  });

  it('mirrors motion custom properties and prefers-reduced-motion reset in globals.css', () => {
    const css = readFileSync(resolve(WEB_ROOT, 'src/styles/globals.css'), 'utf8');
    expect(css).toContain('--au-duration-fast: 150ms;');
    expect(css).toContain('--au-duration-moderate: 260ms;');
    expect(css).toContain('--au-ease-standard: cubic-bezier(0.16, 1, 0.3, 1);');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('--au-duration-fast: 0ms;');
  });
});

describe('Design System Senior — Figma Code Connect Readiness', () => {
  it('defines figma.config.json with documented single placeholders and zero fabricated Figma URLs', () => {
    const configPath = resolve(REPO_ROOT, 'figma.config.json');
    expect(existsSync(configPath)).toBe(true);

    const parsed = JSON.parse(readFileSync(configPath, 'utf8')) as {
      codeConnect: {
        parser: string;
        include: string[];
        documentUrlSubstitutions: Record<string, string>;
      };
    };

    expect(parsed.codeConnect.parser).toBe('react');
    expect(parsed.codeConnect.include).toContain(
      'apps/web/src/components/ui/figma/**/*.figma.tsx',
    );

    const expectedKeys = [
      '<FIGMA_BUTTON_AM>',
      '<FIGMA_INPUT_AM>',
      '<FIGMA_STATE_FEEDBACK>',
      '<FIGMA_SKELETON>',
      '<FIGMA_WORKBENCH>',
    ];

    for (const key of expectedKeys) {
      const value = parsed.codeConnect.documentUrlSubstitutions[key];
      expect(typeof value).toBe('string');
      expect(value.startsWith('REPLACE_WITH_FIGMA_FILE_URL?node-id=REPLACE_NODE_ID_')).toBe(true);
      expect(value).not.toMatch(/figma\.com\/(file|design)\//i);
    }
  });

  it('ships typed @figma/code-connect ambient definitions and 5 declarative *.figma.tsx mappings', () => {
    const dtsPath = resolve(WEB_ROOT, 'src/types/figma-code-connect.d.ts');
    expect(existsSync(dtsPath)).toBe(true);
    const dtsSource = readFileSync(dtsPath, 'utf8');
    expect(dtsSource).toContain("declare module '@figma/code-connect'");
    expect(dtsSource).not.toMatch(/\bany\b/);

    const figmaFiles = [
      { file: 'ButtonAM.figma.tsx', placeholder: '<FIGMA_BUTTON_AM>' },
      { file: 'InputAM.figma.tsx', placeholder: '<FIGMA_INPUT_AM>' },
      { file: 'StateFeedback.figma.tsx', placeholder: '<FIGMA_STATE_FEEDBACK>' },
      { file: 'Skeleton.figma.tsx', placeholder: '<FIGMA_SKELETON>' },
      { file: 'DesignSystemWorkbench.figma.tsx', placeholder: '<FIGMA_WORKBENCH>' },
    ];

    for (const entry of figmaFiles) {
      const fullPath = resolve(WEB_ROOT, 'src/components/ui/figma', entry.file);
      expect(existsSync(fullPath)).toBe(true);
      const source = readFileSync(fullPath, 'utf8');
      expect(source).toContain("import figma from '@figma/code-connect';");
      expect(source).toContain('figma.connect(');
      expect(source).toContain(entry.placeholder);
      expect(source).not.toMatch(/figma\.com\/(file|design)\//i);
    }
  });
});
