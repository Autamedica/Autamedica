import type { Meta, StoryObj } from '@storybook/react';
import { DesignSystemWorkbench } from '../../components/ui/design-system/DesignSystemWorkbench';
import { FlowPrototypes } from '../../components/ui/design-system/FlowPrototypes';

const meta: Meta<typeof DesignSystemWorkbench> = {
  title: 'UI/DesignSystemWorkbench',
  component: DesignSystemWorkbench,
  parameters: {
    layout: 'fullscreen',
  },
  argTypes: {
    initialLocale: {
      control: 'inline-radio',
      options: ['es', 'pt'],
    },
    initialTheme: {
      control: 'inline-radio',
      options: ['light', 'dark'],
    },
    initialViewport: {
      control: 'inline-radio',
      options: ['desktop', 'mobile'],
    },
  },
  args: {
    initialLocale: 'es',
    initialTheme: 'light',
    initialViewport: 'desktop',
  },
};

export default meta;
type Story = StoryObj<typeof DesignSystemWorkbench>;

export const WorkbenchESDesktop: Story = {
  args: {
    initialLocale: 'es',
    initialTheme: 'light',
    initialViewport: 'desktop',
  },
};

export const WorkbenchPTDesktop: Story = {
  args: {
    initialLocale: 'pt',
    initialTheme: 'light',
    initialViewport: 'desktop',
  },
};

export const WorkbenchESMobile375: Story = {
  args: {
    initialLocale: 'es',
    initialTheme: 'light',
    initialViewport: 'mobile',
  },
};

export const WorkbenchPTMobile375: Story = {
  args: {
    initialLocale: 'pt',
    initialTheme: 'light',
    initialViewport: 'mobile',
  },
};

export const WorkbenchClinicalDark: Story = {
  args: {
    initialLocale: 'es',
    initialTheme: 'dark',
    initialViewport: 'desktop',
  },
};

export const WorkbenchReducedMotionPT: Story = {
  args: {
    initialLocale: 'pt',
    initialTheme: 'light',
    initialViewport: 'desktop',
    initialReducedMotion: true,
  },
};

export const FlowPrototypesPatientPT: Story = {
  render: () => (
    <div className="mx-auto max-w-3xl p-6">
      <FlowPrototypes locale="pt" initialFlow="patient" />
    </div>
  ),
};

export const FlowPrototypesDoctorES: Story = {
  render: () => (
    <div className="mx-auto max-w-3xl p-6">
      <FlowPrototypes locale="es" initialFlow="doctor" />
    </div>
  ),
};

export const FlowPrototypesVideoCallDarkPT: Story = {
  render: () => (
    <div className="mx-auto max-w-3xl p-6">
      <FlowPrototypes locale="pt" initialFlow="videocall" />
    </div>
  ),
};
