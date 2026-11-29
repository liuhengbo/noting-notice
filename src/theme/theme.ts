import { MD3DarkTheme, MD3LightTheme } from 'react-native-paper';

const light = {
  background: '#F6F8FB',
  surface: '#FFFFFF',
  elevated: '#FFFFFF',
  text: '#171C26',
  muted: '#586579',
  accent: '#365DD2',
  onAccent: '#FFFFFF',
  subtle: '#E9EEFF',
  positive: '#18694F',
  warning: '#8A5718',
  danger: '#A8323D',
  divider: '#E1E7F0',
  outline: '#C2CAD7',
};
const dark = {
  background: '#0D1118',
  surface: '#171D27',
  elevated: '#202938',
  text: '#F3F6FA',
  muted: '#A5B1C2',
  accent: '#7B9DFF',
  onAccent: '#0D1118',
  subtle: '#203052',
  positive: '#54D2A5',
  warning: '#E9B96C',
  danger: '#FF7C85',
  divider: '#2D3746',
  outline: '#4A576C',
};

export function createTheme(isDark: boolean, reduceMotion = false) {
  const base = isDark ? MD3DarkTheme : MD3LightTheme;
  const tone = isDark ? dark : light;
  return {
    ...base,
    roundness: 3,
    animation: { scale: reduceMotion ? 0 : 1 },
    tone,
    colors: {
      ...base.colors,
      primary: tone.accent,
      onPrimary: tone.onAccent,
      primaryContainer: tone.subtle,
      onPrimaryContainer: tone.text,
      secondaryContainer: tone.subtle,
      onSecondaryContainer: tone.text,
      background: tone.background,
      surface: tone.surface,
      surfaceVariant: tone.elevated,
      onSurface: tone.text,
      onSurfaceVariant: tone.muted,
      outline: tone.outline,
      outlineVariant: tone.divider,
      error: tone.danger,
    },
  };
}

export type AppTheme = ReturnType<typeof createTheme>;
