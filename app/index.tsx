import { MaterialCommunityIcons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  AppState,
  Modal,
  Pressable,
  SectionList,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { ActivityIndicator, Button, IconButton, Text, useTheme } from 'react-native-paper';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CapabilitySnapshot } from '../contracts/domain';
import { resolveWallTime } from '../src/domain/recurrence';
import { localFields, wallTimeString } from '../src/domain/task-input';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type Dashboard,
  type ReminderItem,
} from '../src/features/native';
import { frequencyLabels } from '../src/features/recurrence-form';
import {
  describeRecurrenceShort,
  formatHeroDate,
  formatReminderClock,
  formatReminderDateWithRelative,
  occurrenceStatusText,
} from '../src/features/task-display';
import { pickWallDateTime } from '../src/features/wall-time-picker';
import {
  Banner,
  EmptyState,
  IconBadge,
  Panel,
  SectionHeader,
  StatusPill,
  styles,
} from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

function ReminderCard({
  item,
  overdue,
  busy,
  onComplete,
  onSnooze,
}: {
  item: ReminderItem;
  overdue?: boolean;
  busy: boolean;
  onComplete?: (item: ReminderItem) => void;
  onSnooze?: (item: ReminderItem) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const time = item.nextAlertAtMs ?? item.dueAtMs;
  const isAlarm = item.mode === 'ALARM';
  const actionable =
    (item.status === 'PENDING' || item.status === 'SNOOZED') &&
    item.taskLifecycle === 'ACTIVE' &&
    item.taskEnabled;
  const accentColor = overdue
    ? tone.warning
    : isAlarm
      ? tone.accent
      : item.status === 'COMPLETED'
        ? tone.positive
        : tone.outline;

  return (
    <View
      style={[
        home.card,
        {
          backgroundColor: tone.surface,
          borderColor: tone.divider,
        },
      ]}
    >
      <View style={[home.cardRail, { backgroundColor: accentColor }]} />
      <View style={home.cardBody}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`查看 ${item.title}`}
          onPress={() => router.push({ pathname: '/occurrence/[id]', params: { id: item.id } })}
          style={({ pressed }) => [home.cardMain, pressed && { opacity: 0.78 }]}
        >
          <View style={home.cardTopRow}>
            <Text
              variant="headlineSmall"
              style={[
                home.clock,
                { color: overdue ? tone.warning : tone.accent, fontVariant: ['tabular-nums'] },
              ]}
            >
              {formatReminderClock(time)}
            </Text>
            <View style={home.pills}>
              <StatusPill
                label={isAlarm ? '闹钟' : '通知'}
                icon={isAlarm ? 'alarm' : 'bell-outline'}
                variant={isAlarm ? 'accent' : 'neutral'}
              />
              {overdue && (
                <StatusPill label="已过期" icon="clock-alert-outline" variant="warning" />
              )}
              {item.status === 'SNOOZED' && !overdue && (
                <StatusPill label="已延迟" icon="clock-outline" variant="accent" />
              )}
              {item.status === 'COMPLETED' && (
                <StatusPill label="已完成" icon="check" variant="positive" />
              )}
              {item.status === 'MISSED' && (
                <StatusPill label="错过" icon="alert-circle-outline" variant="danger" />
              )}
              {item.status === 'SKIPPED' && (
                <StatusPill label={occurrenceStatusText.SKIPPED} variant="neutral" />
              )}
            </View>
          </View>
          <Text
            variant="titleMedium"
            numberOfLines={2}
            accessibilityLabel={item.title}
            style={[home.cardTitle, { color: tone.text }]}
          >
            {item.title}
          </Text>
          <View style={home.metaRow}>
            <MaterialCommunityIcons name="calendar-blank-outline" size={14} color={tone.muted} />
            <Text variant="bodySmall" style={{ color: tone.muted, flex: 1 }} numberOfLines={1}>
              {formatReminderDateWithRelative(time)} ·{' '}
              {item.recurrence
                ? describeRecurrenceShort(item.recurrence)
                : frequencyLabels[item.frequency]}
            </Text>
          </View>
          {!!item.note && (
            <Text variant="bodySmall" numberOfLines={1} style={{ color: tone.muted, marginTop: 2 }}>
              {item.note}
            </Text>
          )}
        </Pressable>
        {actionable && onComplete && onSnooze && (
          <View style={[home.actionRow, { borderTopColor: tone.divider }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`完成 ${item.title}`}
              disabled={busy}
              onPress={() => onComplete(item)}
              style={({ pressed }) => [
                home.quickAction,
                { backgroundColor: tone.positiveSubtle },
                pressed && { opacity: 0.78 },
              ]}
            >
              <MaterialCommunityIcons name="check-circle-outline" size={18} color={tone.positive} />
              <Text variant="labelLarge" style={{ color: tone.positive, fontWeight: '600' }}>
                完成
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`稍后提醒 ${item.title}`}
              disabled={busy}
              onPress={() => onSnooze(item)}
              style={({ pressed }) => [
                home.quickAction,
                { backgroundColor: tone.elevated },
                pressed && { opacity: 0.78 },
              ]}
            >
              <MaterialCommunityIcons name="clock-plus-outline" size={18} color={tone.text} />
              <Text variant="labelLarge" style={{ color: tone.text, fontWeight: '600' }}>
                稍后
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

function permissionWarningText(capabilities: CapabilitySnapshot | null): string {
  if (!capabilities) return '';
  if (capabilities.exactAlarm === 'DENIED')
    return '「闹钟和提醒」权限未开启，提醒可能无法按时触发。';
  if (capabilities.notifications === 'DENIED') return '通知权限未开启，系统无法显示提醒。';
  if (capabilities.lockScreenDisplay === 'DENIED' || capabilities.autoStart === 'DENIED') {
    return 'vivo 系统「锁屏显示」或「自启动」未开启，锁屏时可能无法弹出原生响铃页。';
  }
  if (capabilities.fullScreenIntent === 'DENIED') {
    return '「全屏提醒」未开启，锁屏时将仅按普通通知样式显示。';
  }
  return '';
}

export default function Home() {
  const { tone } = useTheme<AppTheme>();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const stackSummary = width < 330 || fontScale >= 1.55;
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilitySnapshot | null>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [overdueExpanded, setOverdueExpanded] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [snoozeTarget, setSnoozeTarget] = useState<ReminderItem | null>(null);

  const load = useCallback(async () => {
    try {
      const [data, schedule, caps] = await Promise.all([
        reminder.getDashboard(),
        reminder.reconcile(),
        reminder.getCapabilities(),
      ]);
      setDashboard(data);
      setCapabilities(caps);
      setWarning(scheduleMessage(schedule));
      setError('');
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      const data = reminder.addListener('reminderDataChanged', () => {
        void load();
      });
      const state = AppState.addEventListener('change', (next) => {
        if (next === 'active') void load();
      });
      return () => {
        data.remove();
        state.remove();
      };
    }, [load]),
  );

  async function completeItem(item: ReminderItem) {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await reminder.completeOccurrence(item.id, randomUUID(), item.revision);
      await load();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setActionBusy(false);
    }
  }

  async function snoozeItem(item: ReminderItem, untilMs: number) {
    if (actionBusy) return;
    setSnoozeTarget(null);
    setActionBusy(true);
    try {
      const outcome = await reminder.snoozeOccurrence(
        item.id,
        untilMs,
        randomUUID(),
        item.revision,
      );
      setWarning(scheduleMessage(outcome));
      await load();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setActionBusy(false);
    }
  }

  const pending = dashboard?.pending ?? [];
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  const sevenDaysEnd = new Date(tomorrow);
  sevenDaysEnd.setDate(sevenDaysEnd.getDate() + 7);

  const overdue = pending.filter((item) => item.dueAtMs <= now.getTime());
  const dueToday = pending.filter(
    (item) => item.dueAtMs > now.getTime() && item.dueAtMs < tomorrow.getTime(),
  );
  const upcoming = pending.filter((item) => item.dueAtMs >= tomorrow.getTime());
  const nextSevenDaysCount = pending.filter(
    (item) => item.dueAtMs >= now.getTime() && item.dueAtMs < sevenDaysEnd.getTime(),
  ).length;
  const missed = dashboard?.missed ?? [];

  type HomeSection = {
    key: string;
    title: string;
    count: number;
    data: ReminderItem[];
    overdue?: boolean;
    collapsible?: boolean;
    more?: 'calendar' | 'missed';
  };

  const sections: HomeSection[] = [];
  if (overdue.length > 0) {
    sections.push({
      key: 'overdue',
      title: '过期未完成',
      count: overdue.length,
      data: overdueExpanded ? overdue : [],
      overdue: true,
      collapsible: true,
    });
  }
  if (dueToday.length > 0) {
    sections.push({
      key: 'today',
      title: '今日时间线',
      count: dueToday.length,
      data: dueToday,
    });
  }
  if (upcoming.length > 0) {
    sections.push({
      key: 'upcoming',
      title: '接下来',
      count: upcoming.length,
      data: upcoming.slice(0, 5),
      more: upcoming.length > 5 ? 'calendar' : undefined,
    });
  }
  if (missed.length > 0) {
    sections.push({
      key: 'missed',
      title: '错过的提醒',
      count: missed.length,
      data: missed.slice(0, 5),
      more: missed.length > 5 ? 'missed' : undefined,
    });
  }
  if ((dashboard?.recent ?? []).length > 0) {
    sections.push({
      key: 'recent',
      title: '近期历史',
      count: dashboard?.recent.length ?? 0,
      data: dashboard?.recent ?? [],
    });
  }

  const combinedPermissionNotice = permissionWarningText(capabilities);
  const heroDate = formatHeroDate(now);

  const header = (
    <View style={home.header}>
      <View style={home.topBar}>
        <View style={home.heroCopy}>
          <Text variant="labelLarge" style={{ color: tone.accent, fontWeight: '600' }}>
            {heroDate}
          </Text>
          <Text
            variant="displaySmall"
            accessibilityRole="header"
            style={[home.displayTitle, { color: tone.text }]}
          >
            今天
          </Text>
          <Text variant="bodyMedium" style={{ color: tone.muted }}>
            让重要的事，都如期发生。
          </Text>
        </View>
        <IconButton
          icon="shield-check-outline"
          mode="contained-tonal"
          size={22}
          containerColor={combinedPermissionNotice ? tone.warningSubtle : tone.surface}
          iconColor={combinedPermissionNotice ? tone.warning : tone.text}
          accessibilityLabel="检查权限"
          style={[home.settingsButton, { borderColor: tone.divider }]}
          onPress={() => router.push('/settings')}
        />
      </View>

      <View style={[home.summaryGrid, stackSummary && home.summaryGridStacked]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`待处理 ${overdue.length + dueToday.length} 项`}
          onPress={() => router.replace('/tasks')}
          style={({ pressed }) => [
            home.summaryCard,
            !stackSummary && home.summaryCardHalf,
            { backgroundColor: tone.surface, borderColor: tone.divider },
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={home.summaryCardTop}>
            <IconBadge
              icon={overdue.length > 0 ? 'clock-alert-outline' : 'checkbox-marked-circle-outline'}
              variant={overdue.length > 0 ? 'warning' : 'accent'}
              size={34}
            />
            <Text variant="labelMedium" style={{ color: tone.muted, fontWeight: '600' }}>
              待处理
            </Text>
          </View>
          <Text
            variant="headlineMedium"
            style={[
              home.summaryValue,
              {
                color: overdue.length > 0 ? tone.warning : tone.text,
                fontVariant: ['tabular-nums'],
              },
            ]}
          >
            {dashboard ? overdue.length + dueToday.length : '—'}
          </Text>
          <Text variant="bodySmall" style={{ color: tone.muted }}>
            {overdue.length > 0
              ? `含 ${overdue.length} 项已过期`
              : `今日剩余 ${dueToday.length} 项`}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`未来 7 天 ${nextSevenDaysCount} 项`}
          onPress={() => router.replace('/calendar')}
          style={({ pressed }) => [
            home.summaryCard,
            !stackSummary && home.summaryCardHalf,
            { backgroundColor: tone.surface, borderColor: tone.divider },
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={home.summaryCardTop}>
            <IconBadge icon="calendar-range" variant="accent" size={34} />
            <Text variant="labelMedium" style={{ color: tone.muted, fontWeight: '600' }}>
              未来 7 天
            </Text>
          </View>
          <Text
            variant="headlineMedium"
            style={[home.summaryValue, { color: tone.text, fontVariant: ['tabular-nums'] }]}
          >
            {dashboard ? nextSevenDaysCount : '—'}
          </Text>
          <Text variant="bodySmall" style={{ color: tone.muted }}>
            在日历中预览排期
          </Text>
        </Pressable>
      </View>

      {!!combinedPermissionNotice && (
        <Banner
          variant="warning"
          icon="shield-alert-outline"
          title="锁屏与提醒权限待完善"
          message={combinedPermissionNotice}
          actionLabel="前往设置检查"
          onAction={() => router.push('/settings')}
        />
      )}

      {!!warning && !combinedPermissionNotice && (
        <Banner
          variant="warning"
          message={warning}
          actionLabel="查看设置"
          onAction={() => router.push('/settings')}
        />
      )}

      {!!error && (
        <Banner variant="danger" message={error} actionLabel="重试" onAction={() => void load()} />
      )}

      {!dashboard && !error && (
        <Panel style={home.loadingBox}>
          <ActivityIndicator accessibilityLabel="正在读取提醒" />
          <Text variant="bodyMedium" style={{ color: tone.muted }}>
            正在同步本地提醒…
          </Text>
        </Panel>
      )}

      {dashboard && pending.length === 0 && (
        <EmptyState
          artwork="today"
          title="今天一切从容"
          description="目前没有待处理的提醒。点击右下角「新建提醒」，随时记下重要日期、账单或习惯。"
        />
      )}
    </View>
  );

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: tone.background }}
    >
      <SectionList
        sections={sections}
        keyExtractor={({ id }) => id}
        contentContainerStyle={[styles.scroll, styles.content, home.list]}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <View style={home.group}>
            <SectionHeader
              title={section.title}
              count={section.count}
              actionLabel={section.collapsible ? (overdueExpanded ? '收起' : '展开') : undefined}
              onAction={
                section.collapsible ? () => setOverdueExpanded((current) => !current) : undefined
              }
            />
          </View>
        )}
        renderItem={({ item, section }) => (
          <ReminderCard
            item={item}
            overdue={section.overdue}
            busy={actionBusy}
            onComplete={completeItem}
            onSnooze={(target) => setSnoozeTarget(target)}
          />
        )}
        ItemSeparatorComponent={() => <View style={home.separator} />}
        renderSectionFooter={({ section }) =>
          section.more ? (
            <Button
              mode="outlined"
              style={home.sectionFooter}
              contentStyle={styles.button}
              onPress={() =>
                section.more === 'calendar'
                  ? router.replace('/calendar')
                  : router.push({ pathname: '/history', params: { status: 'MISSED' } })
              }
            >
              {section.more === 'calendar' ? '查看日历中的后续计划' : '查看全部错过的提醒'}
            </Button>
          ) : null
        }
        ListFooterComponent={
          <View style={home.footerWrap}>
            <Button
              mode="outlined"
              icon="history"
              style={home.footer}
              contentStyle={styles.button}
              onPress={() => router.push('/history')}
            >
              查看全部历史
            </Button>
          </View>
        }
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="新建提醒"
        onPress={() => router.push('/create')}
        style={({ pressed }) => [
          home.fab,
          { backgroundColor: tone.accent },
          pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] },
        ]}
      >
        <MaterialCommunityIcons name="plus" size={20} color={tone.onAccent} accessible={false} />
        <Text
          variant="labelLarge"
          accessible={false}
          style={{ color: tone.onAccent, fontWeight: '600' }}
        >
          新建提醒
        </Text>
      </Pressable>

      <Modal
        visible={snoozeTarget !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setSnoozeTarget(null)}
      >
        <View style={home.sheetBackdrop}>
          <Pressable
            style={home.sheetScrim}
            accessibilityLabel="关闭稍后提醒"
            onPress={() => setSnoozeTarget(null)}
          />
          <View
            style={[
              home.sheetContainer,
              {
                backgroundColor: tone.surface,
                borderColor: tone.divider,
                paddingBottom: Math.max(24, insets.bottom + 14),
              },
            ]}
          >
            <View style={[home.sheetHandle, { backgroundColor: tone.outline }]} />
            {snoozeTarget && (
              <>
                <View style={home.sheetHeader}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="titleLarge" style={{ color: tone.text, fontWeight: '700' }}>
                      稍后提醒
                    </Text>
                    <Text variant="bodyMedium" numberOfLines={1} style={{ color: tone.muted }}>
                      {snoozeTarget.title}
                    </Text>
                  </View>
                  <IconButton
                    icon="close"
                    accessibilityLabel="关闭稍后提醒"
                    onPress={() => setSnoozeTarget(null)}
                  />
                </View>

                <View style={home.snoozeGrid}>
                  {[
                    { label: '5 分钟后', minutes: 5 },
                    { label: '10 分钟后', minutes: 10 },
                    { label: '30 分钟后', minutes: 30 },
                    { label: '1 小时后', minutes: 60 },
                  ].map(({ label, minutes }) => (
                    <Pressable
                      key={minutes}
                      accessibilityRole="button"
                      onPress={() => void snoozeItem(snoozeTarget, Date.now() + minutes * 60_000)}
                      style={({ pressed }) => [
                        home.snoozeOption,
                        { backgroundColor: tone.elevated, borderColor: tone.divider },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <MaterialCommunityIcons name="clock-fast" size={18} color={tone.accent} />
                      <Text variant="titleSmall" style={{ color: tone.text, fontWeight: '600' }}>
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const next = new Date();
                      next.setDate(next.getDate() + 1);
                      next.setHours(9, 0, 0, 0);
                      void snoozeItem(snoozeTarget, next.getTime());
                    }}
                    style={({ pressed }) => [
                      home.snoozeOption,
                      { backgroundColor: tone.elevated, borderColor: tone.divider },
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name="weather-sunset-up"
                      size={18}
                      color={tone.accent}
                    />
                    <Text variant="titleSmall" style={{ color: tone.text, fontWeight: '600' }}>
                      明天 09:00
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const target = snoozeTarget;
                      setSnoozeTarget(null);
                      const initial = localFields(new Date(Date.now() + 60 * 60_000));
                      pickWallDateTime(
                        initial,
                        (fields) => {
                          try {
                            const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
                            const untilMs = resolveWallTime(wallTimeString(fields), zone);
                            if (untilMs <= Date.now()) {
                              setError('请选择未来的提醒时间。');
                              return;
                            }
                            void snoozeItem(target, untilMs);
                          } catch (failure) {
                            setError(errorMessage(failure));
                          }
                        },
                        {
                          title: '自定义稍后时间',
                          earliestDate: localFields(new Date()).anchorLocalDate,
                          initialTab: 'time',
                        },
                      );
                    }}
                    style={({ pressed }) => [
                      home.snoozeOption,
                      { backgroundColor: tone.subtle, borderColor: tone.accent },
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <MaterialCommunityIcons name="calendar-clock" size={18} color={tone.accent} />
                    <Text
                      variant="titleSmall"
                      style={{ color: tone.accentText, fontWeight: '700' }}
                    >
                      自定义时间
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const home = StyleSheet.create({
  header: { gap: 12 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 4,
  },
  heroCopy: { flex: 1, gap: 4 },
  displayTitle: { fontWeight: '700', letterSpacing: -0.6 },
  settingsButton: {
    margin: 0,
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  summaryGridStacked: {
    flexDirection: 'column',
  },
  summaryCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  summaryCardHalf: {
    flex: 1,
    minWidth: 0,
  },
  summaryCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  summaryValue: {
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  list: { gap: 0, paddingBottom: 120 },
  group: { marginTop: 16, marginBottom: 10 },
  separator: { height: 12 },
  card: {
    flexDirection: 'row',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardRail: {
    width: 4,
  },
  cardBody: {
    flex: 1,
  },
  cardMain: {
    padding: 16,
    gap: 6,
  },
  cardTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  clock: {
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cardTitle: {
    fontWeight: '600',
    lineHeight: 24,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  quickAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  sectionFooter: { marginTop: 12, borderRadius: 14 },
  footerWrap: { marginTop: 20 },
  footer: { borderRadius: 14 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 14,
    borderRadius: 999,
    minHeight: 50,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    elevation: 4,
    shadowColor: '#0B0F17',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(11, 15, 23, 0.52)',
  },
  sheetScrim: { flex: 1 },
  sheetContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 14,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 999,
    alignSelf: 'center',
    opacity: 0.5,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  snoozeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  snoozeOption: {
    width: '48.2%',
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
