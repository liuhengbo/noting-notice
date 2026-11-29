import { createContext, useContext } from 'react';

export type ThemeMode = 'SYSTEM' | 'LIGHT' | 'DARK';

export const ThemePreferences = createContext<{
  mode: ThemeMode;
  changeMode: (mode: ThemeMode) => Promise<void>;
} | null>(null);

export function useThemePreferences() {
  const preferences = useContext(ThemePreferences);
  if (!preferences) throw new Error('ThemePreferences is unavailable');
  return preferences;
}
