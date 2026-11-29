import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Button, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppTheme } from '../theme/theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const illustrations = {
  today: {
    light: require('../../assets/illustrations/empty-today-light.png'),
    dark: require('../../assets/illustrations/empty-today-dark.png'),
  },
  list: {
    light: require('../../assets/illustrations/empty-list-light.png'),
    dark: require('../../assets/illustrations/empty-list-dark.png'),
  },
} as const;

export function Page({ children }: PropsWithChildren) {
  const { tone } = useTheme<AppTheme>();
  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: tone.background }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.content}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function Panel({
  children,
  style,
  padded = true,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle>; padded?: boolean }>) {
  const { tone } = useTheme<AppTheme>();
  return (
    <View
      style={[
        styles.panel,
        !padded && styles.panelFlush,
        { backgroundColor: tone.surface, borderColor: tone.divider },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Heading({ children }: PropsWithChildren) {
  const { tone } = useTheme<AppTheme>();
  return (
    <Text
      variant="titleMedium"
      accessibilityRole="header"
      style={[styles.heading, { color: tone.text }]}
    >
      {children}
    </Text>
  );
}

export function Hint({ children, numberOfLines }: PropsWithChildren<{ numberOfLines?: number }>) {
  const { tone } = useTheme<AppTheme>();
  return (
    <Text
      variant="bodyMedium"
      numberOfLines={numberOfLines}
      style={{ color: tone.muted, lineHeight: 20 }}
    >
      {children}
    </Text>
  );
}

export type PillTone = 'neutral' | 'accent' | 'positive' | 'warning' | 'danger';

export function StatusPill({
  label,
  icon,
  variant = 'neutral',
}: {
  label: string;
  icon?: IconName;
  variant?: PillTone;
}) {
  const { tone } = useTheme<AppTheme>();
  const palette = {
    neutral: { bg: tone.elevated, fg: tone.muted },
    accent: { bg: tone.subtle, fg: tone.accentText },
    positive: { bg: tone.positiveSubtle, fg: tone.positive },
    warning: { bg: tone.warningSubtle, fg: tone.warning },
    danger: { bg: tone.dangerSubtle, fg: tone.danger },
  }[variant];
  return (
    <View style={[uiStyles.pill, { backgroundColor: palette.bg }]}>
      {icon && <MaterialCommunityIcons name={icon} size={14} color={palette.fg} />}
      <Text variant="labelMedium" style={{ color: palette.fg, fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

export function IconBadge({
  icon,
  variant = 'accent',
  size = 38,
}: {
  icon: IconName;
  variant?: PillTone;
  size?: number;
}) {
  const { tone } = useTheme<AppTheme>();
  const palette = {
    neutral: { bg: tone.elevated, fg: tone.muted },
    accent: { bg: tone.subtle, fg: tone.accent },
    positive: { bg: tone.positiveSubtle, fg: tone.positive },
    warning: { bg: tone.warningSubtle, fg: tone.warning },
    danger: { bg: tone.dangerSubtle, fg: tone.danger },
  }[variant];
  return (
    <View
      accessible={false}
      style={[
        uiStyles.iconBadge,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.32),
          backgroundColor: palette.bg,
        },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={Math.round(size * 0.54)} color={palette.fg} />
    </View>
  );
}

export function Banner({
  variant = 'warning',
  icon,
  title,
  message,
  actionLabel,
  onAction,
}: {
  variant?: Extract<PillTone, 'accent' | 'positive' | 'warning' | 'danger'>;
  icon?: IconName;
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const palette = {
    accent: { bg: tone.subtle, fg: tone.accentText, border: tone.outline },
    positive: { bg: tone.positiveSubtle, fg: tone.positive, border: tone.divider },
    warning: { bg: tone.warningSubtle, fg: tone.warning, border: tone.divider },
    danger: { bg: tone.dangerSubtle, fg: tone.danger, border: tone.divider },
  }[variant];
  const defaultIcon: IconName =
    variant === 'danger'
      ? 'alert-circle-outline'
      : variant === 'warning'
        ? 'alert-outline'
        : variant === 'positive'
          ? 'check-circle-outline'
          : 'information-outline';
  return (
    <View
      style={[uiStyles.banner, { backgroundColor: palette.bg, borderColor: palette.border }]}
      accessibilityLiveRegion="polite"
    >
      <View style={uiStyles.bannerRow}>
        <MaterialCommunityIcons
          name={icon ?? defaultIcon}
          size={20}
          color={palette.fg}
          style={uiStyles.bannerIcon}
        />
        <View style={uiStyles.bannerCopy}>
          {!!title && (
            <Text variant="titleSmall" style={{ color: palette.fg, fontWeight: '600' }}>
              {title}
            </Text>
          )}
          <Text variant="bodyMedium" style={{ color: palette.fg, lineHeight: 20 }}>
            {message}
          </Text>
        </View>
      </View>
      {actionLabel && onAction && (
        <Button
          mode="text"
          compact
          textColor={palette.fg}
          contentStyle={uiStyles.bannerButton}
          onPress={onAction}
        >
          {actionLabel}
        </Button>
      )}
    </View>
  );
}

export function SectionHeader({
  title,
  count,
  actionLabel,
  onAction,
}: {
  title: string;
  count?: number;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { tone } = useTheme<AppTheme>();
  return (
    <View style={uiStyles.sectionHeader}>
      <View style={uiStyles.sectionTitleGroup}>
        <Text
          variant="titleMedium"
          accessibilityRole="header"
          style={[styles.heading, { color: tone.text }]}
        >
          {title}
        </Text>
        {count !== undefined && (
          <View style={[uiStyles.countChip, { backgroundColor: tone.elevated }]}>
            <Text
              variant="labelMedium"
              style={{ color: tone.muted, fontVariant: ['tabular-nums'], fontWeight: '600' }}
            >
              {count}
            </Text>
          </View>
        )}
      </View>
      {actionLabel && onAction && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          style={uiStyles.sectionLink}
        >
          <Text variant="labelLarge" style={{ color: tone.accent, fontWeight: '600' }}>
            {actionLabel}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export function SettingsRow({
  icon,
  iconTone = 'accent',
  title,
  subtitle,
  badge,
  onPress,
  divider = false,
  accessibilityLabel,
}: {
  icon: IconName;
  iconTone?: PillTone;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  onPress?: () => void;
  divider?: boolean;
  accessibilityLabel?: string;
}) {
  const { tone } = useTheme<AppTheme>();
  const content = (
    <View
      style={[
        uiStyles.settingsRow,
        divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tone.divider },
      ]}
    >
      <IconBadge icon={icon} variant={iconTone} size={38} />
      <View style={uiStyles.settingsCopy}>
        <Text variant="titleSmall" style={{ color: tone.text, fontWeight: '600' }}>
          {title}
        </Text>
        {!!subtitle && (
          <Text variant="bodySmall" style={{ color: tone.muted, lineHeight: 18 }}>
            {subtitle}
          </Text>
        )}
      </View>
      {badge}
      {onPress && (
        <MaterialCommunityIcons
          name="chevron-right"
          size={20}
          color={tone.muted}
          accessible={false}
        />
      )}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      style={({ pressed }) => [pressed && { backgroundColor: tone.elevated }]}
    >
      {content}
    </Pressable>
  );
}

export function EmptyState({
  artwork = 'list',
  title,
  description,
  actionLabel,
  onAction,
}: {
  artwork?: keyof typeof illustrations;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const source = illustrations[artwork][tone.isDark ? 'dark' : 'light'];
  return (
    <Panel style={uiStyles.emptyPanel}>
      <Image
        source={source}
        accessibilityIgnoresInvertColors
        accessible={false}
        style={uiStyles.emptyArtwork}
        resizeMode="contain"
      />
      <Text
        variant="titleMedium"
        accessibilityRole="header"
        style={[styles.heading, uiStyles.emptyTitle, { color: tone.text }]}
      >
        {title}
      </Text>
      {!!description && (
        <Text
          variant="bodyMedium"
          style={[uiStyles.emptyDescription, { color: tone.muted, lineHeight: 21 }]}
        >
          {description}
        </Text>
      )}
      {actionLabel && onAction && (
        <Button
          mode="contained"
          contentStyle={styles.button}
          style={uiStyles.emptyButton}
          onPress={onAction}
        >
          {actionLabel}
        </Button>
      )}
    </Panel>
  );
}

export function ChoiceChip({
  label,
  selected,
  disabled = false,
  onPress,
  accessibilityLabel,
  compact = false,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  compact?: boolean;
}) {
  const { tone } = useTheme<AppTheme>();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        uiStyles.choiceChip,
        compact && uiStyles.choiceChipCompact,
        {
          backgroundColor: selected ? tone.accent : tone.surface,
          borderColor: selected ? tone.accent : tone.outline,
        },
        disabled && { opacity: 0.45 },
        pressed && !disabled && { opacity: 0.82 },
      ]}
    >
      {selected && (
        <MaterialCommunityIcons name="check" size={16} color={tone.onAccent} accessible={false} />
      )}
      <Text
        variant="labelLarge"
        style={{
          color: selected ? tone.onAccent : tone.text,
          fontWeight: selected ? '700' : '500',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const uiStyles = StyleSheet.create({
  choiceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.25,
  },
  choiceChipCompact: {
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  iconBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bannerIcon: {
    marginTop: 2,
  },
  bannerCopy: {
    flex: 1,
    gap: 2,
  },
  bannerButton: {
    minHeight: 40,
    alignSelf: 'flex-start',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  countChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sectionLink: {
    minHeight: 44,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  settingsCopy: {
    flex: 1,
    gap: 2,
  },
  emptyPanel: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyArtwork: {
    width: 144,
    height: 144,
    borderRadius: 20,
  },
  emptyTitle: {
    textAlign: 'center',
    marginTop: 4,
  },
  emptyDescription: {
    textAlign: 'center',
    maxWidth: 300,
  },
  emptyButton: {
    marginTop: 6,
    borderRadius: 14,
  },
});

export const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 32 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 16 },
  panel: { gap: 12, borderRadius: 20, borderWidth: 1, padding: 18 },
  panelFlush: { padding: 0, gap: 0, overflow: 'hidden' },
  heading: { fontWeight: '600', letterSpacing: -0.2 },
  button: { minHeight: 48, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
});
