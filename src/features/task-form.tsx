import { MaterialCommunityIcons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  HelperText,
  Switch,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import type { ReminderMode, TaskInput } from '../../contracts/domain';
import { makeAlertDraft, serializeAlertDraft } from '../domain/alert-config';
import { encodeCreateDraft, type CreateDraftValues } from '../domain/create-draft';
import { recurrenceSchema } from '../domain/recurrence';
import { localFields, onceTask, taskFormSchema } from '../domain/task-input';
import type { AppTheme } from '../theme/theme';
import { AlertOptions } from './alert-options';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type AlertDefaults,
  type PlanEditPreview,
  type PlanRange,
  type PreviewItem,
  type TaskLabels,
} from './native';
import { initialRecurrence, recurrenceDraft, ruleFromDraft, RuleForm } from './recurrence-form';
import { formatAlertTime } from './task-display';
import {
  Banner,
  ChoiceChip,
  Heading,
  Hint,
  IconBadge,
  Page,
  Panel,
  StatusPill,
  styles,
} from './ui';
import { pickWallPart } from './wall-time-picker';

function suggestedTime() {
  const time = new Date(Date.now() + 5 * 60_000);
  time.setSeconds(0, 0);
  return time;
}

interface EditOptions {
  taskId: string;
  revision: number;
  fromOccurrenceId?: string;
}

interface DraftSnapshot {
  revision: number;
  body: string | null;
  values: CreateDraftValues | null;
}

export function TaskForm({
  initial,
  edit,
  createDraft,
}: {
  initial?: TaskInput;
  edit?: EditOptions;
  createDraft?: DraftSnapshot;
}) {
  const { tone } = useTheme<AppTheme>();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 330 || fontScale >= 1.55;
  const [values, setValues] = useState<CreateDraftValues>(
    () =>
      createDraft?.values ?? {
        title: initial?.title ?? '',
        note: initial?.note ?? '',
        mode: initial?.mode ?? 'NOTIFICATION',
        priority: initial?.priority ?? 'NORMAL',
        categoryId: initial?.categoryId ?? null,
        tagIds: initial?.tagIds ?? [],
        wall: initial
          ? { anchorLocalDate: initial.anchorLocalDate, localTime: initial.localTime }
          : localFields(suggestedTime()),
        rule: initial ? recurrenceDraft(initial.recurrence) : initialRecurrence,
        alertDraft: makeAlertDraft(initial?.alertSettings),
      },
  );
  const { title, note, mode, priority, categoryId, tagIds, wall, rule, alertDraft } = values;
  const currentValues = useRef(values);
  const draftRevision = useRef(createDraft?.revision ?? 0);
  const draftBody = useRef(createDraft?.body ?? null);
  const draftWrite = useRef(Promise.resolve());
  const draftClosed = useRef(false);
  const [draftError, setDraftError] = useState('');
  const [hasDraft, setHasDraft] = useState(createDraft?.values != null);
  const [organizing, setOrganizing] = useState(false);
  const [labels, setLabels] = useState<TaskLabels | null>(null);
  const [labelsError, setLabelsError] = useState('');
  const calendarDate = new Date(`${wall.anchorLocalDate}T00:00:00Z`);
  const [includeExisting, setIncludeExisting] = useState(false);
  const [alertDefaults, setAlertDefaults] = useState<AlertDefaults | null>(null);
  const [advancedAlerts, setAdvancedAlerts] = useState(false);
  const [alertLoadError, setAlertLoadError] = useState('');
  const [editPreview, setEditPreview] = useState<{
    impact: PlanEditPreview;
    input: TaskInput;
    range: PlanRange;
  } | null>(null);
  const [preview, setPreview] = useState<PreviewItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [field, setField] = useState('');
  const pending = useRef<{ payload: string; command: string } | null>(null);
  const formVersion = useRef(0);
  const sending = useRef(false);
  const split = !!edit?.fromOccurrenceId;

  useFocusEffect(
    useCallback(() => {
      if (!organizing || split) return;
      let active = true;
      setLabelsError('');
      reminder.getTaskLabels().then(
        (data) => {
          if (active) setLabels(data);
        },
        (failure) => {
          if (active) setLabelsError(errorMessage(failure));
        },
      );
      return () => {
        active = false;
      };
    }, [organizing, split]),
  );

  useEffect(() => {
    if (!advancedAlerts || alertDefaults) return;
    let active = true;
    reminder
      .getAlertDefaults()
      .then((settings) => {
        if (active) setAlertDefaults(settings);
      })
      .catch((failure) => {
        if (active) setAlertLoadError(errorMessage(failure));
      });
    return () => {
      active = false;
    };
  }, [advancedAlerts, alertDefaults]);

  function clearPreview() {
    formVersion.current++;
    setPreview([]);
    setEditPreview(null);
    setError('');
  }

  function persistDraft(body: string | null) {
    const write = draftWrite.current.then(async () => {
      if (body === draftBody.current) return;
      draftRevision.current = await reminder.saveCreateDraft(draftRevision.current, body);
      draftBody.current = body;
      setHasDraft(body !== null);
      setDraftError('');
    });
    draftWrite.current = write.catch((failure) => setDraftError(errorMessage(failure)));
    return write;
  }

  function updateValues(patch: Partial<CreateDraftValues>) {
    if (draftClosed.current || (createDraft && sending.current)) return;
    const next = { ...currentValues.current, ...patch };
    currentValues.current = next;
    setValues(next);
    clearPreview();
    if (createDraft) void persistDraft(encodeCreateDraft(next));
  }

  function discardDraft() {
    Alert.alert('放弃这份草稿？', '草稿中的内容将被清除。', [
      { text: '取消', style: 'cancel' },
      {
        text: '放弃',
        style: 'destructive',
        onPress: async () => {
          if (sending.current || draftClosed.current) return;
          sending.current = true;
          setBusy(true);
          try {
            await persistDraft(null);
            draftClosed.current = true;
            router.back();
          } catch (failure) {
            setDraftError(errorMessage(failure));
          } finally {
            sending.current = false;
            setBusy(false);
          }
        },
      },
    ]);
  }

  function pick(unit: 'date' | 'time') {
    pickWallPart(unit, wall, (next) => updateValues({ wall: next }));
  }

  function buildTask() {
    const { title, note, mode, wall, rule, alertDraft, priority, categoryId, tagIds } =
      currentValues.current;
    const values = { title, note, mode, ...wall };
    const result = taskFormSchema.safeParse(values);
    if (!result.success) {
      setField(String(result.error.issues[0].path[0] ?? ''));
      setError(result.error.issues[0].message);
      return;
    }
    setError('');
    setField('');
    const recurrence = ruleFromDraft(rule, new Date(`${wall.anchorLocalDate}T00:00:00Z`));
    if (!recurrenceSchema.safeParse(recurrence).success) {
      setError('请检查重复间隔、截止日期或次数。');
      return;
    }
    try {
      const alertSettings = split
        ? (initial?.alertSettings ?? {})
        : serializeAlertDraft(alertDraft);
      return {
        ...(initial ?? onceTask(result.data)),
        ...result.data,
        recurrence,
        alertSettings,
        priority,
        categoryId,
        tagIds,
      };
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  async function showPreview() {
    if (sending.current) return;
    const task = buildTask();
    if (!task) return;
    sending.current = true;
    setBusy(true);
    const version = formVersion.current;
    try {
      if (edit) {
        const range = { includeExisting, fromOccurrenceId: edit.fromOccurrenceId };
        const impact = await reminder.previewTaskEdit(edit.taskId, task, range, edit.revision);
        if (formVersion.current === version) setEditPreview({ impact, input: task, range });
      } else {
        const dates = await reminder.previewOccurrences(task, 10);
        if (formVersion.current !== version) return;
        setPreview(dates);
        if (!dates.length) setError('规则未找到未来期次，请调整日期或重复设置。');
      }
    } catch (failure) {
      if (formVersion.current === version) setError(errorMessage(failure));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (sending.current || draftClosed.current || (edit && !editPreview)) return;
    const task = editPreview?.input ?? buildTask();
    if (!task) return;
    const payload = JSON.stringify([task, editPreview?.impact.token]);
    if (pending.current?.payload !== payload) pending.current = { payload, command: randomUUID() };
    sending.current = true;
    setBusy(true);
    try {
      if (createDraft) await persistDraft(encodeCreateDraft(currentValues.current));
      const outcome =
        edit && editPreview
          ? await reminder.editTask(
              edit.taskId,
              task,
              editPreview.range,
              editPreview.impact.token,
              pending.current.command,
              edit.revision,
            )
          : createDraft
            ? await reminder.createTaskFromDraft(
                task,
                pending.current.command,
                draftRevision.current,
              )
            : await reminder.createTask(task, pending.current.command);
      if (createDraft) {
        draftClosed.current = true;
        setHasDraft(false);
      }
      const finish = () => {
        if (edit?.fromOccurrenceId)
          router.dismissTo({ pathname: '/task/[id]', params: { id: edit.taskId } });
        else router.back();
      };
      const message = scheduleMessage(outcome);
      if (message) Alert.alert('提醒已保存', message, [{ text: '确定', onPress: finish }]);
      else finish();
    } catch (failure) {
      if (
        edit &&
        typeof failure === 'object' &&
        failure &&
        'code' in failure &&
        failure.code === 'STALE_REVISION'
      ) {
        setEditPreview(null);
      }
      setError(errorMessage(failure));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const dates = edit ? (editPreview?.impact.dates ?? []) : preview;
  function confirmEdit() {
    if (!editPreview) {
      void showPreview();
      return;
    }
    const { affectedCount, rebuild, policyChanged } = editPreview.impact;
    Alert.alert(
      '应用计划修改？',
      rebuild
        ? `将重新安排未来提醒，并替换 ${affectedCount} 项已有未完成期次。完成和跳过的历史将保留。`
        : policyChanged
          ? '将更新当前计划的自动重响设置。首次提醒和手动稍后保持原时间。'
          : '已有期次和提醒时间将保留。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '应用修改',
          onPress: () => {
            void save();
          },
        },
      ],
    );
  }

  const modes: {
    value: ReminderMode;
    label: string;
    desc: string;
    icon: 'bell-outline' | 'alarm';
  }[] = [
    {
      value: 'NOTIFICATION',
      label: '普通通知',
      desc: '安静推送系统通知，不持续响铃',
      icon: 'bell-outline',
    },
    {
      value: 'ALARM',
      label: '闹钟响铃',
      desc: '持续响铃与振动，锁屏强提醒',
      icon: 'alarm',
    },
  ];

  return (
    <Page>
      {edit && (
        <Banner
          variant="accent"
          icon="information-outline"
          title={split ? '编辑范围：本期及以后' : '编辑范围：所有期次'}
          message={
            split
              ? '以这一期的原定日期为分界，调整此后的周期和时间。'
              : '可更新任务资料和整体规则。已完成与已跳过的历史保留原始记录。'
          }
        />
      )}
      {edit && !initial?.enabled && (
        <Banner variant="warning" message="计划当前已暂停，恢复后才会触发提醒。" />
      )}
      {!split && (
        <Panel>
          <View style={formStyles.headerRow}>
            <Heading>要提醒什么？</Heading>
            {createDraft?.values != null && <StatusPill label="已恢复草稿" variant="accent" />}
          </View>
          <TextInput
            mode="outlined"
            label="标题"
            placeholder="例如：交房租、保险续费、吃药"
            value={title}
            onChangeText={(title) => updateValues({ title })}
            error={field === 'title'}
            editable={!busy}
          />
          {field === 'title' && (
            <HelperText type="error" visible>
              {error}
            </HelperText>
          )}
          <TextInput
            mode="outlined"
            label="备注（可选）"
            placeholder="补充细节、金额或操作步骤"
            value={note}
            onChangeText={(note) => updateValues({ note })}
            multiline
            numberOfLines={3}
            error={field === 'note'}
            editable={!busy}
          />
          {field === 'note' && (
            <HelperText type="error" visible>
              {error}
            </HelperText>
          )}
        </Panel>
      )}

      <Panel>
        <View style={formStyles.headerRow}>
          <Heading>提醒时间</Heading>
          <Hint>设备当地时间</Hint>
        </View>
        <View style={[formStyles.pickerRow, stacked && formStyles.stackedCol]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`选择日期 ${wall.anchorLocalDate}`}
            disabled={busy}
            onPress={() => pick('date')}
            style={({ pressed }) => [
              formStyles.pickerTile,
              !stacked && formStyles.flexTile,
              { backgroundColor: tone.elevated, borderColor: tone.divider },
              pressed && { opacity: 0.78 },
            ]}
          >
            <View style={formStyles.pickerTileHead}>
              <MaterialCommunityIcons name="calendar-month-outline" size={16} color={tone.accent} />
              <Text variant="labelMedium" style={{ color: tone.muted }}>
                日期
              </Text>
            </View>
            <Text
              variant="titleMedium"
              numberOfLines={1}
              style={{ color: tone.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}
            >
              {wall.anchorLocalDate}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`选择时间 ${wall.localTime.slice(0, 5)}`}
            disabled={busy}
            onPress={() => pick('time')}
            style={({ pressed }) => [
              formStyles.pickerTile,
              !stacked && formStyles.flexTile,
              { backgroundColor: tone.elevated, borderColor: tone.divider },
              pressed && { opacity: 0.78 },
            ]}
          >
            <View style={formStyles.pickerTileHead}>
              <MaterialCommunityIcons name="clock-outline" size={16} color={tone.accent} />
              <Text variant="labelMedium" style={{ color: tone.muted }}>
                时间
              </Text>
            </View>
            <Text
              variant="titleLarge"
              numberOfLines={1}
              style={{ color: tone.accent, fontWeight: '700', fontVariant: ['tabular-nums'] }}
            >
              {wall.localTime.slice(0, 5)}
            </Text>
          </Pressable>
        </View>
      </Panel>

      {!split && (
        <Panel>
          <Heading>提醒方式</Heading>
          <View style={[formStyles.modeGrid, stacked && formStyles.stackedCol]}>
            {modes.map((option) => {
              const selected = mode === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  accessibilityLabel={option.label}
                  disabled={busy}
                  onPress={() => updateValues({ mode: option.value })}
                  style={({ pressed }) => [
                    formStyles.modeCard,
                    !stacked && formStyles.flexTile,
                    {
                      backgroundColor: selected ? tone.subtle : tone.elevated,
                      borderColor: selected ? tone.accent : tone.divider,
                    },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <IconBadge
                    icon={option.icon}
                    variant={selected ? 'accent' : 'neutral'}
                    size={36}
                  />
                  <Text
                    variant="titleSmall"
                    style={{
                      color: selected ? tone.accentText : tone.text,
                      fontWeight: '600',
                    }}
                  >
                    {option.label}
                  </Text>
                  <Text variant="bodySmall" style={{ color: tone.muted, lineHeight: 17 }}>
                    {option.desc}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Hint>
            {mode === 'ALARM'
              ? '响铃时长、振动和未完成自动重响按提醒设置执行。'
              : alertDraft.repeatNotification
                ? '本期未完成时按所选间隔重复通知。'
                : '默认发送一次系统通知。可在下方高级提醒设置开启重复。'}
          </Hint>
        </Panel>
      )}

      <RuleForm
        value={rule}
        date={calendarDate}
        onChange={(rule) => updateValues({ rule })}
        onPreview={edit ? undefined : showPreview}
      />

      {!split && (
        <Panel>
          <Button
            mode={organizing ? 'contained-tonal' : 'outlined'}
            icon={organizing ? 'chevron-up' : 'tag-outline'}
            contentStyle={styles.button}
            style={formStyles.roundedButton}
            accessibilityState={{ expanded: organizing }}
            onPress={() => setOrganizing((open) => !open)}
          >
            {organizing ? '收起分类、标签和优先级' : '分类、标签和优先级'}
          </Button>
          {organizing && (
            <>
              <Heading>优先级</Heading>
              <View style={styles.row}>
                {(
                  [
                    { value: 'NORMAL', label: '普通' },
                    { value: 'IMPORTANT', label: '重要' },
                  ] as const
                ).map((option) => (
                  <ChoiceChip
                    key={option.value}
                    label={option.label}
                    selected={priority === option.value}
                    disabled={busy}
                    onPress={() => updateValues({ priority: option.value })}
                  />
                ))}
              </View>
              <Heading>分类</Heading>
              <View style={styles.row}>
                {[{ id: null, name: '未分类' }, ...(labels?.categories ?? [])].map((option) => (
                  <ChoiceChip
                    key={option.id ?? 'none'}
                    label={option.name}
                    selected={categoryId === option.id}
                    disabled={busy}
                    onPress={() => updateValues({ categoryId: option.id })}
                  />
                ))}
              </View>
              <Heading>标签</Heading>
              <View style={styles.row}>
                {labels?.tags.map((option) => {
                  const selected = tagIds.includes(option.id);
                  return (
                    <ChoiceChip
                      key={option.id}
                      label={option.name}
                      selected={selected}
                      disabled={busy}
                      onPress={() =>
                        updateValues({
                          tagIds: selected
                            ? tagIds.filter((id) => id !== option.id)
                            : [...tagIds, option.id],
                        })
                      }
                    />
                  );
                })}
              </View>
              {!!labelsError && (
                <HelperText type="error" visible>
                  {labelsError}
                </HelperText>
              )}
              {!labels && !labelsError && (
                <ActivityIndicator accessibilityLabel="正在读取分类和标签" />
              )}
              {labels?.tags.length === 0 && <Hint>还没有标签，可在管理页新建。</Hint>}
              <Button
                contentStyle={styles.button}
                disabled={busy}
                onPress={() => router.push('/labels')}
              >
                管理分类和标签
              </Button>
            </>
          )}
        </Panel>
      )}

      {!split && (
        <Panel>
          <Button
            mode={advancedAlerts ? 'contained-tonal' : 'outlined'}
            icon={advancedAlerts ? 'chevron-up' : 'tune'}
            contentStyle={styles.button}
            style={formStyles.roundedButton}
            accessibilityState={{ expanded: advancedAlerts }}
            onPress={() => {
              setAlertLoadError('');
              setAdvancedAlerts((open) => !open);
            }}
          >
            {advancedAlerts ? '收起高级提醒设置' : '高级提醒设置'}
          </Button>
        </Panel>
      )}

      {advancedAlerts && alertDefaults && !split && (
        <AlertOptions
          value={alertDraft}
          defaults={alertDefaults.policy}
          mode={mode}
          onChange={(alertDraft) => updateValues({ alertDraft })}
        />
      )}

      {advancedAlerts &&
        !alertDefaults &&
        (alertLoadError ? (
          <Banner variant="danger" message={alertLoadError} />
        ) : (
          <ActivityIndicator accessibilityLabel="正在读取提醒默认值" />
        ))}

      {edit && (
        <Panel>
          <Heading>已有未完成期次</Heading>
          <View style={formStyles.switchRow}>
            <Text variant="bodyLarge" style={{ flex: 1, color: tone.text }}>
              同时替换已到期未完成的期次
            </Text>
            <Switch
              value={includeExisting}
              disabled={busy}
              accessibilityLabel="同时替换已到期未完成的期次"
              onValueChange={(value) => {
                setIncludeExisting(value);
                clearPreview();
              }}
            />
          </View>
          <Hint>
            {includeExisting
              ? '计划范围内的积压期次也会被替换。'
              : '已到期的未完成期次保留原安排。'}
          </Hint>
        </Panel>
      )}

      {editPreview && (
        <Panel>
          <Heading>修改影响</Heading>
          {editPreview.impact.rebuild ? (
            <>
              <Hint>分界日期 {editPreview.impact.boundaryLocalDate}</Hint>
              <Hint>替换 {editPreview.impact.affectedCount} 项已有未完成期次，保留历史。</Hint>
              {!dates.length && <Hint>新规则没有可安排的未来期次。</Hint>}
            </>
          ) : (
            <Hint>
              {editPreview.impact.policyChanged
                ? '更新当前计划的自动重响。首次提醒和手动稍后保留原时间。'
                : '已有期次和提醒时间保持原样。'}
            </Hint>
          )}
        </Panel>
      )}

      {!!dates.length && (
        <Panel>
          <Heading>{edit ? '新安排的期次' : '接下来的期次预览'}</Heading>
          <View style={formStyles.previewList}>
            {dates.map(({ cycleKey, utcMs }, index) => (
              <View key={cycleKey} style={formStyles.previewRow}>
                <View style={[formStyles.previewIndex, { backgroundColor: tone.subtle }]}>
                  <Text
                    variant="labelSmall"
                    style={{
                      color: tone.accentText,
                      fontWeight: '700',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {index + 1}
                  </Text>
                </View>
                <Text
                  variant="bodyMedium"
                  style={{ color: tone.text, fontVariant: ['tabular-nums'] }}
                >
                  {formatAlertTime(utcMs)}
                </Text>
              </View>
            ))}
          </View>
        </Panel>
      )}

      {!!error && field !== 'title' && field !== 'note' && (
        <Banner variant="danger" message={error} />
      )}
      {!!draftError && <Banner variant="danger" message={draftError} />}

      <Button
        mode="contained"
        icon={edit ? (editPreview ? 'check' : 'eye-outline') : 'check'}
        contentStyle={styles.button}
        style={formStyles.roundedButton}
        loading={busy}
        disabled={busy}
        onPress={edit ? confirmEdit : save}
      >
        {edit ? (editPreview ? '应用修改' : '预览修改影响') : '保存提醒'}
      </Button>
      {hasDraft && (
        <Button contentStyle={styles.button} disabled={busy} onPress={discardDraft}>
          放弃草稿
        </Button>
      )}
    </Page>
  );
}

const formStyles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 12,
  },
  stackedCol: {
    flexDirection: 'column',
  },
  flexTile: {
    flex: 1,
    minWidth: 0,
  },
  pickerTile: {
    minHeight: 74,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    justifyContent: 'center',
    gap: 6,
  },
  pickerTileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modeGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  modeCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    gap: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  previewList: {
    gap: 8,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewIndex: {
    width: 24,
    height: 24,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundedButton: {
    borderRadius: 14,
  },
});
