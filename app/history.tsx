import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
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
import { Heading, Hint, Panel, styles } from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

const statuses: (HistoryStatus | null)[] = [null, 'COMPLETED', 'SKIPPED', 'MISSED'];
const periods = [null, 7, 30, 365] as const;
type Period = (typeof periods)[number];

const HistoryCard = memo(function HistoryCard({ item }: { item: HistoryEntry }) {
  return (
    <Panel>
      <Hint>
        {occurrenceStatusText[item.status]} · {formatAlertTime(item.handledAtMs)}
      </Hint>
      <Heading>{item.title}</Heading>
      <Hint>原定 {formatAlertTime(item.nominalDueAtMs)}</Hint>
      {!!item.skipReason && <Text variant="bodyMedium">{item.skipReason}</Text>}
      <View style={styles.row}>
        <Button
          mode="outlined"
          contentStyle={styles.button}
          accessibilityLabel={`查看 ${item.title} 的历史期次`}
          onPress={() => router.push({ pathname: '/occurrence/[id]', params: { id: item.id } })}
        >
          查看期次
        </Button>
        <Button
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
        ListHeaderComponent={
          <View>
            {taskId && <Heading>本任务的历史</Heading>}
            <View style={styles.row} accessibilityLabel="按状态筛选">
              {statuses.map((option) => (
                <Button
                  key={option ?? 'all'}
                  mode={option === status ? 'contained-tonal' : 'text'}
                  contentStyle={styles.button}
                  accessibilityState={{ selected: option === status }}
                  compact
                  onPress={() => setStatus(option)}
                >
                  {option ? occurrenceStatusText[option] : '全部状态'}
                </Button>
              ))}
            </View>
            <View style={styles.row} accessibilityLabel="按时间筛选">
              {periods.map((option) => (
                <Button
                  key={option ?? 'all'}
                  mode={option === period ? 'contained-tonal' : 'text'}
                  contentStyle={styles.button}
                  accessibilityState={{ selected: option === period }}
                  compact
                  onPress={() => setPeriod(option)}
                >
                  {option === null ? '全部时间' : `近 ${option} 天`}
                </Button>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          error ? (
            <Panel>
              <Text accessibilityLiveRegion="polite" style={{ color: tone.danger }}>
                {error}
              </Text>
              <Button onPress={() => void load()}>重试</Button>
            </Panel>
          ) : page === null ? (
            <ActivityIndicator accessibilityLabel="正在读取历史" />
          ) : (
            <Panel>
              <Heading>
                {status ? `没有${occurrenceStatusText[status]}的提醒` : '还没有处理记录'}
              </Heading>
            </Panel>
          )
        }
        ListFooterComponent={
          page?.items.length ? (
            <View>
              {!!error && <Text accessibilityLiveRegion="polite">{error}</Text>}
              {page.hasMore && (
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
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

const history = StyleSheet.create({ separator: { height: 12 } });
