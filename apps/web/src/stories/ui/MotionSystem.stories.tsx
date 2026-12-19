import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { motionDuration, motionEasing } from '@autamedica/ui';
import {
  MotionProvider,
  MotionStatePanel,
} from '../../components/ui/motion/MotionPrimitives';
import { ButtonAM } from '../../components/ui/ButtonAM';
import { StateFeedback } from '../../components/ui/StateFeedback';
import { getI18n, type Locale } from '../../i18n/index';

interface MotionDemoProps {
  locale: Locale;
  reducedMotion: boolean;
}

function MotionSystemDemo({ locale, reducedMotion }: MotionDemoProps) {
  const { dict } = getI18n(locale);
  const [step, setStep] = useState<'loading' | 'error' | 'success'>('loading');

  return (
    <MotionProvider forceReducedMotion={reducedMotion}>
      <div className="w-full max-w-xl space-y-5 rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-6 text-[var(--au-text-primary)]">
        <div className="space-y-1">
          <h3 className="text-lg font-bold">
            {dict.ui.designSystem.sections.motionTitle}
          </h3>
          <p className="text-sm text-[var(--au-text-secondary)]">
            {reducedMotion
              ? dict.ui.designSystem.motion.reducedNotice
              : dict.ui.designSystem.motion.standardNotice}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-surface)] p-3">
            <span className="font-mono font-semibold text-[var(--au-info-text)]">
              fast · {motionDuration.fast.css}
            </span>
            <p className="mt-1 text-[var(--au-text-muted)]">
              {motionEasing.standard.css}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-surface)] p-3">
            <span className="font-mono font-semibold text-[var(--au-info-text)]">
              slow · {motionDuration.slow.css}
            </span>
            <p className="mt-1 text-[var(--au-text-muted)]">
              {motionEasing.editorial.css}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['loading', 'error', 'success'] as const).map((nextState) => (
            <ButtonAM
              key={nextState}
              size="sm"
              variant={step === nextState ? 'primary' : 'secondary'}
              locale={locale}
              onClick={() => setStep(nextState)}
            >
              {dict.ui.designSystem.stateTabs[nextState]}
            </ButtonAM>
          ))}
        </div>

        <MotionStatePanel
          stateKey={step}
          role="region"
          reducedMotion={reducedMotion}
        >
          <StateFeedback
            kind={step}
            locale={locale}
            compact
            reducedMotion={reducedMotion}
            action={
              step === 'error'
                ? {
                    label: dict.ui.states.retry,
                    onClick: () => setStep('success'),
                  }
                : undefined
            }
          />
        </MotionStatePanel>
      </div>
    </MotionProvider>
  );
}

const meta: Meta<typeof MotionSystemDemo> = {
  title: 'UI/MotionSystem',
  component: MotionSystemDemo,
  argTypes: {
    locale: {
      control: 'inline-radio',
      options: ['es', 'pt'],
    },
    reducedMotion: { control: 'boolean' },
  },
  args: {
    locale: 'es',
    reducedMotion: false,
  },
};

export default meta;
type Story = StoryObj<typeof MotionSystemDemo>;

export const StandardMotionES: Story = {
  args: { locale: 'es', reducedMotion: false },
};

export const StandardMotionPT: Story = {
  args: { locale: 'pt', reducedMotion: false },
};

export const ReducedMotionES: Story = {
  args: { locale: 'es', reducedMotion: true },
};

export const ReducedMotionPT: Story = {
  args: { locale: 'pt', reducedMotion: true },
};
