import { MaterialCommunityIcons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text, useTheme } from 'react-native-paper';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type ReminderItem,
  type TaskCommand,
  type TaskDetails,
} from '../../src/features/native';
import { describeRecurrence, formatAlertTime, taskStatus } from '../../src/features/task-display';
import {
  Banner,
  Heading,
  Hint,
  Page,
  Panel,
  SectionHeader,
  StatusPill,
  styles,
  type PillTone,
} from '../../src/features/ui';
import type { AppTheme } from '../../src/theme/theme';

const labels = {
  PENDING: '待处理',
  SNOOZED: '已延迟',
  COMPLETED: '已完成',
  SKIPPED: '已跳过',
  MISSED: '错过',
};

function occurrenceTone(status: ReminderItem['status']): PillTone {
  switch (status) {
    case 'COMPLETED':
      return 'positive';
    case 'MISSED':
      return 'danger';
    case 'SKIPPED':
      return 'neutral';
    default:
      return 'accent';
  }
}

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { tone } = useTheme<AppTheme>();
  const [details, setDetails] = useState<TaskDetails | null | undefined>();
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef<{ action: TaskCommand; revision: number; commandId: string } | null>(
    null,
  );
  const sending = useRef(false);

  const load = useCallback(async () => {
    try {
      setDetails(await reminder.getTaskDetails(id));
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
      const subscription = reminder.addListener('reminderDataChanged', () => void load());
      return () => subscription.remove();
    }, [load]),
  );

  const task = details?.task;
  async function change(action: TaskCommand) {
    if (!task || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    setWarning('');
    if (inFlight.current?.action !== action || inFlight.current.revision !== task.revision) {
      inFlight.current = { action, revision: task.revision, commandId: randomUUID() };
    }
    try {
      const result = await reminder.changeTaskState(
        task.id,
        action,
        inFlight.current.commandId,
        task.revision,
      );
      inFlight.current = null;
      setWarning(scheduleMessage(result));
      await load();
    } catch (failure) {
      setError(errorMessage(failure));
      await load();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function confirm(action: 'TERMINATE' | 'DELETE' | 'PURGE') {
    const confirmText = {
      TERMINATE: {
        title: '终止提醒计划？',
        description: '计划停止触发，已产生的期次与历史仍可查看。终止后无法恢复。',
        button: '确认终止',
      },
      DELETE: {
        title: '删除提醒计划？',
        description: '计划将移到「已删除」，并保留完成、跳过和错过记录。',
        button: '确认删除',
      },
      PURGE: {
        title: '永久删除任务和历史？',
        description: '任务、期次和例外记录将从本机移除，无法恢复。',
        button: '继续',
      },
    }[action];
    Alert.alert(confirmText.title, confirmText.description, [
      { text: '取消', style: 'cancel' },
      {
        text: confirmText.button,
        style: 'destructive',
        onPress: () => {
          if (action !== 'PURGE') {
            void change(action);
            return;
          }
          Alert.alert('再次确认永久删除', task?.input.title, [
            { text: '取消', style: 'cancel' },
            {
              text: '永久删除',
              style: 'destructive',
              onPress: () => {
                void change('PURGE');
              },
            },
          ]);
        },
      },
    ]);
  }

  function occurrenceRow(item: ReminderItem, index: number) {
    const alert = item.nextAlertAtMs;
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/occurrence/[id]', params: { id: item.id } })}
        style={({ pressed }) => [
          detailStyles.occRow,
          index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tone.divider },
          pressed && { backgroundColor: tone.elevated },
        ]}
      >
        <View style={detailStyles.occCopy}>
          <View style={detailStyles.occTop}>
            <StatusPill label={labels[item.status]} variant={occurrenceTone(item.status)} />
            <Text
              variant="titleSmall"
              style={{ color: tone.text, fontVariant: ['tabular-nums'], fontWeight: '600' }}
            >
              {formatAlertTime(item.dueAtMs)}
            </Text>
          </View>
          {alert !== null && alert !== item.dueAtMs && (
            <Hint>下次提醒 {formatAlertTime(alert)}</Hint>
          )}
          {item.completedAtMs !== null && <Hint>完成于 {formatAlertTime(item.completedAtMs)}</Hint>}
          {item.skippedAtMs !== null && <Hint>跳过于 {formatAlertTime(item.skippedAtMs)}</Hint>}
        </View>
        <MaterialCommunityIcons name="chevron-right" size={20} color={tone.muted} />
      </Pressable>
    );
  }

  const active =
    details?.occurrences.filter((item) => item.status === 'PENDING' || item.status === 'SNOOZED') ??
    [];
  const history =
    details?.occurrences
      .filter((item) => item.status !== 'PENDING' && item.status !== 'SNOOZED')
      .reverse() ?? [];

  return (
    <Page>
      {!!error && (
        <Banner
          variant="danger"
          message={error}
          actionLabel="刷新详情"
          onAction={() => void load()}
        />
      )}
      {!!warning && <Banner variant="warning" message={warning} />}
      {details === undefined && !error && <ActivityIndicator accessibilityLabel="正在读取计划" />}
      {details === null && (
        <Panel>
          <Heading>找不到这条计划</Heading>
          <Button onPress={() => router.replace('/tasks')}>查看全部提醒</Button>
        </Panel>
      )}
      {task && (
        <>
          <Panel>
            <View style={styles.row}>
              <StatusPill
                label={taskStatus(task)}
                variant={
                  task.lifecycle === 'DELETED'
                    ? 'danger'
                    : task.lifecycle === 'TERMINATED'
                      ? 'neutral'
                      : task.input.enabled
                        ? 'positive'
                        : 'warning'
                }
              />
              <StatusPill
                label={task.input.mode === 'ALARM' ? '闹钟' : '普通通知'}
                icon={task.input.mode === 'ALARM' ? 'alarm' : 'bell-outline'}
                variant={task.input.mode === 'ALARM' ? 'accent' : 'neutral'}
              />
              {task.input.priority === 'IMPORTANT' && (
                <StatusPill label="重要" icon="star-outline" variant="warning" />
              )}
              {task.categoryName && (
                <StatusPill label={task.categoryName} icon="folder-outline" variant="neutral" />
              )}
            </View>
            <Text
              variant="headlineSmall"
              accessibilityRole="header"
              style={[styles.heading, { color: tone.text }]}
            >
              {task.input.title}
            </Text>
            <View style={detailStyles.metaList}>
              <View style={detailStyles.metaItem}>
                <MaterialCommunityIcons name="repeat" size={16} color={tone.muted} />
                <Text variant="bodyMedium" style={{ color: tone.text, flex: 1 }}>
                  {describeRecurrence(task.input)} · {task.input.localTime.slice(0, 5)}
                </Text>
              </View>
              <View style={detailStyles.metaItem}>
                <MaterialCommunityIcons name="clock-outline" size={16} color={tone.accent} />
                <Text
                  variant="bodyMedium"
                  style={{ color: tone.accent, fontVariant: ['tabular-nums'], flex: 1 }}
                >
                  {task.nextAlertAtMs === null
                    ? '暂无计划触发'
                    : `下次提醒 ${formatAlertTime(task.nextAlertAtMs)}`}
                </Text>
              </View>
            </View>
            {!!task.input.note && (
              <View style={[detailStyles.noteBox, { backgroundColor: tone.elevated }]}>
                <Text variant="bodyMedium" style={{ color: tone.text, lineHeight: 21 }}>
                  {task.input.note}
                </Text>
              </View>
            )}
          </Panel>

          <Panel>
            <Heading>整个计划操作</Heading>
            {task.lifecycle === 'ACTIVE' && (
              <>
                {!task.input.enabled && (
                  <Banner
                    variant="warning"
                    message="暂停期间停止提醒。恢复时从当前时间安排，积压期次可手动处理。"
                  />
                )}
                <View style={styles.row}>
                  <Button
                    mode="contained-tonal"
                    icon="pencil-outline"
                    contentStyle={styles.button}
                    style={detailStyles.actionBtn}
                    disabled={busy}
                    onPress={() =>
                      router.push({ pathname: '/edit-task/[id]', params: { id: task.id } })
                    }
                  >
                    编辑所有期次
                  </Button>
                  <Button
                    mode="outlined"
                    icon={task.input.enabled ? 'pause' : 'play'}
                    contentStyle={styles.button}
                    style={detailStyles.actionBtn}
                    disabled={busy}
                    onPress={() => change(task.input.enabled ? 'PAUSE' : 'RESUME')}
                  >
                    {task.input.enabled ? '暂停计划' : '恢复计划'}
                  </Button>
                  <Button
                    mode="outlined"
                    icon="stop-circle-outline"
                    contentStyle={styles.button}
                    style={detailStyles.actionBtn}
                    disabled={busy}
                    onPress={() => confirm('TERMINATE')}
                  >
                    终止计划
                  </Button>
                </View>
              </>
            )}
            {task.lifecycle === 'DELETED' ? (
              <Button
                mode="outlined"
                icon="delete-forever-outline"
                textColor={tone.danger}
                contentStyle={styles.button}
                style={detailStyles.actionBtn}
                disabled={busy}
                onPress={() => confirm('PURGE')}
              >
                永久删除任务和历史
              </Button>
            ) : (
              <Button
                mode="text"
                icon="trash-can-outline"
                textColor={tone.danger}
                contentStyle={styles.button}
                disabled={busy}
                onPress={() => confirm('DELETE')}
              >
                删除计划
              </Button>
            )}
          </Panel>

          {!!active.length && (
            <View style={detailStyles.section}>
              <SectionHeader title="未完成期次" count={active.length} />
              <Panel padded={false}>{active.map(occurrenceRow)}</Panel>
            </View>
          )}

          <View style={detailStyles.section}>
            <SectionHeader title="历史记录" count={history.length} />
            <Panel padded={false}>
              {history.length ? (
                <>
                  {history.slice(0, 5).map(occurrenceRow)}
                  <View style={[detailStyles.historyFooter, { borderTopColor: tone.divider }]}>
                    <Button
                      mode="outlined"
                      contentStyle={styles.button}
                      style={detailStyles.actionBtn}
                      onPress={() =>
                        router.push({
                          pathname: '/history',
                          params: { taskId: task.id },
                        })
                      }
                    >
                      查看该任务的全部历史
                    </Button>
                  </View>
                </>
              ) : (
                <View style={{ padding: 16 }}>
                  <Hint>完成、跳过或错过的期次会显示在这里。</Hint>
                </View>
              )}
            </Panel>
          </View>
        </>
      )}
    </Page>
  );
}

const detailStyles = StyleSheet.create({
  section: { gap: 10 },
  metaList: { gap: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noteBox: { padding: 12, borderRadius: 12 },
  actionBtn: { borderRadius: 12 },
  occRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 58,
  },
  occCopy: { flex: 1, gap: 4 },
  occTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  historyFooter: {
    padding: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
