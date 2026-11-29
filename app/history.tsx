import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  errorMessage,
  reminder,
  type HistoryEntry,
  type HistorySlice,
  type HistoryStatus,
} from '../src/features/native';
import { formatAlertTime, occurrenceStatusText } from '../src/features/task-display';
import {
  Banner,
  EmptyState,
  Heading,
  Hint,
  Panel,
  StatusPill,
  styles,
  type PillTone,
} from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

const statuses: (HistoryStatus | null)[] = [null, 'COMPLETED', 'SKIPPED', 'MISSED'];
const periods = [null, 7, 30, 365] as const;
type Period = (typeof periods)[number];

function statusTone(status: HistoryStatus): PillTone {
  switch (status) {
    case 'COMPLETED':
      return 'positive';
    case 'MISSED':
      return 'danger';
    default:
      return 'neutral';
  }
}

const HistoryCard = memo(function HistoryCard({ item }: { item: HistoryEntry }) {
  const { tone } = useTheme<AppTheme>();
  return (
    <Panel style={history.card}>
      <View style={history.cardTop}>
        <StatusPill label={occurrenceStatusText[item.status]} variant={statusTone(item.status)} />
        <Text variant="bodySmall" style={{ color: tone.muted, fontVariant: ['tabular-nums'] }}>
          {formatAlertTime(item.handledAtMs)}
        </Text>
      </View>
      <Text variant="titleMedium" style={[styles.heading, { color: tone.text }]}>
        {item.title}
      </Text>
      <Hint>原定 {formatAlertTime(item.nominalDueAtMs)}</Hint>
      {!!item.skipReason && (
        <Text variant="bodyMedium" style={{ color: tone.text }}>
          原因：{item.skipReason}
        </Text>
      )}
      <View style={styles.row}>
        <Button
          mode="outlined"
          compact
          contentStyle={styles.button}
          style={history.btn}
          accessibilityLabel={`查看 ${item.title} 的历史期次`}
          onPress={() => router.push({ pathname: '/occurrence/[id]', params: { id: item.id } })}
        >
          查看期次
        </Button>
        <Button
          compact
          contentStyle={styles.button}
          onPress={() => router.push({ pathname: '/task/[id]', params: { id: item.taskId } })}
        >
          来源计划
        </Button>
      </View>
    </Panel>
  );
});

function HistorySeparator() {
  return <View style={history.separator} />;
}

export default function HistoryPage() {
  const { tone } = useTheme<AppTheme>();
  const params = useLocalSearchParams<{ status?: string; taskId?: string }>();
  const taskId = params.taskId ?? null;
  const [status, setStatus] = useState<HistoryStatus | null>(
    params.status === 'MISSED' ? 'MISSED' : null,
  );
  const [period, setPeriod] = useState<Period>(null);
  const [result, setResult] = useState<
    | (HistorySlice & {
        status: HistoryStatus | null;
        taskId: string | null;
        period: Period;
        since: number | null;
      })
    | null
  >(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const page =
    result?.status === status && result.taskId === taskId && result.period === period
      ? result
      : null;

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoadingMore(false);
    setError('');
    try {
      const day = new Date();
      day.setHours(0, 0, 0, 0);
      if (period !== null) day.setDate(day.getDate() - period + 1);
      const since = period === null ? null : day.getTime();
      const first = await reminder.listHistory(status, null, null, taskId, since);
      if (id === request.current) setResult({ status, taskId, period, since, ...first });
    } catch (failure) {
      if (id === request.current) setError(errorMessage(failure));
    }
  }, [status, taskId, period]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const updates = reminder.addListener('reminderDataChanged', load);
      return () => {
        request.current++;
        updates.remove();
      };
    }, [load]),
  );

  async function loadMore() {
    if (!page || loadingMore) return;
    const last = page.items.at(-1);
    if (!last) return;
    const id = ++request.current;
    setLoadingMore(true);
    setError('');
    try {
      const next = await reminder.listHistory(
        status,
        last.handledAtMs,
        last.id,
        taskId,
        page.since,
      );
      if (id === request.current)
        setResult({ ...page, hasMore: next.hasMore, items: [...page.items, ...next.items] });
    } catch (failure) {
      if (id === request.current) setError(errorMessage(failure));
    } finally {
      if (id === request.current) setLoadingMore(false);
    }
  }

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: tone.background }}
    >
      <FlatList
        data={page?.items ?? []}
        keyExtractor={({ id }) => id}
        contentContainerStyle={[styles.scroll, styles.content]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={history.header}>
            {taskId && <Heading>本任务的历史</Heading>}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={history.pillStrip}
              accessibilityLabel="按状态筛选"
            >
              {statuses.map((option) => {
                const active = option === status;
                return (
                  <Pressable
                    key={option ?? 'all'}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setStatus(option)}
                    style={[
                      history.pillTab,
                      {
                        backgroundColor: active ? tone.accent : tone.surface,
                        borderColor: active ? tone.accent : tone.divider,
                      },
                    ]}
                  >
                    <Text
                      variant="labelLarge"
                      style={{ color: active ? tone.onAccent : tone.muted, fontWeight: '600' }}
                    >
                      {option ? occurrenceStatusText[option] : '全部状态'}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={history.pillStrip}
              accessibilityLabel="按时间筛选"
            >
              {periods.map((option) => {
                const active = option === period;
                return (
                  <Pressable
                    key={option ?? 'all'}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setPeriod(option)}
                    style={[
                      history.pillTab,
                      {
                        backgroundColor: active ? tone.accent : tone.surface,
                        borderColor: active ? tone.accent : tone.divider,
                      },
                    ]}
                  >
                    <Text
                      variant="labelMedium"
                      style={{
                        color: active ? tone.onAccent : tone.muted,
                        fontWeight: active ? '700' : '600',
                      }}
                    >
                      {option === null ? '全部时间' : `近 ${option} 天`}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          error ? (
            <Banner
              variant="danger"
              message={error}
              actionLabel="重试"
              onAction={() => void load()}
            />
          ) : page === null ? (
            <ActivityIndicator accessibilityLabel="正在读取历史" />
          ) : (
            <EmptyState
              artwork="list"
              title={status ? `没有${occurrenceStatusText[status]}的提醒` : '还没有处理记录'}
              description="完成、跳过或错过的提醒期次都会完整归档在这里。"
            />
          )
        }
        ListFooterComponent={
          page?.items.length ? (
            <View style={{ gap: 10 }}>
              {!!error && <Banner variant="danger" message={error} />}
              {page.hasMore && (
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  style={history.btn}
                  loading={loadingMore}
                  disabled={loadingMore}
                  onPress={loadMore}
                >
                  加载更早的记录
                </Button>
              )}
            </View>
          ) : undefined
        }
        renderItem={({ item }) => <HistoryCard item={item} />}
        ItemSeparatorComponent={HistorySeparator}
      />
    </SafeAreaView>
  );
}

const history = StyleSheet.create({
  header: { gap: 10, marginBottom: 4 },
  pillStrip: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  pillTab: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  separator: { height: 12 },
  card: { gap: 8 },
  cardTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  btn: { borderRadius: 12 },
});
