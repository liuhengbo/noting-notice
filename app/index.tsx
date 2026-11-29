import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, SectionList, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type Dashboard,
  type ReminderItem,
} from '../src/features/native';
import { frequencyLabels } from '../src/features/recurrence-form';
import { formatReminderClock, formatReminderDate } from '../src/features/task-display';
import { Heading, Hint, Panel, styles } from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

function ReminderCard({ item }: { item: ReminderItem }) {
  const { tone } = useTheme<AppTheme>();
  const time = item.nextAlertAtMs ?? item.dueAtMs;
  const label = item.mode === 'ALARM' ? '闹钟' : '普通通知';
  return (
    <Panel>
      <View style={styles.row}>
        <Text variant="titleMedium" style={{ color: tone.accent, fontVariant: ['tabular-nums'] }}>
          {formatReminderClock(time)}
        </Text>
        <Hint>
          {label} · {frequencyLabels[item.frequency]}
        </Hint>
      </View>
      <Text variant="titleLarge" style={styles.heading}>
        {item.title}
      </Text>
      <Hint>{formatReminderDate(time)}</Hint>
      <Button
        mode="outlined"
        contentStyle={styles.button}
        accessibilityLabel={`查看 ${item.title}`}
        onPress={() => router.push({ pathname: '/occurrence/[id]', params: { id: item.id } })}
      >
        查看详情
      </Button>
    </Panel>
  );
}

export default function Home() {
  const { tone } = useTheme<AppTheme>();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const load = useCallback(async () => {
    try {
      const [data, schedule] = await Promise.all([reminder.getDashboard(), reminder.reconcile()]);
      setDashboard(data);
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

  const pending = dashboard?.pending ?? [];
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  const overdue = pending.filter((item) => item.dueAtMs <= now.getTime());
  const dueToday = pending.filter(
    (item) => item.dueAtMs > now.getTime() && item.dueAtMs < tomorrow.getTime(),
  );
  const upcoming = pending.filter((item) => item.dueAtMs >= tomorrow.getTime());
  const missed = dashboard?.missed ?? [];
  const sections = [
    { title: '待处理', data: overdue },
    { title: '今日计划', data: dueToday },
    {
      title: '接下来',
      data: upcoming.slice(0, 5),
      more: upcoming.length > 5 ? 'calendar' : undefined,
    },
    {
      title: '错过的提醒',
      data: missed.slice(0, 5),
      more: missed.length > 5 ? 'missed' : undefined,
    },
    { title: '近期历史', data: dashboard?.recent ?? [] },
  ].filter(({ data }) => data.length > 0);
  const today = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(now);
  const header = (
    <View style={home.header}>
      <View style={home.hero}>
        <Text variant="bodyMedium" style={{ color: tone.muted }}>
          {today}
        </Text>
        <Text variant="displaySmall" accessibilityRole="header" style={styles.heading}>
          今天
        </Text>
        <Text variant="bodyLarge" style={{ color: tone.muted }}>
          {dashboard ? `${overdue.length} 项待处理 · 今天还有 ${dueToday.length} 项` : '提醒时间线'}
        </Text>
      </View>
      <View style={styles.row}>
        <Button
          mode="contained"
          icon="plus"
          contentStyle={styles.button}
          onPress={() => router.push('/create')}
        >
          新建提醒
        </Button>
        <Button mode="text" contentStyle={styles.button} onPress={() => router.push('/settings')}>
          检查权限
        </Button>
      </View>
      {!!warning && (
        <Panel>
          <Text
            variant="bodyMedium"
            accessibilityLiveRegion="polite"
            style={{ color: tone.warning }}
          >
            {warning}
          </Text>
        </Panel>
      )}
      {!!error && (
        <Panel>
          <Text accessibilityLiveRegion="polite" style={{ color: tone.danger }}>
            {error}
          </Text>
          <Button onPress={load}>重试</Button>
        </Panel>
      )}
      {!dashboard && !error && <ActivityIndicator accessibilityLabel="正在读取提醒" />}
      {dashboard && pending.length === 0 && (
        <Panel>
          <Heading>暂无待处理提醒</Heading>
          <Hint>选一个日期和时间，如期会通过你选择的方式提醒你。</Hint>
        </Panel>
      )}
    </View>
  );
  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: tone.background }}
    >
      <SectionList
        sections={sections}
        keyExtractor={({ id }) => id}
        contentContainerStyle={[styles.scroll, styles.content, home.list]}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <View style={home.group}>
            <Heading>{section.title}</Heading>
          </View>
        )}
        renderItem={({ item }) => <ReminderCard item={item} />}
        ItemSeparatorComponent={() => <View style={home.separator} />}
        renderSectionFooter={({ section }) =>
          section.more ? (
            <Button
              mode="outlined"
              style={home.footer}
              contentStyle={styles.button}
              onPress={() =>
                section.more === 'calendar'
                  ? router.push('/calendar')
                  : router.push({ pathname: '/history', params: { status: 'MISSED' } })
              }
            >
              {section.more === 'calendar' ? '查看日历中的后续计划' : '查看全部错过的提醒'}
            </Button>
          ) : null
        }
        ListFooterComponent={
          <Button
            mode="outlined"
            style={home.footer}
            contentStyle={styles.button}
            onPress={() => router.push('/history')}
          >
            查看全部历史
          </Button>
        }
      />
    </SafeAreaView>
  );
}

const home = StyleSheet.create({
  hero: { gap: 6, paddingVertical: 8 },
  header: { gap: 20 },
  list: { gap: 0 },
  group: { marginTop: 20, marginBottom: 12 },
  separator: { height: 12 },
  footer: { marginTop: 20 },
});
