import figma from '@figma/code-connect';
import { DesignSystemWorkbench } from '../design-system/DesignSystemWorkbench';
import { FlowPrototypes } from '../design-system/FlowPrototypes';

const FIGMA_WORKBENCH_URL = '<FIGMA_WORKBENCH>';

figma.connect(DesignSystemWorkbench, FIGMA_WORKBENCH_URL, {
  props: {
    initialLocale: figma.enum('Locale', {
      ES: 'es',
      PT: 'pt',
    }),
    initialTheme: figma.enum('Theme', {
      Light: 'light',
      Dark: 'dark',
    }),
    initialViewport: figma.enum('Viewport', {
      Desktop: 'desktop',
      Mobile: 'mobile',
    }),
    initialReducedMotion: figma.boolean('Reduced Motion'),
  },
  example: ({
    initialLocale,
    initialTheme,
    initialViewport,
    initialReducedMotion,
  }) => (
    <DesignSystemWorkbench
      initialLocale={initialLocale}
      initialTheme={initialTheme}
      initialViewport={initialViewport}
      initialReducedMotion={initialReducedMotion}
    />
  ),
});

figma.connect(FlowPrototypes, FIGMA_WORKBENCH_URL, {
  variant: { Section: 'Prototypes' },
  props: {
    locale: figma.enum('Locale', {
      ES: 'es',
      PT: 'pt',
    }),
    initialFlow: figma.enum('Flow', {
      Auth: 'auth',
      Patient: 'patient',
      Doctor: 'doctor',
      VideoCall: 'videocall',
    }),
  },
  example: ({ locale, initialFlow }) => (
    <FlowPrototypes locale={locale} initialFlow={initialFlow} />
  ),
});
