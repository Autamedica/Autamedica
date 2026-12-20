/**
 * AutaMedica Design Tokens — Color Palette
 *
 * White surfaces, black text, and one saturated sky-blue accent
 * shared across portals.
 */

export const colors = {
  /* ── Primary (blue — trust, calm, professionalism) ── */
  primary: {
    50: '#F0F9FF',
    100: '#E0F2FE',
    200: '#BAE6FD',
    300: '#7DD3FC',
    400: '#38BDF8',
    500: '#0EA5E9',
    600: '#0284C7',
    700: '#0369A1',
    800: '#075985',
    900: '#0C4A6E',
  },

  /* ── Role accents (unified) ── */
  doctor: {
    50: '#F0F9FF',
    100: '#E0F2FE',
    200: '#BAE6FD',
    400: '#38BDF8',
    500: '#0EA5E9',
    600: '#0284C7',
    700: '#0369A1',
  },
  patient: {
    50: '#F0F9FF',
    100: '#E0F2FE',
    200: '#BAE6FD',
    400: '#38BDF8',
    500: '#0EA5E9',
    600: '#0284C7',
    700: '#0369A1',
  },

  /* ── Surfaces ── */
  surface: {
    white: '#FFFFFF',
    50: '#F8FBFF',
    100: '#F1F7FD',
    200: '#DCE9F5',
    300: '#C5D6E6',
    400: '#8AA0B8',
    500: '#64748B',
    600: '#475569',
    700: '#334155',
    800: '#0F172A',
    900: '#050505',
  },

  /* ── Semantic ── */
  success: { light: '#D1FAE5', DEFAULT: '#10B981', dark: '#065F46' },
  warning: { light: '#FEF3C7', DEFAULT: '#F59E0B', dark: '#92400E' },
  danger: { light: '#FEE2E2', DEFAULT: '#EF4444', dark: '#991B1B' },
  info: { light: '#E0F2FE', DEFAULT: '#0EA5E9', dark: '#0369A1' },

  /* ── Text ── */
  text: {
    primary: '#050505',
    secondary: '#475569',
    tertiary: '#94A3B8',
    inverse: '#FFFFFF',
  },

  /* ── Dark mode (video call surfaces) ── */
  dark: {
    bg: '#0F172A',
    surface: '#1E293B',
    elevated: '#334155',
    border: '#475569',
  },
} as const

/**
 * Semantic state and surface tokens verified against WCAG 2.1 AA contrast.
 * Light clinical pure-white theme is the default; dark scope is reserved
 * for low-glare clinical surfaces such as live telemedicine calls.
 */
export const semanticTokens = {
  light: {
    bg: '#FFFFFF',
    surface: '#F8FBFF',
    surfaceHover: '#EEF6FF',
    border: '#CBD5E1',
    borderInteractive: '#64748B',
    textPrimary: '#050505',
    textSecondary: '#334155',
    textMuted: '#475569',
    accent: '#0EA5E9',
    accentAction: '#0369A1',
    accentActionHover: '#075985',
    accentOnAction: '#FFFFFF',
    focusRing: '#0369A1',
    successSurface: '#F0FDF4',
    successBorder: '#BBF7D0',
    successText: '#15803D',
    warningSurface: '#FFFBEB',
    warningBorder: '#FDE68A',
    warningText: '#92400E',
    dangerSurface: '#FEF2F2',
    dangerBorder: '#FECACA',
    dangerText: '#B91C1C',
    infoSurface: '#F0F9FF',
    infoBorder: '#BAE6FD',
    infoText: '#0369A1',
    disabledSurface: '#F1F5F9',
    disabledBorder: '#CBD5E1',
    disabledText: '#475569',
  },
  dark: {
    bg: '#0F172A',
    surface: '#1E293B',
    surfaceHover: '#334155',
    border: '#475569',
    borderInteractive: '#94A3B8',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#38BDF8',
    accentAction: '#0284C7',
    accentActionHover: '#0369A1',
    accentOnAction: '#FFFFFF',
    focusRing: '#38BDF8',
    successSurface: '#052E16',
    successBorder: '#166534',
    successText: '#86EFAC',
    warningSurface: '#451A03',
    warningBorder: '#92400E',
    warningText: '#FDE68A',
    dangerSurface: '#450A0A',
    dangerBorder: '#991B1B',
    dangerText: '#FCA5A5',
    infoSurface: '#082F49',
    infoBorder: '#075985',
    infoText: '#7DD3FC',
    disabledSurface: '#1E293B',
    disabledBorder: '#334155',
    disabledText: '#94A3B8',
  },
} as const

export type ColorToken = typeof colors
export type SemanticColorTokens = typeof semanticTokens
