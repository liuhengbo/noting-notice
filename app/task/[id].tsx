import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { ActivityIndicator, Button, Divider, Text, useTheme } from 'react-native-paper';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type ReminderItem,
  type TaskCommand,
  type TaskDetails,
} from '../../src/features/native';
import { describeRecurrence, formatAlertTime, taskStatus } from '../../src/features/task-display';
import { Heading, Hint, Page, Panel, styles } from '../../src/features/ui';
import type { AppTheme } from '../../src/theme/theme';

const labels = {
  PENDING: '待处理',
  SNOOZED: '已延迟',
  COMPLETED: '已完成',
  SKIPPED: '已跳过',
  MISSED: '错过',
};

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

  function occurrenceRow(item: ReminderItem) {
    const alert = item.nextAlertAtMs;
    return (
      <View key={item.id}>
        <Divider />
        <Button
          mode="text"
          contentStyle={styles.button}
          onPress={() => router.push({ pathname: '/occurrence/[id]', params: { id: item.id } })}
        >
          {labels[item.status]} · {formatAlertTime(item.dueAtMs)}
        </Button>
        {alert !== null && alert !== item.dueAtMs && <Hint>下次提醒 {formatAlertTime(alert)}</Hint>}
        {item.completedAtMs !== null && <Hint>完成于 {formatAlertTime(item.completedAtMs)}</Hint>}
        {item.skippedAtMs !== null && <Hint>跳过于 {formatAlertTime(item.skippedAtMs)}</Hint>}
      </View>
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
        <Panel>
          <Text accessibilityLiveRegion="polite" style={{ color: tone.danger }}>
            {error}
          </Text>
          <Button onPress={load}>刷新详情</Button>
        </Panel>
      )}
      {!!warning && (
        <Panel>
          <Text accessibilityLiveRegion="polite" style={{ color: tone.warning }}>
            {warning}
          </Text>
        </Panel>
      )}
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
            <Hint>
              {taskStatus(task)} · {task.input.mode === 'ALARM' ? '闹钟' : '普通通知'}
              {task.categoryName ? ` · ${task.categoryName}` : ''}
            </Hint>
            <Heading>{task.input.title}</Heading>
            <Text variant="bodyLarge">
              {describeRecurrence(task.input)} · {task.input.localTime.slice(0, 5)}
            </Text>
            <Hint>
              {task.nextAlertAtMs === null
                ? '暂无计划触发'
                : `下次提醒 ${formatAlertTime(task.nextAlertAtMs)}`}
            </Hint>
            {!!task.input.note && <Text variant="bodyMedium">{task.input.note}</Text>}
          </Panel>
          <Panel>
            <Heading>整个计划</Heading>
            {task.lifecycle === 'ACTIVE' && (
              <>
                {!task.input.enabled && (
                  <Hint>暂停期间停止提醒。恢复时从当前时间安排，积压期次可手动处理。</Hint>
                )}
                <View style={styles.row}>
                  <Button
                    mode="outlined"
                    contentStyle={styles.button}
                    disabled={busy}
                    onPress={() =>
                      router.push({ pathname: '/edit-task/[id]', params: { id: task.id } })
                    }
                  >
                    编辑所有期次
                  </Button>
                  <Button
                    mode="contained-tonal"
                    contentStyle={styles.button}
                    disabled={busy}
                    onPress={() => change(task.input.enabled ? 'PAUSE' : 'RESUME')}
                  >
                    {task.input.enabled ? '暂停计划' : '恢复计划'}
                  </Button>
                  <Button
                    mode="outlined"
                    contentStyle={styles.button}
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
                textColor={tone.danger}
                contentStyle={styles.button}
                disabled={busy}
                onPress={() => confirm('PURGE')}
              >
                永久删除任务和历史
              </Button>
            ) : (
              <Button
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
            <Panel>
              <Heading>未完成期次</Heading>
              {active.map(occurrenceRow)}
            </Panel>
          )}
          <Panel>
            <Heading>历史</Heading>
            {history.length ? (
              <>
                {history.slice(0, 5).map(occurrenceRow)}
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  onPress={() =>
                    router.push({
                      pathname: '/history',
                      params: { taskId: task.id },
                    })
                  }
                >
                  查看该任务的历史
                </Button>
              </>
            ) : (
              <Hint>完成、跳过或错过的期次会显示在这里。</Hint>
            )}
          </Panel>
        </>
      )}
    </Page>
  );
}
