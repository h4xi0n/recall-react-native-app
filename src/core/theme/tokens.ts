export const colors = {
  bg: {
    canvas: '#0D0E12',
    surface: '#15171E',
    elevated: '#1C1F28',
    subtle: '#232734',
  },
  border: {
    hairline: '#262A36',
    focus: '#7C3AED',
  },
  text: {
    primary: '#F4F5F7',
    secondary: '#9CA3AF',
    muted: '#6B7280',
  },
  accent: {
    violet: '#8B5CF6',
    violetTint: 'rgba(139, 92, 246, 0.16)',
    violetSoft: '#A78BFA',
    blue: '#3B82F6',
    blueSoft: '#60A5FA',
  },
  epistemic: {
    verified: '#10B981',
    evidence: '#3B82F6',
    inference: '#F59E0B',
    unknown: '#64748B',
  },
  status: {
    error: '#EF4444',
    success: '#10B981',
    warning: '#F59E0B',
  },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  card: 14,
  modal: 20,
  pill: 9999,
} as const;

export const touchTarget = {
  min: 48,
} as const;

export const themeTokens = {
  colors,
  spacing,
  radii,
  touchTarget,
} as const;

export type ThemeTokens = typeof themeTokens;
