import { Temporal } from '@js-temporal/polyfill';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Dialog,
  IconButton,
  Portal,
  Text,
  useTheme,
} from 'react-native-paper';
import { calendarWeeks } from '../src/domain/calendar';
import { errorMessage, reminder, type CalendarOccurrence } from '../src/features/native';
import { occurrenceStatusText } from '../src/features/task-display';
import {
  Banner,
  EmptyState,
  Heading,
  Hint,
  Page,
  Panel,
  StatusPill,
  styles,
  type PillTone,
} from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];

interface MonthData {
  month: string;
  entries: CalendarOccurrence[];
  error: string;
}

type EditScope = 'single' | 'following' | 'all';

function entryStatus(item: CalendarOccurrence) {
  if (item.status === 'PENDING') {
    if (!item.taskEnabled) return '已暂停';
    if (item.occurrenceId === null) return '已计划';
  }
  return occurrenceStatusText[item.status];
}

function entryStatusTone(item: CalendarOccurrence): PillTone {
  if (item.status === 'COMPLETED') return 'positive';
  if (item.status === 'MISSED') return 'danger';
  if (item.status === 'SKIPPED') return 'neutral';
  if (!item.taskEnabled) return 'warning';
  return 'accent';
}

export default function CalendarPage() {
  const { tone } = useTheme<AppTheme>();
  const today = Temporal.Now.plainDateISO();
  const [month, setMonth] = useState(() => today.toPlainYearMonth());
  const [selected, setSelected] = useState(() => today.toString());
  const [data, setData] = useState<MonthData | null>(null);
  const reload = useRef<(() => Promise<void>) | null>(null);
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const [actionError, setActionError] = useState('');
  const [editing, setEditing] = useState<CalendarOccurrence | null>(null);
  const { year, month: monthNumber } = month;
  const key = month.toString();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let request = 0;
      async function load() {
        const current = ++request;
        try {
          const entries = await reminder.getCalendar(year, monthNumber);
          if (active && current === request) setData({ month: key, entries, error: '' });
        } catch (failure) {
          if (active && current === request) {
            setData({ month: key, entries: [], error: errorMessage(failure) });
          }
        }
      }
      reload.current = load;
      void load();
      const updates = reminder.addListener('reminderDataChanged', load);
      const foreground = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => {
        active = false;
        if (reload.current === load) reload.current = null;
        updates.remove();
        foreground.remove();
      };
    }, [key, year, monthNumber]),
  );

  function selectMonth(next: Temporal.PlainYearMonth, date = next.toPlainDate({ day: 1 })) {
    setMonth(next);
    setSelected(date.toString());
    setActionError('');
  }

  async function open(item: CalendarOccurrence, scope?: EditScope) {
    if (openingRef.current) return;
    setEditing(null);
    if (scope === 'all') {
      router.push({ pathname: '/edit-task/[id]', params: { id: item.taskId } });
      return;
    }
    openingRef.current = true;
    setOpening(true);
    setActionError('');
    try {
      const id =
        item.occurrenceId ??
        (await reminder.openCalendarOccurrence(
          item.taskId,
          item.segmentId,
          item.nominalLocalDateTime.slice(0, 10),
        ));
      if (scope === 'following') {
        router.push({
          pathname: '/edit-task/[id]',
          params: { id: item.taskId, occurrenceId: id },
        });
      } else {
        router.push({ pathname: '/occurrence/[id]', params: scope ? { id, scope } : { id } });
      }
    } catch (failure) {
      setActionError(errorMessage(failure));
      void reload.current?.();
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  }

  const visible = data?.month === key ? data : null;
  const days = new Map<string, CalendarOccurrence[]>();
  for (const entry of visible?.entries ?? []) {
    const day = entry.localDateTime.slice(0, 10);
    const entries = days.get(day);
    if (entries) entries.push(entry);
    else days.set(day, [entry]);
  }
  const date = Temporal.PlainDate.from(selected);
  const selectedEntries = days.get(selected) ?? [];

  return (
    <Page>
      <View style={calendar.headingRow}>
        <Text
          variant="headlineSmall"
          accessibilityRole="header"
          style={[styles.heading, { color: tone.text, fontVariant: ['tabular-nums'] }]}
        >
          {year} 年 {monthNumber} 月
        </Text>
        <View style={styles.row}>
          <IconButton
            icon="chevron-left"
            mode="outlined"
            accessibilityLabel="上个月"
            style={[calendar.control, { borderColor: tone.divider, backgroundColor: tone.surface }]}
            disabled={year === 1 && monthNumber === 1}
            onPress={() => selectMonth(month.subtract({ months: 1 }))}
          />
          <IconButton
            icon="chevron-right"
            mode="outlined"
            accessibilityLabel="下个月"
            style={[calendar.control, { borderColor: tone.divider, backgroundColor: tone.surface }]}
            disabled={year === 9999 && monthNumber === 12}
            onPress={() => selectMonth(month.add({ months: 1 }))}
          />
          <Button
            mode="contained-tonal"
            compact
            contentStyle={calendar.todayButton}
            style={calendar.todayChip}
            onPress={() => selectMonth(today.toPlainYearMonth(), today)}
          >
            今天
          </Button>
        </View>
      </View>

      <View style={[calendar.grid, { backgroundColor: tone.surface, borderColor: tone.divider }]}>
        <View style={calendar.week}>
          {weekdays.map((day) => (
            <Text
              key={day}
              variant="labelMedium"
              style={[calendar.weekday, { color: tone.muted, fontWeight: '600' }]}
              accessibilityLabel={`星期${day}`}
            >
              {day}
            </Text>
          ))}
        </View>
        {calendarWeeks(month).map((week, index) => (
          <View key={index} style={calendar.week}>
            {week.map((day, column) => {
              if (day === null) return <View key={column} style={calendar.cell} />;
              const chosen = day === selected;
              const current = day === today.toString();
              const entries = days.get(day) ?? [];
              const pending = entries.some(
                (item) => item.status === 'PENDING' || item.status === 'SNOOZED',
              );
              const missed = entries.some((item) => item.status === 'MISSED');
              const displayDay = Number(day.slice(-2));
              const dotColor = chosen
                ? tone.onAccent
                : missed
                  ? tone.danger
                  : pending
                    ? tone.accent
                    : tone.positive;
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityState={{ selected: chosen }}
                  accessibilityLabel={`${monthNumber} 月 ${displayDay} 日${current ? '，今天' : ''}，${entries.length} 项提醒`}
                  onPress={() => {
                    setSelected(day);
                    setActionError('');
                  }}
                  style={[
                    calendar.cell,
                    {
                      backgroundColor: chosen ? tone.accent : current ? tone.subtle : 'transparent',
                      borderColor: current && !chosen ? tone.accent : 'transparent',
                    },
                  ]}
                >
                  <Text
                    variant="bodyMedium"
                    style={{
                      color: chosen ? tone.onAccent : current ? tone.accentText : tone.text,
                      fontWeight: chosen || current ? '700' : '500',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {displayDay}
                  </Text>
                  {entries.length > 0 && (
                    <View style={calendar.markerRow} accessible={false}>
                      <View style={[calendar.dot, { backgroundColor: dotColor }]} />
                      {entries.length > 1 && (
                        <Text
                          variant="labelSmall"
                          style={{
                            color: dotColor,
                            fontSize: 10,
                            fontWeight: '600',
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {entries.length <= 99 ? entries.length : '99+'}
                        </Text>
                      )}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={calendar.headingRow}>
        <View style={calendar.selectedTitleGroup}>
          <Heading>
            {date.month} 月 {date.day} 日 · 星期{weekdays[date.dayOfWeek - 1]}
          </Heading>
          {visible && !visible.error && <Hint>{selectedEntries.length} 项提醒</Hint>}
        </View>
        <Button
          mode="contained-tonal"
          icon="plus"
          compact
          contentStyle={calendar.todayButton}
          style={calendar.todayChip}
          accessibilityLabel={`在 ${date.month} 月 ${date.day} 日新建提醒`}
          onPress={() => router.push({ pathname: '/create', params: { date: selected } })}
        >
          新建
        </Button>
      </View>

      {(!visible || opening) && <ActivityIndicator accessibilityLabel="正在读取期次" />}

      {!!(visible?.error || actionError) && (
        <Banner
          variant="danger"
          message={actionError || visible?.error || ''}
          actionLabel="重试"
          onAction={() => void reload.current?.()}
        />
      )}

      {visible && !visible.error && selectedEntries.length === 0 && (
        <EmptyState
          artwork="list"
          title="这一天没有提醒"
          description="点击其他有标记的日期查看排期，或直接为这一天新建提醒。"
          actionLabel="为这一天新建提醒"
          onAction={() => router.push({ pathname: '/create', params: { date: selected } })}
        />
      )}

      {selectedEntries.map((item) => {
        const itemKey = item.occurrenceId ?? `${item.segmentId}/${item.nominalLocalDateTime}`;
        const isAlarm = item.mode === 'ALARM';
        return (
          <Panel key={itemKey} style={calendar.entryCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`查看 ${item.title} 的期次`}
              disabled={opening}
              onPress={() => void open(item)}
              style={({ pressed }) => [calendar.entryMain, pressed && { opacity: 0.8 }]}
            >
              <View style={calendar.entryTop}>
                <Text
                  variant="titleLarge"
                  style={{
                    color: tone.accent,
                    fontWeight: '700',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {item.localDateTime.slice(11, 16)}
                </Text>
                <View style={calendar.entryPills}>
                  <StatusPill
                    label={isAlarm ? '闹钟' : '普通通知'}
                    icon={isAlarm ? 'alarm' : 'bell-outline'}
                    variant={isAlarm ? 'accent' : 'neutral'}
                  />
                  <StatusPill label={entryStatus(item)} variant={entryStatusTone(item)} />
                </View>
              </View>
              <Text variant="titleMedium" style={[styles.heading, { color: tone.text }]}>
                {item.title}
              </Text>
              {item.overrideKind === 'MOVE' && (
                <View style={calendar.movedRow}>
                  <MaterialCommunityIcons name="calendar-edit" size={14} color={tone.warning} />
                  <Text variant="bodySmall" style={{ color: tone.warning }}>
                    原定 {item.nominalLocalDateTime.replace('T', ' ').slice(0, 16)}
                  </Text>
                </View>
              )}
            </Pressable>
            <View style={[calendar.entryActions, { borderTopColor: tone.divider }]}>
              <Button
                mode="text"
                compact
                contentStyle={styles.button}
                disabled={opening}
                accessibilityLabel={`查看 ${item.title} 的期次`}
                onPress={() => void open(item)}
              >
                查看期次
              </Button>
              {item.taskLifecycle === 'ACTIVE' && (
                <Button
                  mode="contained-tonal"
                  compact
                  contentStyle={styles.button}
                  disabled={opening}
                  accessibilityLabel={`编辑 ${item.title} 的期次`}
                  onPress={() => setEditing(item)}
                >
                  编辑
                </Button>
              )}
            </View>
          </Panel>
        );
      })}

      <Portal>
        <Dialog visible={editing !== null} onDismiss={() => setEditing(null)}>
          <Dialog.Title>编辑范围</Dialog.Title>
          {editing && (
            <Dialog.Content style={calendar.scopeOptions}>
              <Hint>{editing.title}</Hint>
              <Button
                mode="outlined"
                contentStyle={styles.button}
                disabled={!editing.taskEnabled || editing.status === 'COMPLETED'}
                onPress={() => void open(editing, 'single')}
              >
                仅这一次 · 1 项期次
              </Button>
              {editing.frequency !== 'ONCE' && (
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  onPress={() => void open(editing, 'following')}
                >
                  这次及以后
                </Button>
              )}
              <Button
                mode="outlined"
                contentStyle={styles.button}
                onPress={() => void open(editing, 'all')}
              >
                整个计划
              </Button>
              <Hint>编辑计划时，可在保存前预览受影响的期次。</Hint>
            </Dialog.Content>
          )}
          <Dialog.Actions>
            <Button contentStyle={styles.button} onPress={() => setEditing(null)}>
              取消
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </Page>
  );
}

const calendar = StyleSheet.create({
  headingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  selectedTitleGroup: {
    gap: 2,
    flexShrink: 1,
  },
  control: { width: 44, height: 44, margin: 0, borderRadius: 12 },
  todayChip: { borderRadius: 12 },
  todayButton: { minHeight: 44, paddingHorizontal: 6 },
  scopeOptions: { gap: 10 },
  grid: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 8, paddingVertical: 12, gap: 4 },
  week: { flexDirection: 'row', gap: 3 },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  cell: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  markerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  entryCard: { padding: 0, gap: 0, overflow: 'hidden' },
  entryMain: { padding: 16, gap: 6 },
  entryTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  entryPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  movedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entryActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
