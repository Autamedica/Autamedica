import figma from '@figma/code-connect';
import { ButtonAM } from '../ButtonAM';

const FIGMA_BUTTON_AM_URL = '<FIGMA_BUTTON_AM>';

figma.connect(ButtonAM, FIGMA_BUTTON_AM_URL, {
  props: {
    variant: figma.enum('Variant', {
      Primary: 'primary',
      Secondary: 'secondary',
      Ghost: 'ghost',
      Danger: 'danger',
    }),
    size: figma.enum('Size', {
      Small: 'sm',
      Medium: 'md',
      Large: 'lg',
    }),
    fullWidth: figma.boolean('Full Width'),
    loading: figma.boolean('Loading'),
    disabled: figma.boolean('Disabled'),
    locale: figma.enum('Locale', {
      ES: 'es',
      PT: 'pt',
    }),
    disabledReason: figma.boolean('Show Disabled Reason', {
      true: figma.string('Disabled Reason'),
      false: undefined,
    }),
    label: figma.string('Label'),
  },
  example: ({
    variant,
    size,
    fullWidth,
    loading,
    disabled,
    locale,
    disabledReason,
    label,
  }) => (
    <ButtonAM
      variant={variant}
      size={size}
      fullWidth={fullWidth}
      loading={loading}
      disabled={disabled}
      locale={locale}
      disabledReason={disabledReason}
    >
      {label}
    </ButtonAM>
  ),
});

figma.connect(ButtonAM, FIGMA_BUTTON_AM_URL, {
  variant: { Locale: 'ES', State: 'Loading' },
  example: () => (
    <ButtonAM variant="primary" size="md" locale="es" loading>
      Guardar cambios
    </ButtonAM>
  ),
});

figma.connect(ButtonAM, FIGMA_BUTTON_AM_URL, {
  variant: { Locale: 'PT', State: 'Disabled' },
  example: () => (
    <ButtonAM
      variant="primary"
      size="md"
      locale="pt"
      disabled
      disabledReason="Preencha os campos obrigatórios para continuar."
    >
      Salvar alterações
    </ButtonAM>
  ),
});
