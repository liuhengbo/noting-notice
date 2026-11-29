import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { ActivityIndicator, Button, Dialog, Portal, Text, TextInput } from 'react-native-paper';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type ReminderItem,
  type OccurrenceOverride,
} from '../../src/features/native';
import { resolveWallTime } from '../../src/domain/recurrence';
import { pickWallPart } from '../../src/features/wall-time-picker';
import { localFields, wallTimeString, type WallTime } from '../../src/domain/task-input';
import { occurrenceStatusText } from '../../src/features/task-display';
import { Heading, Hint, Page, Panel, styles } from '../../src/features/ui';

const format = (epoch: number) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: 'long',
    timeStyle: 'short',
    hourCycle: 'h23',
  }).format(epoch);

export default function Occurrence() {
  const { id, scope } = useLocalSearchParams<{ id: string; scope?: string }>();
  const [item, setItem] = useState<ReminderItem | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSkip, setShowSkip] = useState(false);
  const [reason, setReason] = useState('');
  const load = useCallback(async () => {
    try {
      setItem(await reminder.getOccurrence(id));
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const listener = reminder.addListener('reminderDataChanged', () => {
        void load();
      });
      return () => listener.remove();
    }, [load]),
  );

  async function mutate(until?: number) {
    if (!item || busy) return;
    if (until !== undefined && until <= Date.now()) {
      setError('请选择未来的提醒时间。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const command = randomUUID();
      const outcome =
        until === undefined
          ? await reminder.completeOccurrence(item.id, command, item.revision)
          : await reminder.snoozeOccurrence(item.id, until, command, item.revision);
      setError(until === undefined ? '' : scheduleMessage(outcome));
      await load();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function override(operation: OccurrenceOverride) {
    if (!item || busy) return;
    setBusy(true);
    setError('');
    try {
      const outcome = await reminder.overrideOccurrence(
        item.id,
        operation,
        randomUUID(),
        item.revision,
      );
      setError(scheduleMessage(outcome));
      await load();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function chooseTime(
    onSelect: (fields: WallTime) => void = (fields) => {
      try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        void mutate(resolveWallTime(wallTimeString(fields), zone));
      } catch (failure) {
        setError(errorMessage(failure));
      }
    },
  ) {
    const initial = localFields(new Date(Date.now() + 60 * 60_000));
    pickWallPart(
      'date',
      initial,
      (date) => pickWallPart('time', date, onSelect),
      localFields(new Date()).anchorLocalDate,
    );
  }

  const canComplete =
    item?.taskLifecycle === 'ACTIVE' && item.status !== 'COMPLETED' && item.status !== 'SKIPPED';
  const canAct = canComplete && item.taskEnabled;
  const canEditOnce =
    item?.taskEnabled && item.taskLifecycle === 'ACTIVE' && item.status !== 'COMPLETED';
  const singleEdit = scope === 'single';
  return (
    <Page>
      {!!error && (
        <Panel>
          <Text accessibilityLiveRegion="polite">{error}</Text>
        </Panel>
      )}
      {item === undefined && !error && <ActivityIndicator accessibilityLabel="正在读取提醒" />}
      {item === null && (
        <Panel>
          <Heading>找不到这条提醒</Heading>
        </Panel>
      )}
      {item && (
        <Panel>
          <Hint>
            {item.mode === 'ALARM' ? '闹钟' : '普通通知'} · {occurrenceStatusText[item.status]}
          </Hint>
          <Heading>{item.title}</Heading>
          <Text variant="bodyLarge">原定 {format(item.nominalDueAtMs)}</Text>
          {item.overrideKind === 'MOVE' && <Hint>改期至 {format(item.dueAtMs)}</Hint>}
          {item.nextAlertAtMs !== null && <Hint>下次提醒 {format(item.nextAlertAtMs)}</Hint>}
          {item.completedAtMs !== null && <Hint>完成于 {format(item.completedAtMs)}</Hint>}
          {item.skippedAtMs !== null && <Hint>跳过于 {format(item.skippedAtMs)}</Hint>}
          {!!item.skipReason && <Hint>跳过原因 · {item.skipReason}</Hint>}
          {!!item.note && <Text variant="bodyMedium">{item.note}</Text>}
          {item.taskLifecycle === 'ACTIVE' && !item.taskEnabled && <Hint>计划已暂停。</Hint>}
          <Button
            mode="outlined"
            contentStyle={styles.button}
            onPress={() => router.push({ pathname: '/task/[id]', params: { id: item.taskId } })}
          >
            查看整个计划
          </Button>
        </Panel>
      )}
      {singleEdit && item && !canEditOnce && (
        <Panel>
          <Hint>本期目前无法改期或跳过。</Hint>
        </Panel>
      )}
      {!singleEdit && canComplete && (
        <Panel>
          <Button
            mode="contained"
            contentStyle={styles.button}
            disabled={busy}
            loading={busy}
            onPress={() => mutate()}
          >
            完成
          </Button>
          {canAct && (
            <>
              <Heading>稍后提醒</Heading>
              <View style={styles.row}>
                {[5, 10, 30, 60].map((minutes) => (
                  <Button
                    key={minutes}
                    mode="outlined"
                    contentStyle={styles.button}
                    disabled={busy}
                    onPress={() => mutate(Date.now() + minutes * 60_000)}
                  >
                    {minutes} 分钟后
                  </Button>
                ))}
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  disabled={busy}
                  onPress={() => {
                    const tomorrow = new Date();
                    tomorrow.setDate(tomorrow.getDate() + 1);
                    tomorrow.setHours(9, 0, 0, 0);
                    void mutate(tomorrow.getTime());
                  }}
                >
                  明天 09:00
                </Button>
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  disabled={busy}
                  onPress={() => chooseTime()}
                >
                  自定义
                </Button>
              </View>
            </>
          )}
        </Panel>
      )}
      {canEditOnce && (
        <Panel>
          <Heading>仅本期</Heading>
          <Hint>这些操作只影响当前这一期。</Hint>
          <View style={styles.row}>
            {canAct && (
              <>
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  disabled={busy}
                  onPress={() =>
                    chooseTime((fields) => {
                      void override({
                        type: 'MOVE',
                        effectiveLocalDateTime: wallTimeString(fields),
                      });
                    })
                  }
                >
                  改期
                </Button>
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  disabled={busy}
                  onPress={() => {
                    setReason('');
                    setShowSkip(true);
                  }}
                >
                  跳过本期
                </Button>
              </>
            )}
            {item.overrideKind && (
              <Button
                mode="outlined"
                contentStyle={styles.button}
                disabled={busy}
                onPress={() => {
                  if (item.nominalDueAtMs > Date.now()) {
                    void override({ type: 'UNDO_OVERRIDE', alertNow: false });
                    return;
                  }
                  Alert.alert('原定时间已过', '恢复本期时要立即提醒吗？', [
                    { text: '取消', style: 'cancel' },
                    {
                      text: '保留为错过',
                      onPress: () => {
                        void override({ type: 'UNDO_OVERRIDE', alertNow: false });
                      },
                    },
                    {
                      text: '现在提醒',
                      onPress: () => {
                        void override({ type: 'UNDO_OVERRIDE', alertNow: true });
                      },
                    },
                  ]);
                }}
              >
                恢复原定时间
              </Button>
            )}
          </View>
        </Panel>
      )}
      {!singleEdit && item && item.taskLifecycle === 'ACTIVE' && (
        <Panel>
          <Heading>编辑计划</Heading>
          <View style={styles.row}>
            {item.frequency !== 'ONCE' && (
              <Button
                mode="outlined"
                contentStyle={styles.button}
                disabled={busy}
                onPress={() =>
                  router.push({
                    pathname: '/edit-task/[id]',
                    params: { id: item.taskId, occurrenceId: item.id },
                  })
                }
              >
                本期及以后
              </Button>
            )}
            <Button
              mode="outlined"
              contentStyle={styles.button}
              disabled={busy}
              onPress={() =>
                router.push({ pathname: '/edit-task/[id]', params: { id: item.taskId } })
              }
            >
              所有期次
            </Button>
          </View>
        </Panel>
      )}
      <Portal>
        <Dialog visible={showSkip} onDismiss={() => setShowSkip(false)}>
          <Dialog.Title>跳过本期提醒？</Dialog.Title>
          <Dialog.Content>
            <TextInput
              mode="outlined"
              label="原因（可选）"
              multiline
              maxLength={4000}
              value={reason}
              onChangeText={setReason}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <Button contentStyle={styles.button} onPress={() => setShowSkip(false)}>
              取消
            </Button>
            <Button
              contentStyle={styles.button}
              onPress={() => {
                setShowSkip(false);
                void override({ type: 'SKIP', reason: reason.trim() });
              }}
            >
              确认跳过
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </Page>
  );
}
