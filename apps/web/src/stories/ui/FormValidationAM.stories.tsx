import type { Meta, StoryObj } from '@storybook/react';
import { ButtonAM } from '../../components/ui/ButtonAM';
import { InputAM } from '../../components/ui/InputAM';
import { getI18n, type Locale } from '../../i18n/index';

interface FormShowcaseProps {
  locale: Locale;
  darkSurface?: boolean;
}

function FormValidationShowcase({ locale, darkSurface = false }: FormShowcaseProps) {
  const { dict } = getI18n(locale);
  const forms = dict.ui.forms;
  const states = dict.ui.states;

  return (
    <div
      data-au-theme={darkSurface ? 'dark' : 'light'}
      lang={locale === 'pt' ? 'pt-BR' : 'es-AR'}
      className="w-full max-w-md space-y-5 rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-6 text-[var(--au-text-primary)]"
    >
      <InputAM
        locale={locale}
        required
        label={forms.emailLabel}
        placeholder={forms.emailPlaceholder}
        hint={forms.emailHint}
        defaultValue="correo-invalido"
        error={forms.invalidEmail}
        readOnly
      />
      <InputAM
        locale={locale}
        required
        label={forms.documentLabel}
        placeholder={forms.documentPlaceholder}
        hint={forms.documentHint}
        defaultValue={forms.documentPlaceholder}
        success={states.validationValid}
        readOnly
      />
      <InputAM
        locale={locale}
        label={forms.notesLabel}
        value={forms.notesPlaceholder}
        disabled
        readOnly
      />
      <div className="flex flex-wrap items-start gap-3">
        <ButtonAM locale={locale} variant="primary">
          {forms.submit}
        </ButtonAM>
        <ButtonAM locale={locale} variant="primary" loading>
          {forms.submit}
        </ButtonAM>
        <ButtonAM
          locale={locale}
          variant="secondary"
          disabled
          disabledReason={states.disabledReason}
        >
          {forms.reset}
        </ButtonAM>
      </div>
    </div>
  );
}

const meta: Meta<typeof FormValidationShowcase> = {
  title: 'UI/FormValidationAM',
  component: FormValidationShowcase,
  argTypes: {
    locale: {
      control: 'inline-radio',
      options: ['es', 'pt'],
    },
    darkSurface: { control: 'boolean' },
  },
  args: {
    locale: 'es',
    darkSurface: false,
  },
};

export default meta;
type Story = StoryObj<typeof FormValidationShowcase>;

export const SpanishValidationStates: Story = {
  args: { locale: 'es', darkSurface: false },
};

export const PortugueseValidationStates: Story = {
  args: { locale: 'pt', darkSurface: false },
};

export const ClinicalDarkValidationStates: Story = {
  args: { locale: 'pt', darkSurface: true },
};
