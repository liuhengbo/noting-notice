import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
import {
  Banner,
  ChoiceChip,
  EmptyState,
  Hint,
  StatusPill,
  styles,
  type PillTone,
} from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

function statusTone(task: TaskSummary): PillTone {
  if (task.lifecycle === 'DELETED') return 'danger';
  if (task.lifecycle === 'TERMINATED') return 'neutral';
  return task.input.enabled ? 'positive' : 'warning';
}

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
  const isAlarm = task.input.mode === 'ALARM';
  const when =
    task.nextAlertAtMs === null ? '暂无计划触发' : `下次 ${formatAlertTime(task.nextAlertAtMs)}`;

  const openDetail = () => router.push({ pathname: '/task/[id]', params: { id: task.id } });

  const content = (
    <>
      <View style={list.cardTopRow}>
        <View style={list.pills}>
          <StatusPill label={taskStatus(task)} variant={statusTone(task)} />
          <StatusPill
            label={isAlarm ? '闹钟' : '普通通知'}
            icon={isAlarm ? 'alarm' : 'bell-outline'}
            variant={isAlarm ? 'accent' : 'neutral'}
          />
          {task.input.priority === 'IMPORTANT' && (
            <StatusPill label="重要" icon="star-outline" variant="warning" />
          )}
          {task.categoryName && (
            <StatusPill label={task.categoryName} icon="folder-outline" variant="neutral" />
          )}
        </View>
        {selected === null && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`管理 ${task.input.title}`}
            disabled={busy}
            hitSlop={8}
            onPress={openDetail}
            style={list.chevronBtn}
          >
            <MaterialCommunityIcons
              name="chevron-right"
              size={20}
              color={tone.muted}
              accessible={false}
            />
          </Pressable>
        )}
      </View>

      <Text
        variant="titleMedium"
        style={[list.cardTitle, { color: tone.text }]}
        accessibilityRole="header"
        accessibilityLabel={task.input.title}
        numberOfLines={2}
      >
        {task.input.title}
      </Text>

      <View style={list.metaGroup}>
        <View style={list.metaRow}>
          <MaterialCommunityIcons name="repeat" size={14} color={tone.muted} />
          <Text variant="bodySmall" style={{ color: tone.muted, flex: 1 }}>
            {describeRecurrence(task.input)}
          </Text>
        </View>
        <View style={list.metaRow}>
          <MaterialCommunityIcons name="clock-outline" size={14} color={tone.accent} />
          <Text
            variant="bodySmall"
            style={{ color: tone.accent, fontVariant: ['tabular-nums'], flex: 1 }}
          >
            {when}
          </Text>
        </View>
      </View>

      {task.input.tagIds.length > 0 && (
        <View style={styles.row}>
          {task.input.tagIds.map(
            (id) =>
              tags.has(id) && (
                <View key={id} style={[list.tagChip, { backgroundColor: tone.elevated }]}>
                  <Text variant="labelSmall" style={{ color: tone.muted }}>
                    #{tags.get(id)}
                  </Text>
                </View>
              ),
          )}
        </View>
      )}
    </>
  );

  if (selected === null) {
    return (
      <Pressable
        accessible={false}
        disabled={busy}
        onPress={openDetail}
        onLongPress={() => onSelect(task.id)}
        style={({ pressed }) => [
          list.card,
          {
            backgroundColor: tone.surface,
            borderColor: tone.divider,
          },
          pressed && { opacity: 0.82 },
        ]}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View
      style={[
        list.card,
        {
          backgroundColor: tone.surface,
          borderColor: selected ? tone.accent : tone.divider,
        },
      ]}
    >
      {content}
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
          {
            borderColor: selected ? tone.accent : tone.outline,
            backgroundColor: selected ? tone.subtle : tone.elevated,
          },
        ]}
        onPress={() => onSelect(task.id)}
      />
    </View>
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
        setShowFilters(false);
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
      <View style={list.filterSection}>
        <Text
          variant="labelLarge"
          accessibilityRole="header"
          style={{ color: tone.muted, fontWeight: '600' }}
        >
          {title}
        </Text>
        <View style={styles.row}>
          {options.map(({ value, label }) => (
            <ChoiceChip
              key={value}
              label={label}
              selected={filters[key] === value}
              compact
              onPress={() => change(key, value)}
            />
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
        elevation={0}
        style={[list.searchBar, { backgroundColor: tone.surface, borderColor: tone.divider }]}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={list.statusStrip}
      >
        {statuses.map((option) => {
          const active = option === filters.status;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => change('status', option)}
              style={[
                list.statusTab,
                {
                  backgroundColor: active ? tone.accent : tone.surface,
                  borderColor: active ? tone.accent : tone.divider,
                },
              ]}
            >
              <Text
                variant="labelLarge"
                style={{
                  color: active ? tone.onAccent : tone.muted,
                  fontWeight: '600',
                }}
              >
                {option}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={list.toolbar}>
        <View style={styles.row}>
          <Button
            mode={filterCount > 0 ? 'contained' : 'outlined'}
            icon="tune-variant"
            contentStyle={styles.button}
            style={list.toolButton}
            disabled={batchBusy}
            onPress={() => setShowFilters(true)}
          >
            筛选和排序{filterCount ? ` · ${filterCount}` : ''}
          </Button>
          <Button
            mode={selected !== null ? 'contained' : 'outlined'}
            icon={selected === null ? 'checkbox-multiple-outline' : 'close'}
            contentStyle={styles.button}
            style={list.toolButton}
            disabled={!tasks || batchBusy}
            onPress={() => setSelected(selected === null ? new Set() : null)}
          >
            {selected === null ? '批量编辑' : '退出批量选择'}
          </Button>
        </View>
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
        <Banner variant="danger" message={error} actionLabel="重试" onAction={() => void load()} />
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
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={controls}
        ListEmptyComponent={
          tasks && !error ? (
            <EmptyState
              artwork="list"
              title={filtered ? '没有匹配的提醒' : '还没有提醒计划'}
              description={
                filtered
                  ? '试试调整筛选条件或清空搜索关键词。'
                  : '创建一次性或周期性提醒，所有计划都会在这里井然有序地呈现。'
              }
              actionLabel={filtered ? '清除筛选' : '新建提醒'}
              onAction={() => {
                if (filtered) {
                  setFilters(defaultFilters);
                  setSearch('');
                } else {
                  router.push('/create');
                }
              }}
            />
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
        <Dialog
          visible={showFilters}
          onDismiss={() => setShowFilters(false)}
          style={[list.filterDialog, { backgroundColor: tone.surface }]}
        >
          <Dialog.Title style={{ color: tone.text, fontWeight: '700' }}>筛选和排序</Dialog.Title>
          <Dialog.ScrollArea style={{ maxHeight: 420, borderColor: tone.divider }}>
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
                { value: 'DAILY', label: '每天' },
                { value: 'WORKDAYS', label: '工作日' },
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
          <Dialog.Actions style={list.filterActions}>
            <Button contentStyle={styles.button} onPress={() => setFilters(defaultFilters)}>
              清除筛选
            </Button>
            <Button
              mode="contained"
              style={list.toolButton}
              contentStyle={styles.button}
              onPress={() => setShowFilters(false)}
            >
              完成
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      {selected === null && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="新建提醒"
          onPress={() => router.push('/create')}
          style={({ pressed }) => [
            list.fab,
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
      )}
    </SafeAreaView>
  );
}

const list = StyleSheet.create({
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingBottom: 100 },
  header: { gap: 12, marginBottom: 16 },
  searchBar: { borderRadius: 16, borderWidth: 1 },
  statusStrip: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  statusTab: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toolButton: { borderRadius: 12 },
  separator: { height: 12 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  chevronBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  pills: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cardTitle: { fontWeight: '600', lineHeight: 24 },
  metaGroup: { gap: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tagChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  selection: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    borderRadius: 999,
    minHeight: 54,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    elevation: 4,
    shadowColor: '#0B0F17',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
  },
  filterDialog: { borderRadius: 24 },
  filterContent: { paddingVertical: 14, gap: 18 },
  filterSection: { gap: 10 },
  filterActions: { paddingHorizontal: 16, paddingBottom: 14, gap: 8 },
});
