import { MaterialCommunityIcons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Dialog,
  Portal,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import { resolveWallTime } from '../../src/domain/recurrence';
import { localFields, wallTimeString, type WallTime } from '../../src/domain/task-input';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type OccurrenceOverride,
  type ReminderItem,
} from '../../src/features/native';
import { formatAlertTime, occurrenceStatusText } from '../../src/features/task-display';
import {
  Banner,
  Heading,
  Hint,
  Page,
  Panel,
  StatusPill,
  styles,
  type PillTone,
} from '../../src/features/ui';
import { pickWallDateTime } from '../../src/features/wall-time-picker';
import type { AppTheme } from '../../src/theme/theme';

function statusTone(status: ReminderItem['status']): PillTone {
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

export default function Occurrence() {
  const { tone } = useTheme<AppTheme>();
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
    options?: { initialFields?: WallTime; title?: string },
  ) {
    const initial = options?.initialFields ?? localFields(new Date(Date.now() + 60 * 60_000));
    pickWallDateTime(initial, onSelect, {
      earliestDate: localFields(new Date()).anchorLocalDate,
      title: options?.title ?? '调整日期与时间',
      initialTab: 'time',
    });
  }

  const canComplete =
    item?.taskLifecycle === 'ACTIVE' && item.status !== 'COMPLETED' && item.status !== 'SKIPPED';
  const canAct = canComplete && item.taskEnabled;
  const canEditOnce =
    item?.taskEnabled && item.taskLifecycle === 'ACTIVE' && item.status !== 'COMPLETED';
  const singleEdit = scope === 'single';

  return (
    <Page>
      {!!error && <Banner variant="warning" message={error} />}
      {item === undefined && !error && <ActivityIndicator accessibilityLabel="正在读取提醒" />}
      {item === null && (
        <Panel>
          <Heading>找不到这条提醒</Heading>
        </Panel>
      )}
      {item && (
        <Panel>
          <View style={styles.row}>
            <StatusPill
              label={item.mode === 'ALARM' ? '闹钟' : '普通通知'}
              icon={item.mode === 'ALARM' ? 'alarm' : 'bell-outline'}
              variant={item.mode === 'ALARM' ? 'accent' : 'neutral'}
            />
            <StatusPill
              label={occurrenceStatusText[item.status]}
              variant={statusTone(item.status)}
            />
          </View>
          <Text
            variant="headlineSmall"
            accessibilityRole="header"
            style={[styles.heading, { color: tone.text }]}
          >
            {item.title}
          </Text>
          <View style={occStyles.metaList}>
            <View style={occStyles.metaRow}>
              <MaterialCommunityIcons name="calendar-clock" size={16} color={tone.accent} />
              <Text
                variant="bodyLarge"
                style={{ color: tone.text, fontVariant: ['tabular-nums'], flex: 1 }}
              >
                原定 {formatAlertTime(item.nominalDueAtMs)}
              </Text>
            </View>
            {item.overrideKind === 'MOVE' && <Hint>改期至 {formatAlertTime(item.dueAtMs)}</Hint>}
            {item.nextAlertAtMs !== null && (
              <Hint>下次提醒 {formatAlertTime(item.nextAlertAtMs)}</Hint>
            )}
            {item.completedAtMs !== null && (
              <Hint>完成于 {formatAlertTime(item.completedAtMs)}</Hint>
            )}
            {item.skippedAtMs !== null && <Hint>跳过于 {formatAlertTime(item.skippedAtMs)}</Hint>}
            {!!item.skipReason && <Hint>跳过原因 · {item.skipReason}</Hint>}
          </View>
          {!!item.note && (
            <View style={[occStyles.noteBox, { backgroundColor: tone.elevated }]}>
              <Text variant="bodyMedium" style={{ color: tone.text, lineHeight: 21 }}>
                {item.note}
              </Text>
            </View>
          )}
          {item.taskLifecycle === 'ACTIVE' && !item.taskEnabled && (
            <Banner variant="warning" message="所属计划当前已暂停。" />
          )}
          <Button
            mode="outlined"
            icon="format-list-bulleted"
            contentStyle={styles.button}
            style={occStyles.btn}
            onPress={() => router.push({ pathname: '/task/[id]', params: { id: item.taskId } })}
          >
            查看整个计划
          </Button>
        </Panel>
      )}
      {singleEdit && item && !canEditOnce && (
        <Banner variant="warning" message="本期目前无法改期或跳过。" />
      )}
      {!singleEdit && canComplete && (
        <Panel>
          <Button
            mode="contained"
            icon="check"
            contentStyle={styles.button}
            style={occStyles.btn}
            disabled={busy}
            loading={busy}
            onPress={() => mutate()}
          >
            完成本期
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
                    style={occStyles.btn}
                    disabled={busy}
                    onPress={() => mutate(Date.now() + minutes * 60_000)}
                  >
                    {minutes} 分钟后
                  </Button>
                ))}
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  style={occStyles.btn}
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
                  style={occStyles.btn}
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
          <Heading>仅本期调整</Heading>
          <Hint>这些操作只影响当前这一期，不改变后续周期规律。</Hint>
          <View style={styles.row}>
            {canAct && (
              <>
                <Button
                  mode="outlined"
                  icon="calendar-edit"
                  contentStyle={styles.button}
                  style={occStyles.btn}
                  disabled={busy}
                  onPress={() =>
                    chooseTime(
                      (fields) => {
                        void override({
                          type: 'MOVE',
                          effectiveLocalDateTime: wallTimeString(fields),
                        });
                      },
                      {
                        title: '本期改期',
                        initialFields: item
                          ? {
                              anchorLocalDate: item.localDateTime.slice(0, 10),
                              localTime: item.localDateTime.slice(11, 19),
                            }
                          : undefined,
                      },
                    )
                  }
                >
                  改期
                </Button>
                <Button
                  mode="outlined"
                  icon="skip-next-outline"
                  contentStyle={styles.button}
                  style={occStyles.btn}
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
                icon="undo"
                contentStyle={styles.button}
                style={occStyles.btn}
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
                style={occStyles.btn}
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
              style={occStyles.btn}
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

const occStyles = StyleSheet.create({
  metaList: { gap: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noteBox: { padding: 12, borderRadius: 12 },
  btn: { borderRadius: 12 },
});
