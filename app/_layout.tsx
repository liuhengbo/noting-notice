import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, useColorScheme, View } from 'react-native';
import { BottomNavigation, PaperProvider } from 'react-native-paper';
import { reminder } from '../src/features/native';
import { WallTimePickerHost } from '../src/features/calm-date-time-picker';
import { resetReminderDateFormats } from '../src/features/task-display';
import { ThemePreferences, type ThemeMode } from '../src/theme/preferences';
import { createTheme } from '../src/theme/theme';

const primaryRoutes = [
  {
    key: '/',
    title: '今天',
    focusedIcon: 'calendar-today',
    unfocusedIcon: 'calendar-today-outline',
  },
  { key: '/tasks', title: '全部', focusedIcon: 'format-list-checks' },
  {
    key: '/calendar',
    title: '日历',
    focusedIcon: 'calendar-month',
    unfocusedIcon: 'calendar-month-outline',
  },
  {
    key: '/labels',
    title: '分类',
    focusedIcon: 'tag-multiple',
    unfocusedIcon: 'tag-multiple-outline',
  },
  { key: '/settings', title: '设置', focusedIcon: 'cog', unfocusedIcon: 'cog-outline' },
] as const;

export default function RootLayout() {
  const pathname = usePathname();
  const tab = primaryRoutes.findIndex((route) => route.key === pathname);
  const systemDark = useColorScheme() === 'dark';
  const [mode, setMode] = useState<ThemeMode>('SYSTEM');
  const dark = mode === 'DARK' || (mode === 'SYSTEM' && systemDark);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    let active = true;
    let request = 0;
    async function refresh() {
      resetReminderDateFormats();
      const id = ++request;
      try {
        const next = await reminder.getThemeMode();
        if (active && id === request) setMode(next);
      } catch {
        // Settings exposes a save error and the system appearance remains available.
      }
    }
    void refresh();
    const subscription = reminder.addListener('reminderDataChanged', refresh);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') resetReminderDateFormats();
    });
    return () => {
      active = false;
      subscription.remove();
      appState.remove();
    };
  }, []);
  const theme = createTheme(dark, reduceMotion);
  return (
    <ThemePreferences.Provider value={{ mode, changeMode: (next) => reminder.saveThemeMode(next) }}>
      <PaperProvider theme={theme}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <View style={layout.screen}>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: theme.tone.background },
              headerTintColor: theme.tone.text,
              headerTitleStyle: { fontWeight: '600', fontSize: 18 },
              headerShadowVisible: false,
              contentStyle: { backgroundColor: theme.tone.background },
              animation: reduceMotion ? 'none' : 'slide_from_right',
            }}
          >
            <Stack.Screen
              name="index"
              options={{ title: '如期', headerShown: false, headerBackVisible: false }}
            />
            <Stack.Screen name="create" options={{ title: '新建提醒' }} />
            <Stack.Screen name="settings" options={{ title: '设置', headerBackVisible: false }} />
            <Stack.Screen name="diagnostics" options={{ title: '提醒排障' }} />
            <Stack.Screen name="privacy" options={{ title: '关于与隐私' }} />
            <Stack.Screen name="alert-settings" options={{ title: '默认提醒设置' }} />
            <Stack.Screen name="tasks" options={{ title: '全部提醒', headerBackVisible: false }} />
            <Stack.Screen name="calendar" options={{ title: '日历', headerBackVisible: false }} />
            <Stack.Screen
              name="labels"
              options={{ title: '分类与标签', headerBackVisible: false }}
            />
            <Stack.Screen name="history" options={{ title: '提醒历史' }} />
            <Stack.Screen name="backup" options={{ title: '备份与恢复' }} />
            <Stack.Screen name="task/[id]" options={{ title: '任务详情' }} />
            <Stack.Screen name="edit-task/[id]" options={{ title: '编辑提醒' }} />
            <Stack.Screen name="occurrence/[id]" options={{ title: '提醒详情' }} />
          </Stack>
          {tab >= 0 && (
            <BottomNavigation.Bar
              navigationState={{ index: tab, routes: [...primaryRoutes] }}
              onTabPress={({ route }) => {
                if (route.key !== pathname) router.replace(route.key);
              }}
              activeColor={theme.tone.accent}
              inactiveColor={theme.tone.muted}
              activeIndicatorStyle={{ backgroundColor: theme.tone.subtle }}
              style={{
                backgroundColor: theme.tone.surface,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: theme.tone.divider,
              }}
            />
          )}
        </View>
        <WallTimePickerHost />
      </PaperProvider>
    </ThemePreferences.Provider>
  );
}

const layout = StyleSheet.create({ screen: { flex: 1 } });
