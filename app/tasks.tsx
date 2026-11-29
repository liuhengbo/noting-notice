import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Checkbox,
  Dialog,
  Portal,
  Searchbar,
  Text,
  useTheme,
} from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage, reminder, type TaskLabels, type TaskSummary } from '../src/features/native';
import { TaskBatch } from '../src/features/task-batch';
import { describeRecurrence, formatAlertTime, taskStatus } from '../src/features/task-display';
import {
  defaultFilters,
  selectTasks,
  statuses,
  type TaskFilters,
} from '../src/features/task-selection';
import { Heading, Hint, Panel, styles } from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

const TaskCard = memo(function TaskCard({
  task,
  tags,
  selected,
  busy,
  onSelect,
}: {
  task: TaskSummary;
  tags: ReadonlyMap<string, string>;
  selected: boolean | null;
  busy: boolean;
  onSelect: (taskId: string) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const when =
    task.nextAlertAtMs === null ? '暂无计划触发' : `下次 ${formatAlertTime(task.nextAlertAtMs)}`;
  return (
    <Panel>
      <View style={styles.row}>
        <Text variant="labelLarge" style={{ color: tone.accent }}>
          {taskStatus(task)}
        </Text>
        <Hint>{task.input.mode === 'ALARM' ? '闹钟' : '普通通知'}</Hint>
        {task.input.priority === 'IMPORTANT' && <Hint>重要</Hint>}
        {task.categoryName && <Hint>{task.categoryName}</Hint>}
      </View>
      <Text
        variant="titleLarge"
        style={styles.heading}
        accessibilityRole="header"
        accessibilityLabel={task.input.title}
        numberOfLines={2}
      >
        {task.input.title}
      </Text>
      <Hint>{describeRecurrence(task.input)}</Hint>
      <Hint>{when}</Hint>
      {task.input.tagIds.length > 0 && (
        <View style={styles.row}>
          {task.input.tagIds.map((id) => tags.has(id) && <Hint key={id}>#{tags.get(id)}</Hint>)}
        </View>
      )}
      {selected === null ? (
        <Button
          mode="outlined"
          contentStyle={styles.button}
          disabled={busy}
          accessibilityLabel={`管理 ${task.input.title}`}
          onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
          onLongPress={() => onSelect(task.id)}
        >
          打开计划
        </Button>
      ) : (
        <Checkbox.Item
          label={selected ? '已选择' : '选择'}
          labelVariant="labelLarge"
          accessibilityLabel={`${selected ? '取消选择' : '选择'} ${task.input.title}`}
          status={selected ? 'checked' : 'unchecked'}
          position="leading"
          disabled={busy}
          style={[
            styles.button,
            list.selection,
            { borderColor: tone.outline, backgroundColor: selected ? tone.subtle : tone.surface },
          ]}
          onPress={() => onSelect(task.id)}
        />
      )}
    </Panel>
  );
});

export default function Tasks() {
  const { tone } = useTheme<AppTheme>();
  const params = useLocalSearchParams<{ category?: string; tag?: string }>();
  const [tasks, setTasks] = useState<TaskSummary[] | null>(null);
  const [labels, setLabels] = useState<TaskLabels | null>(null);
  const [filters, setFilters] = useState<TaskFilters>(() => ({
    ...defaultFilters,
    category: params.category ?? '',
    tag: params.tag ?? '',
  }));
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const batchRunning = useRef(false);
  const query = useDeferredValue(search);
  const [error, setError] = useState('');
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const [data, options] = await Promise.all([reminder.listTasks(), reminder.getTaskLabels()]);
      if (request.current === id) {
        setTasks(data);
        setLabels(options);
        setError('');
      }
    } catch (failure) {
      if (request.current === id) setError(errorMessage(failure));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      const subscription = reminder.addListener('reminderDataChanged', () => {
        if (!batchRunning.current) void load();
      });
      return () => {
        request.current++;
        subscription.remove();
      };
    }, [load]),
  );

  const tagNames = useMemo(() => new Map(labels?.tags.map(({ id, name }) => [id, name])), [labels]);
  const visible = useMemo(
    () => selectTasks(tasks ?? [], filters, query, tagNames),
    [tasks, filters, query, tagNames],
  );
  const filterCount = [
    filters.category,
    filters.tag,
    filters.mode,
    filters.frequency,
    filters.priority,
  ].filter(Boolean).length;
  const filtered = search.trim() || filters.status !== '全部' || filterCount > 0;
  const selectedTasks = tasks?.filter(({ id }) => selected?.has(id)) ?? [];
  const hiddenSelected =
    selectedTasks.length - visible.filter(({ id }) => selected?.has(id)).length;

  const toggleSelection = useCallback((id: string) => {
    if (batchRunning.current) return;
    setSelected((current) => {
      const next = new Set(current ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  function change<K extends keyof TaskFilters>(key: K, value: TaskFilters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function filterGroup<K extends keyof TaskFilters>(
    title: string,
    key: K,
    options: { value: TaskFilters[K]; label: string }[],
  ) {
    return (
      <View style={list.header}>
        <Text variant="titleMedium" accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.row}>
          {options.map(({ value, label }) => (
            <Button
              key={value}
              mode={filters[key] === value ? 'contained-tonal' : 'outlined'}
              contentStyle={styles.button}
              accessibilityState={{ selected: filters[key] === value }}
              onPress={() => change(key, value)}
            >
              {label}
            </Button>
          ))}
        </View>
      </View>
    );
  }

  const controls = (
    <View style={list.header}>
      <Searchbar
        placeholder="搜索标题、备注或标签"
        accessibilityLabel="搜索标题、备注或标签"
        clearAccessibilityLabel="清除搜索"
        value={search}
        onChangeText={setSearch}
      />
      <View style={styles.row}>
        {statuses.map((option) => (
          <Button
            key={option}
            mode={option === filters.status ? 'contained-tonal' : 'text'}
            contentStyle={styles.button}
            compact
            accessibilityState={{ selected: option === filters.status }}
            onPress={() => change('status', option)}
          >
            {option}
          </Button>
        ))}
      </View>
      <View style={styles.row}>
        <Button
          mode="outlined"
          contentStyle={styles.button}
          disabled={batchBusy}
          onPress={() => setShowFilters(true)}
        >
          筛选和排序{filterCount ? ` · ${filterCount}` : ''}
        </Button>
        <Button
          contentStyle={styles.button}
          disabled={!tasks || batchBusy}
          onPress={() => setSelected(selected === null ? new Set() : null)}
        >
          {selected === null ? '批量编辑' : '退出批量选择'}
        </Button>
        {tasks && <Hint>{visible.length} 项任务</Hint>}
      </View>
      {selected !== null && (
        <TaskBatch
          tasks={selectedTasks}
          hidden={hiddenSelected}
          categories={labels?.categories ?? []}
          onRunningChange={(value) => {
            batchRunning.current = value;
            setBatchBusy(value);
          }}
          onRefresh={load}
        />
      )}
      {!!error && (
        <Panel>
          <Text accessibilityLiveRegion="polite" style={{ color: tone.danger }}>
            {error}
          </Text>
          <Button onPress={load}>重试</Button>
        </Panel>
      )}
      {!tasks && !error && <ActivityIndicator accessibilityLabel="正在读取任务" />}
    </View>
  );

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: tone.background }}
    >
      <FlatList
        data={visible}
        keyExtractor={(task) => task.id}
        contentContainerStyle={[styles.scroll, list.content]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={controls}
        ListEmptyComponent={
          tasks && !error ? (
            <Panel>
              <Heading>{filtered ? '没有匹配的提醒' : '还没有提醒'}</Heading>
              {filtered ? (
                <Button
                  onPress={() => {
                    setFilters(defaultFilters);
                    setSearch('');
                  }}
                >
                  清除筛选
                </Button>
              ) : (
                <Button
                  mode="contained"
                  contentStyle={styles.button}
                  onPress={() => router.push('/create')}
                >
                  新建提醒
                </Button>
              )}
            </Panel>
          ) : undefined
        }
        ItemSeparatorComponent={() => <View style={list.separator} />}
        renderItem={({ item }) => (
          <TaskCard
            task={item}
            tags={tagNames}
            selected={selected?.has(item.id) ?? null}
            busy={batchBusy}
            onSelect={toggleSelection}
          />
        )}
      />
      <Portal>
        <Dialog visible={showFilters} onDismiss={() => setShowFilters(false)}>
          <Dialog.Title>筛选和排序</Dialog.Title>
          <Dialog.ScrollArea style={{ maxHeight: 386 }}>
            <ScrollView contentContainerStyle={list.filterContent}>
              {filterGroup('排序', 'sort', [
                { value: 'NEXT', label: '重要、下次时间' },
                { value: 'UPDATED', label: '最近修改' },
              ])}
              {filterGroup('提醒方式', 'mode', [
                { value: '', label: '全部方式' },
                { value: 'ALARM', label: '闹钟' },
                { value: 'NOTIFICATION', label: '普通通知' },
              ])}
              {filterGroup('重复频率', 'frequency', [
                { value: '', label: '全部频率' },
                { value: 'ONCE', label: '一次性' },
                { value: 'DAILY', label: '按天' },
                { value: 'WEEKLY', label: '按周' },
                { value: 'MONTHLY', label: '按月' },
                { value: 'YEARLY', label: '按年' },
              ])}
              {filterGroup('优先级', 'priority', [
                { value: '', label: '全部优先级' },
                { value: 'NORMAL', label: '普通' },
                { value: 'IMPORTANT', label: '重要' },
              ])}
              {filterGroup('分类', 'category', [
                { value: '', label: '全部分类' },
                { value: 'none', label: '未分类' },
                ...(labels?.categories ?? []).map(({ id, name }) => ({ value: id, label: name })),
              ])}
              {filterGroup('标签', 'tag', [
                { value: '', label: '全部标签' },
                ...(labels?.tags ?? []).map(({ id, name }) => ({ value: id, label: name })),
              ])}
            </ScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button contentStyle={styles.button} onPress={() => setFilters(defaultFilters)}>
              清除筛选
            </Button>
            <Button contentStyle={styles.button} onPress={() => setShowFilters(false)}>
              完成
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </SafeAreaView>
  );
}

const list = StyleSheet.create({
  content: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  header: { gap: 12, marginBottom: 16 },
  separator: { height: 12 },
  selection: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  filterContent: { paddingVertical: 12 },
});
