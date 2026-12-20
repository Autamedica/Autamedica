import figma from '@figma/code-connect';
import { InputAM } from '../InputAM';

const FIGMA_INPUT_AM_URL = '<FIGMA_INPUT_AM>';

figma.connect(InputAM, FIGMA_INPUT_AM_URL, {
  props: {
    label: figma.string('Label'),
    placeholder: figma.string('Placeholder'),
    hint: figma.boolean('Show Hint', {
      true: figma.string('Hint'),
      false: undefined,
    }),
    error: figma.boolean('Has Error', {
      true: figma.string('Error Message'),
      false: undefined,
    }),
    success: figma.boolean('Has Success', {
      true: figma.string('Success Message'),
      false: undefined,
    }),
    required: figma.boolean('Required'),
    disabled: figma.boolean('Disabled'),
    locale: figma.enum('Locale', {
      ES: 'es',
      PT: 'pt',
    }),
  },
  example: ({
    label,
    placeholder,
    hint,
    error,
    success,
    required,
    disabled,
    locale,
  }) => (
    <InputAM
      label={label}
      placeholder={placeholder}
      hint={hint}
      error={error}
      success={success}
      required={required}
      disabled={disabled}
      locale={locale}
    />
  ),
});

figma.connect(InputAM, FIGMA_INPUT_AM_URL, {
  variant: { Locale: 'ES', State: 'Error' },
  example: () => (
    <InputAM
      locale="es"
      type="email"
      required
      label="Correo electrónico"
      placeholder="nombre@ejemplo.com"
      hint="Recibirás las confirmaciones de tus turnos."
      error="Ingresá un correo electrónico válido."
    />
  ),
});

figma.connect(InputAM, FIGMA_INPUT_AM_URL, {
  variant: { Locale: 'PT', State: 'Success' },
  example: () => (
    <InputAM
      locale="pt"
      type="text"
      inputMode="numeric"
      required
      label="CPF"
      placeholder="000.000.000-00"
      hint="Usado para emissão da receita digital."
      success="Campo validado"
    />
  ),
});
