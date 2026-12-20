import figma from '@figma/code-connect';
import { StateFeedback } from '../StateFeedback';

const FIGMA_STATE_FEEDBACK_URL = '<FIGMA_STATE_FEEDBACK>';

figma.connect(StateFeedback, FIGMA_STATE_FEEDBACK_URL, {
  props: {
    kind: figma.enum('Kind', {
      Loading: 'loading',
      Empty: 'empty',
      Error: 'error',
      Success: 'success',
      Offline: 'offline',
      Forbidden: 'forbidden',
    }),
    locale: figma.enum('Locale', {
      ES: 'es',
      PT: 'pt',
    }),
    compact: figma.boolean('Compact'),
    animate: figma.boolean('Animate'),
    reducedMotion: figma.boolean('Reduced Motion'),
    title: figma.boolean('Custom Title', {
      true: figma.string('Title'),
      false: undefined,
    }),
    description: figma.boolean('Custom Description', {
      true: figma.string('Description'),
      false: undefined,
    }),
  },
  example: ({
    kind,
    locale,
    compact,
    animate,
    reducedMotion,
    title,
    description,
  }) => (
    <StateFeedback
      kind={kind}
      locale={locale}
      compact={compact}
      animate={animate}
      reducedMotion={reducedMotion}
      title={title}
      description={description}
    />
  ),
});

figma.connect(StateFeedback, FIGMA_STATE_FEEDBACK_URL, {
  variant: { Kind: 'Error', Locale: 'ES' },
  example: () => (
    <StateFeedback
      kind="error"
      locale="es"
      action={{ label: 'Reintentar', onClick: () => undefined }}
    />
  ),
});

figma.connect(StateFeedback, FIGMA_STATE_FEEDBACK_URL, {
  variant: { Kind: 'Offline', Locale: 'PT' },
  example: () => (
    <StateFeedback
      kind="offline"
      locale="pt"
      reducedMotion
      action={{ label: 'Tentar novamente', onClick: () => undefined }}
    />
  ),
});
