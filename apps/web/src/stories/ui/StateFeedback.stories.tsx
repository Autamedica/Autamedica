import type { Meta, StoryObj } from '@storybook/react';
import { StateFeedback } from '../../components/ui/StateFeedback';

const meta: Meta<typeof StateFeedback> = {
  title: 'UI/StateFeedback',
  component: StateFeedback,
  argTypes: {
    kind: {
      control: 'select',
      options: ['loading', 'empty', 'error', 'success', 'offline', 'forbidden'],
    },
    locale: {
      control: 'inline-radio',
      options: ['es', 'pt'],
    },
    compact: { control: 'boolean' },
  },
  args: {
    kind: 'error',
    locale: 'es',
    compact: false,
  },
  decorators: [
    (Story) => (
      <div style={{ width: '480px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof StateFeedback>;

export const LoadingES: Story = {
  args: { kind: 'loading', locale: 'es' },
};

export const EmptyPT: Story = {
  args: {
    kind: 'empty',
    locale: 'pt',
    action: { label: 'Criar novo registro', onClick: () => undefined },
  },
};

export const ErrorWithRetryES: Story = {
  args: {
    kind: 'error',
    locale: 'es',
    action: { label: 'Reintentar', onClick: () => undefined },
  },
};

export const ErrorWithRetryPT: Story = {
  args: {
    kind: 'error',
    locale: 'pt',
    action: { label: 'Tentar novamente', onClick: () => undefined },
  },
};

export const SuccessES: Story = {
  args: { kind: 'success', locale: 'es' },
};

export const OfflineAndForbiddenMatrix: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: '760px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  render: () => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <StateFeedback
        kind="offline"
        locale="es"
        action={{ label: 'Reintentar', onClick: () => undefined }}
      />
      <StateFeedback
        kind="forbidden"
        locale="pt"
        action={{ label: 'Voltar ao painel principal', href: '/' }}
      />
    </div>
  ),
};

export const ClinicalDarkSurface: Story = {
  render: () => (
    <div data-au-theme="dark" className="rounded-2xl bg-[var(--au-bg)] p-6">
      <StateFeedback
        kind="offline"
        locale="es"
        action={{ label: 'Reintentar', onClick: () => undefined }}
      />
    </div>
  ),
};
