import { Temporal } from '@js-temporal/polyfill';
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
import { Heading, Hint, Page, Panel, styles } from '../src/features/ui';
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
        <Heading>
          {year} 年 {monthNumber} 月
        </Heading>
        <View style={styles.row}>
          <IconButton
            icon="chevron-left"
            accessibilityLabel="上个月"
            style={calendar.control}
            disabled={year === 1 && monthNumber === 1}
            onPress={() => selectMonth(month.subtract({ months: 1 }))}
          />
          <IconButton
            icon="chevron-right"
            accessibilityLabel="下个月"
            style={calendar.control}
            disabled={year === 9999 && monthNumber === 12}
            onPress={() => selectMonth(month.add({ months: 1 }))}
          />
          <Button
            mode="text"
            contentStyle={styles.button}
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
              style={[calendar.weekday, { color: tone.muted }]}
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
              const displayDay = Number(day.slice(-2));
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
                      backgroundColor: chosen ? tone.subtle : tone.surface,
                      borderColor: current || chosen ? tone.accent : 'transparent',
                    },
                  ]}
                >
                  <Text variant="bodyMedium" style={{ color: chosen ? tone.accent : tone.text }}>
                    {displayDay}
                  </Text>
                  {entries.length > 0 && (
                    <Text
                      accessible={false}
                      variant="labelSmall"
                      style={{ color: pending ? tone.accent : tone.positive }}
                    >
                      {entries.length <= 99 ? entries.length : '99+'}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <View style={calendar.headingRow}>
        <Heading>
          {date.month} 月 {date.day} 日 · 星期{weekdays[date.dayOfWeek - 1]}
        </Heading>
        {visible && !visible.error && <Hint>{selectedEntries.length} 项提醒</Hint>}
      </View>
      {(!visible || opening) && <ActivityIndicator accessibilityLabel="正在读取期次" />}
      {!!(visible?.error || actionError) && (
        <Panel>
          <Text accessibilityLiveRegion="polite" style={{ color: tone.danger }}>
            {actionError || visible?.error}
          </Text>
          <Button onPress={() => void reload.current?.()}>重试</Button>
        </Panel>
      )}
      {visible && !visible.error && selectedEntries.length === 0 && (
        <Panel>
          <Hint>这一天没有提醒。</Hint>
        </Panel>
      )}
      {selectedEntries.map((item) => {
        const itemKey = item.occurrenceId ?? `${item.segmentId}/${item.nominalLocalDateTime}`;
        return (
          <Panel key={itemKey}>
            <View style={styles.row}>
              <Text
                variant="titleMedium"
                style={{ color: tone.accent, fontVariant: ['tabular-nums'] }}
              >
                {item.localDateTime.slice(11, 16)}
              </Text>
              <Hint>
                {item.mode === 'ALARM' ? '闹钟' : '普通通知'} · {entryStatus(item)}
              </Hint>
            </View>
            <Text variant="titleLarge" style={styles.heading}>
              {item.title}
            </Text>
            {item.overrideKind === 'MOVE' && (
              <Hint>原定 {item.nominalLocalDateTime.replace('T', ' ').slice(0, 16)}</Hint>
            )}
            <View style={styles.row}>
              <Button
                mode="outlined"
                contentStyle={styles.button}
                disabled={opening}
                accessibilityLabel={`查看 ${item.title} 的期次`}
                onPress={() => void open(item)}
              >
                查看期次
              </Button>
              {item.taskLifecycle === 'ACTIVE' && (
                <Button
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
  control: { width: 48, height: 48, margin: 0 },
  scopeOptions: { gap: 8 },
  grid: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 5, paddingVertical: 10, gap: 3 },
  week: { flexDirection: 'row', gap: 2 },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  cell: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
