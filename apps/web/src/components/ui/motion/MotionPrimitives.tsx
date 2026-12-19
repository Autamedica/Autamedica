'use client';

import { createContext, useContext } from 'react';
import type { JSX, ReactNode } from 'react';
import {
  MotionConfig,
  motion,
  useReducedMotion,
  type Transition,
  type Variants,
} from 'framer-motion';
import {
  motionDistance,
  motionDuration,
  motionEasing,
  reducedMotionTransition,
  type MotionDurationKey,
  type MotionEasingKey,
} from '@autamedica/ui';

export type MotionPreset = 'stateSwap' | 'feedback' | 'editorial' | 'micro';

const MotionOverrideContext = createContext<boolean>(false);

/**
 * Pure helper returning a WCAG-safe Framer Motion transition derived from
 * `@autamedica/ui` tokens. Collapses immediately to duration 0 when reduced motion is active.
 */
export function getMotionTransition(
  preset: MotionPreset = 'stateSwap',
  reduced = false,
): Transition {
  if (reduced) {
    return reducedMotionTransition;
  }

  const presetMap: Record<
    MotionPreset,
    { duration: MotionDurationKey; ease: MotionEasingKey }
  > = {
    micro: { duration: 'fast', ease: 'standard' },
    feedback: { duration: 'base', ease: 'standard' },
    stateSwap: { duration: 'moderate', ease: 'standard' },
    editorial: { duration: 'slow', ease: 'editorial' },
  };

  const selected = presetMap[preset];
  return {
    duration: motionDuration[selected.duration].sec,
    ease: [...motionEasing[selected.ease].tuple],
  };
}

/**
 * Generates state-panel variants without layout shifts or focus-blocking transforms.
 */
export function createStatePanelVariants(reduced = false): Variants {
  if (reduced) {
    return {
      initial: { opacity: 1, y: 0 },
      animate: { opacity: 1, y: 0, transition: reducedMotionTransition },
      exit: { opacity: 1, y: 0, transition: reducedMotionTransition },
    };
  }

  return {
    initial: { opacity: 0, y: motionDistance.subtle },
    animate: {
      opacity: 1,
      y: 0,
      transition: getMotionTransition('stateSwap', false),
    },
    exit: {
      opacity: 0,
      y: -motionDistance.subtle,
      transition: {
        duration: motionDuration.fast.sec,
        ease: [...motionEasing.exit.tuple],
      },
    },
  };
}

/**
 * Resolves effective reduced-motion preference combining OS media query,
 * ancestor MotionProvider override, and component-level override.
 */
export function useEffectiveReducedMotion(override?: boolean): boolean {
  const osReduced = Boolean(useReducedMotion());
  const contextReduced = useContext(MotionOverrideContext);
  return Boolean(override || contextReduced || osReduced);
}

export interface MotionProviderProps {
  children: ReactNode;
  forceReducedMotion?: boolean;
}

export function MotionProvider({
  children,
  forceReducedMotion = false,
}: MotionProviderProps): JSX.Element {
  return (
    <MotionOverrideContext.Provider value={forceReducedMotion}>
      <MotionConfig reducedMotion={forceReducedMotion ? 'always' : 'user'}>
        {children}
      </MotionConfig>
    </MotionOverrideContext.Provider>
  );
}

export interface MotionStatePanelProps {
  stateKey: string;
  children: ReactNode;
  id?: string;
  role?: 'tabpanel' | 'region';
  ariaLabelledBy?: string;
  theme?: 'light' | 'dark';
  reducedMotion?: boolean;
  className?: string;
}

export function MotionStatePanel({
  stateKey,
  children,
  id,
  role,
  ariaLabelledBy,
  theme,
  reducedMotion,
  className,
}: MotionStatePanelProps): JSX.Element {
  const effectiveReduced = useEffectiveReducedMotion(reducedMotion);
  const variants = createStatePanelVariants(effectiveReduced);

  return (
    <motion.div
      key={stateKey}
      id={id}
      role={role}
      aria-labelledby={ariaLabelledBy}
      data-au-theme={theme}
      data-motion-reduced={effectiveReduced ? 'true' : 'false'}
      variants={variants}
      initial={effectiveReduced ? false : 'initial'}
      animate="animate"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export interface MotionFeedbackContainerProps {
  children: ReactNode;
  role: 'status' | 'alert';
  ariaLive: 'polite' | 'assertive';
  ariaBusy?: boolean;
  animate?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

export function MotionFeedbackContainer({
  children,
  role,
  ariaLive,
  ariaBusy,
  animate = true,
  reducedMotion,
  className,
}: MotionFeedbackContainerProps): JSX.Element {
  const effectiveReduced = useEffectiveReducedMotion(reducedMotion);
  const skipAnimation = !animate || effectiveReduced;

  return (
    <motion.div
      role={role}
      aria-live={ariaLive}
      aria-busy={ariaBusy}
      data-motion-reduced={effectiveReduced ? 'true' : 'false'}
      initial={skipAnimation ? false : { opacity: 0, y: motionDistance.subtle }}
      animate={{ opacity: 1, y: 0 }}
      transition={getMotionTransition('feedback', skipAnimation)}
      className={className}
    >
      {children}
    </motion.div>
  );
}
