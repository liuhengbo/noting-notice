import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  HelperText,
  SegmentedButtons,
  Switch,
  Text,
  TextInput,
} from 'react-native-paper';
import type { ReminderMode, TaskInput } from '../../contracts/domain';
import { localFields, onceTask, taskFormSchema } from '../domain/task-input';
import { encodeCreateDraft, type CreateDraftValues } from '../domain/create-draft';
import { recurrenceSchema } from '../domain/recurrence';
import { makeAlertDraft, serializeAlertDraft } from '../domain/alert-config';
import { AlertOptions } from './alert-options';
import { initialRecurrence, recurrenceDraft, ruleFromDraft, RuleForm } from './recurrence-form';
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
import { formatAlertTime } from './task-display';
import { Heading, Hint, Page, Panel, styles } from './ui';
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

  return (
    <Page>
      {edit && (
        <Panel>
          <Heading>{split ? '本期及以后' : '所有期次'}</Heading>
          <Hint>
            {split
              ? '以这一期的原定日期为分界，调整此后的周期和时间。'
              : '可更新任务资料和整体规则。已完成与已跳过的历史保留原始记录。'}
          </Hint>
          {!initial?.enabled && <Hint>计划已暂停，恢复后才会触发提醒。</Hint>}
        </Panel>
      )}
      {!split && (
        <Panel>
          <Heading>要提醒什么？</Heading>
          {createDraft?.values != null && <Hint>已恢复上次的草稿</Hint>}
          <TextInput
            mode="outlined"
            label="标题"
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
            value={note}
            onChangeText={(note) => updateValues({ note })}
            multiline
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
        <Heading>提醒时间</Heading>
        <View style={styles.row}>
          <Button
            mode="outlined"
            contentStyle={styles.button}
            disabled={busy}
            onPress={() => pick('date')}
            accessibilityLabel={`选择日期 ${wall.anchorLocalDate}`}
          >
            {wall.anchorLocalDate}
          </Button>
          <Button
            mode="outlined"
            contentStyle={styles.button}
            disabled={busy}
            onPress={() => pick('time')}
            accessibilityLabel={`选择时间 ${wall.localTime.slice(0, 5)}`}
          >
            {wall.localTime.slice(0, 5)}
          </Button>
        </View>
        <Hint>设备当地时间</Hint>
      </Panel>
      {!split && (
        <Panel>
          <Text variant="titleMedium" accessibilityRole="header" style={styles.heading}>
            提醒方式
          </Text>
          <SegmentedButtons
            value={mode}
            onValueChange={(value) => updateValues({ mode: value as ReminderMode })}
            buttons={[
              { value: 'NOTIFICATION', label: '普通通知', disabled: busy, style: styles.button },
              { value: 'ALARM', label: '闹钟', disabled: busy, style: styles.button },
            ]}
          />
          <Hint>
            {mode === 'ALARM'
              ? '响铃、振动和重响间隔按提醒设置执行。'
              : alertDraft.repeatNotification
                ? '本期未完成时按所选间隔重复通知。'
                : '默认发送一次系统通知。可在高级提醒设置启用重复。'}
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
            contentStyle={styles.button}
            accessibilityState={{ expanded: organizing }}
            onPress={() => setOrganizing((open) => !open)}
          >
            {organizing ? '收起分类、标签和优先级' : '分类、标签和优先级'}
          </Button>
          {organizing && (
            <>
              <Heading>优先级</Heading>
              <SegmentedButtons
                value={priority}
                onValueChange={(value) =>
                  updateValues({ priority: value as TaskInput['priority'] })
                }
                buttons={[
                  { value: 'NORMAL', label: '普通', disabled: busy, style: styles.button },
                  { value: 'IMPORTANT', label: '重要', disabled: busy, style: styles.button },
                ]}
              />
              <Heading>分类</Heading>
              <View style={styles.row}>
                {[{ id: null, name: '未分类' }, ...(labels?.categories ?? [])].map((option) => (
                  <Button
                    key={option.id ?? 'none'}
                    mode={categoryId === option.id ? 'contained-tonal' : 'outlined'}
                    contentStyle={styles.button}
                    accessibilityState={{ selected: categoryId === option.id }}
                    disabled={busy}
                    onPress={() => updateValues({ categoryId: option.id })}
                  >
                    {option.name}
                  </Button>
                ))}
              </View>
              <Heading>标签</Heading>
              <View style={styles.row}>
                {labels?.tags.map((option) => {
                  const selected = tagIds.includes(option.id);
                  return (
                    <Button
                      key={option.id}
                      mode={selected ? 'contained-tonal' : 'outlined'}
                      contentStyle={styles.button}
                      accessibilityState={{ selected }}
                      disabled={busy}
                      onPress={() =>
                        updateValues({
                          tagIds: selected
                            ? tagIds.filter((id) => id !== option.id)
                            : [...tagIds, option.id],
                        })
                      }
                    >
                      {option.name}
                    </Button>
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
            contentStyle={styles.button}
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
          <Panel>
            <HelperText type="error" visible>
              {alertLoadError}
            </HelperText>
          </Panel>
        ) : (
          <ActivityIndicator accessibilityLabel="正在读取提醒默认值" />
        ))}
      {edit && (
        <Panel>
          <Heading>已有未完成期次</Heading>
          <View style={styles.row}>
            <Text variant="bodyLarge">同时替换已到期未完成的期次</Text>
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
          <Heading>{edit ? '新安排的期次' : '接下来的期次'}</Heading>
          {dates.map(({ cycleKey, utcMs }) => (
            <Hint key={cycleKey}>{formatAlertTime(utcMs)}</Hint>
          ))}
        </Panel>
      )}
      {!!error && field !== 'title' && field !== 'note' && (
        <HelperText type="error" visible accessibilityLiveRegion="polite">
          {error}
        </HelperText>
      )}
      {!!draftError && (
        <HelperText type="error" visible accessibilityLiveRegion="polite">
          {draftError}
        </HelperText>
      )}
      <Button
        mode="contained"
        contentStyle={styles.button}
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
