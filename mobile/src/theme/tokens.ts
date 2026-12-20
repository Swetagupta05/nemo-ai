export const colors = {
  bg: '#FBF9F4',
  surface: '#FFFFFF',
  surfaceWarm: '#F5F1E8',
  surfaceMint: '#E7FAF5',
  surfaceMintStrong: '#CEF3EA',
  surfaceMuted: '#EFECE4',
  primary: '#199A8E',
  primaryLight: '#4AD7B8',
  primaryDark: '#106A62',
  heroStart: '#16877C',
  heroEnd: '#0D4E49',
  text: '#162024',
  textSecondary: '#546268',
  textMuted: '#839196',
  border: '#E6E1D6',
  borderMint: '#B5EAE0',
  success: '#178E62',
  successBg: '#E6F7F0',
  warning: '#C87118',
  warningBg: '#FFF3E2',
  danger: '#C63D4F',
  dangerBg: '#FDECEF',
  white: '#FFFFFF',
  chartPalette: [
    '#199A8E',
    '#3B82F6',
    '#F59E0B',
    '#8B5CF6',
    '#EC4899',
    '#10B981',
    '#E11D48',
    '#64748B',
  ],
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radii = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const typography = {
  hero: { fontSize: 34, fontWeight: '800' as const, lineHeight: 40, letterSpacing: -0.7 },
  h1: { fontSize: 26, fontWeight: '800' as const, lineHeight: 32, letterSpacing: -0.5 },
  h2: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26, letterSpacing: -0.3 },
  h3: { fontSize: 16, fontWeight: '700' as const, lineHeight: 22 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  bodyMedium: { fontSize: 15, fontWeight: '600' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '500' as const, lineHeight: 18 },
  small: { fontSize: 12, fontWeight: '600' as const, lineHeight: 16 },
  kicker: { fontSize: 11, fontWeight: '700' as const, lineHeight: 14, letterSpacing: 0.7 },
};

export const shadow = {
  card: {
    shadowColor: '#162024',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  soft: {
    shadowColor: '#199A8E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 4,
  },
  hero: {
    shadowColor: '#0D4E49',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 6,
  },
};
