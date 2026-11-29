import { MD3DarkTheme, MD3LightTheme } from 'react-native-paper';

const light = {
  isDark: false,
  background: '#F5F7FB',
  surface: '#FFFFFF',
  elevated: '#EEF2F8',
  text: '#141923',
  muted: '#556275',
  accent: '#3359CC',
  onAccent: '#FFFFFF',
  subtle: '#EAF0FF',
  accentText: '#2342A3',
  positive: '#156E52',
  positiveSubtle: '#E5F5EE',
  warning: '#8C5311',
  warningSubtle: '#FDF3E3',
  danger: '#A82D39',
  dangerSubtle: '#FDECEE',
  divider: '#E4E9F2',
  outline: '#C5CEDC',
};

const dark = {
  isDark: true,
  background: '#0B0F17',
  surface: '#171D27',
  elevated: '#202938',
  text: '#F3F6FA',
  muted: '#A4B1C4',
  accent: '#7B9DFF',
  onAccent: '#0B0F17',
  subtle: '#1C2A48',
  accentText: '#B2C7FF',
  positive: '#54D2A5',
  positiveSubtle: '#132E27',
  warning: '#E9B96C',
  warningSubtle: '#2C2214',
  danger: '#FF858D',
  dangerSubtle: '#331A1E',
  divider: '#263144',
  outline: '#3D4B63',
};

export function createTheme(isDark: boolean, reduceMotion = false) {
  const base = isDark ? MD3DarkTheme : MD3LightTheme;
  const tone = isDark ? dark : light;
  return {
    ...base,
    roundness: 3.5,
    animation: { scale: reduceMotion ? 0 : 1 },
    tone,
    colors: {
      ...base.colors,
      primary: tone.accent,
      onPrimary: tone.onAccent,
      primaryContainer: tone.subtle,
      onPrimaryContainer: tone.accentText,
      secondaryContainer: tone.subtle,
      onSecondaryContainer: tone.accentText,
      background: tone.background,
      surface: tone.surface,
      surfaceVariant: tone.elevated,
      onSurface: tone.text,
      onSurfaceVariant: tone.muted,
      outline: tone.outline,
      outlineVariant: tone.divider,
      error: tone.danger,
      elevation: {
        ...base.colors.elevation,
        level0: 'transparent',
        level1: tone.surface,
        level2: tone.surface,
        level3: tone.elevated,
        level4: tone.elevated,
        level5: tone.elevated,
      },
    },
  };
}

export type AppTheme = ReturnType<typeof createTheme>;
