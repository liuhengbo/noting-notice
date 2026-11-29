import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppTheme } from '../theme/theme';

export function Page({ children }: PropsWithChildren) {
  const { tone } = useTheme<AppTheme>();
  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: tone.background }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={styles.content}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function Panel({ children }: PropsWithChildren) {
  const { tone } = useTheme<AppTheme>();
  return (
    <View style={[styles.panel, { backgroundColor: tone.surface, borderColor: tone.divider }]}>
      {children}
    </View>
  );
}

export function Heading({ children }: PropsWithChildren) {
  return (
    <Text variant="titleLarge" accessibilityRole="header" style={styles.heading}>
      {children}
    </Text>
  );
}

export function Hint({ children }: PropsWithChildren) {
  const { tone } = useTheme<AppTheme>();
  return (
    <Text variant="bodyMedium" style={{ color: tone.muted }}>
      {children}
    </Text>
  );
}

export const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 28 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 20 },
  panel: { gap: 12, borderRadius: 18, borderWidth: 1, padding: 16 },
  heading: { fontWeight: '600' },
  button: { minHeight: 48, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
});
