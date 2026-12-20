/**
 * AutaMedica Design Tokens — Motion System
 *
 * Calibrated for calm, high-trust clinical interfaces.
 * Framework-agnostic tokens shared between CSS custom properties,
 * Tailwind utilities, and Framer Motion primitives.
 */

export const motionDuration = {
  instant: { ms: 0, sec: 0, css: '0ms' },
  fast: { ms: 150, sec: 0.15, css: '150ms' },
  base: { ms: 200, sec: 0.2, css: '200ms' },
  moderate: { ms: 260, sec: 0.26, css: '260ms' },
  slow: { ms: 320, sec: 0.32, css: '320ms' },
  deliberate: { ms: 450, sec: 0.45, css: '450ms' },
} as const

export const motionEasing = {
  standard: {
    tuple: [0.16, 1, 0.3, 1] as const,
    css: 'cubic-bezier(0.16, 1, 0.3, 1)',
  },
  editorial: {
    tuple: [0.25, 0.46, 0.45, 0.94] as const,
    css: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
  },
  exit: {
    tuple: [0.4, 0, 1, 1] as const,
    css: 'cubic-bezier(0.4, 0, 1, 1)',
  },
  linear: {
    tuple: [0, 0, 1, 1] as const,
    css: 'linear',
  },
} as const

export const motionSpring = {
  gentle: { type: 'spring' as const, stiffness: 220, damping: 28, mass: 0.9 },
  snappy: { type: 'spring' as const, stiffness: 360, damping: 30, mass: 0.8 },
  tactile: { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.7 },
} as const

export const motionDistance = {
  none: 0,
  subtle: 6,
  panel: 10,
  sheet: 18,
} as const

export const reducedMotionTransition = {
  duration: 0,
} as const

export const motionTokens = {
  duration: motionDuration,
  easing: motionEasing,
  spring: motionSpring,
  distance: motionDistance,
  reduced: reducedMotionTransition,
} as const

export type MotionDurationKey = keyof typeof motionDuration
export type MotionEasingKey = keyof typeof motionEasing
export type MotionSpringKey = keyof typeof motionSpring
export type MotionTokens = typeof motionTokens
