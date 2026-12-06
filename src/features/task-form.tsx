import { MaterialCommunityIcons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  HelperText,
  IconButton,
  Switch,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReminderMode, TaskInput } from '../../contracts/domain';
import { makeAlertDraft, serializeAlertDraft } from '../domain/alert-config';
import { encodeCreateDraft, type CreateDraftValues } from '../domain/create-draft';
import { recurrenceSchema } from '../domain/recurrence';
import { localFields, onceTask, suggestedTaskTime, taskFormSchema } from '../domain/task-input';
import type { AppTheme } from '../theme/theme';
import { AlertOptions } from './alert-options';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type AlertDefaults,
  type PlanEditPreview,
  type PlanRange,
  type TaskLabels,
} from './native';
import { initialRecurrence, recurrenceDraft, ruleFromDraft, RuleForm } from './recurrence-form';
import { describeRecurrenceShort } from './task-display';
import { Banner, ChoiceChip, Heading, Hint, IconBadge, Panel, StatusPill, styles } from './ui';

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

function isValidIsoDate(value?: string): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function TaskForm({
  initial,
  edit,
  createDraft,
  defaultDate,
}: {
  initial?: TaskInput;
  edit?: EditOptions;
  createDraft?: DraftSnapshot;
  defaultDate?: string;
}) {
  const { tone } = useTheme<AppTheme>();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 330 || fontScale >= 1.55;
  const [values, setValues] = useState<CreateDraftValues>(() => {
    if (createDraft?.values) {
      if (isValidIsoDate(defaultDate) && !createDraft.values.title.trim()) {
        return {
          ...createDraft.values,
          wall: { ...createDraft.values.wall, anchorLocalDate: defaultDate },
        };
      }
      return createDraft.values;
    }
    const baseWall = initial
      ? { anchorLocalDate: initial.anchorLocalDate, localTime: initial.localTime }
      : localFields(suggestedTaskTime());
    return {
      title: initial?.title ?? '',
      note: initial?.note ?? '',
      mode: initial?.mode ?? 'NOTIFICATION',
      priority: initial?.priority ?? 'NORMAL',
      categoryId: initial?.categoryId ?? null,
      tagIds: initial?.tagIds ?? [],
      wall:
        !initial && isValidIsoDate(defaultDate)
          ? { ...baseWall, anchorLocalDate: defaultDate }
          : baseWall,
      rule: initial ? recurrenceDraft(initial.recurrence) : initialRecurrence,
      alertDraft: makeAlertDraft(initial?.alertSettings),
    };
  });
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
  const [includeExisting, setIncludeExisting] = useState(false);
  const [alertDefaults, setAlertDefaults] = useState<AlertDefaults | null>(null);
  const [advancedAlerts, setAdvancedAlerts] = useState(false);
  const [alertLoadError, setAlertLoadError] = useState('');
  const [editPreview, setEditPreview] = useState<{
    version: number;
    impact: PlanEditPreview;
    input: TaskInput;
    range: PlanRange;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [field, setField] = useState('');
  const pending = useRef<{ payload: string; command: string } | null>(null);
  const formVersion = useRef(0);
  const sending = useRef(false);
  const split = !!edit?.fromOccurrenceId;

  useFocusEffect(
    useCallback(() => {
      if (split) return;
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
    }, [split]),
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

  const buildTask = useCallback(
    (silent = false): TaskInput | undefined => {
      const { title, note, mode, wall, rule, alertDraft, priority, categoryId, tagIds } =
        currentValues.current;
      const formData = { title, note, mode, ...wall };
      const result = taskFormSchema.safeParse(formData);
      if (!result.success) {
        if (!silent) {
          setField(String(result.error.issues[0].path[0] ?? ''));
          setError(result.error.issues[0].message);
        }
        return undefined;
      }
      if (!silent) {
        setError('');
        setField('');
      }
      const recurrence = ruleFromDraft(rule, new Date(`${wall.anchorLocalDate}T00:00:00Z`));
      if (!recurrenceSchema.safeParse(recurrence).success) {
        if (!silent) setError('请检查重复间隔、截止日期或次数。');
        return undefined;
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
        if (!silent) setError(errorMessage(failure));
        return undefined;
      }
    },
    [initial, split],
  );

  // 编辑页静默防抖预计算修改影响，避免用户手动点击「预览修改影响」再点「应用修改」
  useEffect(() => {
    if (!edit) return;
    const version = formVersion.current;
    const task = buildTask(true);
    if (!task) return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active || formVersion.current !== version) return;
      setPreviewLoading(true);
      const range: PlanRange = { includeExisting, fromOccurrenceId: edit.fromOccurrenceId };
      reminder
        .previewTaskEdit(edit.taskId, task, range, edit.revision)
        .then((impact) => {
          if (active && formVersion.current === version) {
            setEditPreview({ version, impact, input: task, range });
          }
        })
        .catch(() => {
          // 静默预计算失败时留待用户点保存时展示具体错误
        })
        .finally(() => {
          if (active && formVersion.current === version) setPreviewLoading(false);
        });
    }, 260);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [edit, values, includeExisting, buildTask]);

  async function commitSave(preparedEdit?: {
    impact: PlanEditPreview;
    input: TaskInput;
    range: PlanRange;
  }) {
    if (sending.current || draftClosed.current) return;
    const task = preparedEdit?.input ?? buildTask();
    if (!task) return;
    const payload = JSON.stringify([task, preparedEdit?.impact.token]);
    if (pending.current?.payload !== payload) pending.current = { payload, command: randomUUID() };
    sending.current = true;
    setBusy(true);
    try {
      if (createDraft) await persistDraft(encodeCreateDraft(currentValues.current));
      const outcome =
        edit && preparedEdit
          ? await reminder.editTask(
              edit.taskId,
              task,
              preparedEdit.range,
              preparedEdit.impact.token,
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

  async function handlePrimaryPress() {
    if (sending.current || draftClosed.current) return;
    if (!edit) {
      await commitSave();
      return;
    }
    const task = buildTask(false);
    if (!task) return;

    let prepared = editPreview && editPreview.version === formVersion.current ? editPreview : null;

    if (!prepared) {
      sending.current = true;
      setBusy(true);
      const version = formVersion.current;
      try {
        const range: PlanRange = { includeExisting, fromOccurrenceId: edit.fromOccurrenceId };
        const impact = await reminder.previewTaskEdit(edit.taskId, task, range, edit.revision);
        prepared = { version, impact, input: task, range };
        if (formVersion.current === version) setEditPreview(prepared);
      } catch (failure) {
        setError(errorMessage(failure));
        return;
      } finally {
        sending.current = false;
        setBusy(false);
      }
    }

    // 仅修改标题/备注/分类/标签/优先级等不影响未来排期时，直接一步保存
    if (!prepared.impact.rebuild) {
      await commitSave(prepared);
      return;
    }

    const { affectedCount } = prepared.impact;
    const ready = prepared;
    Alert.alert(
      '确认更新计划排期？',
      affectedCount > 0
        ? `将按新规则重新安排未来提醒，并替换 ${affectedCount} 项未完成期次。已完成和已跳过的历史保留不变。`
        : '将按新规则重新安排未来提醒，已完成和已跳过的历史保留不变。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '保存修改',
          onPress: () => {
            void commitSave(ready);
          },
        },
      ],
    );
  }

  const footerSummary = useMemo(() => {
    const built = ruleFromDraft(rule, new Date(`${wall.anchorLocalDate}T00:00:00Z`));
    const parsed = recurrenceSchema.safeParse(built);
    const ruleText = parsed.success ? describeRecurrenceShort(built) : '请检查重复设置';
    const modeText = mode === 'ALARM' ? '闹钟' : '通知';
    return `${ruleText} · ${wall.localTime.slice(0, 5)} · ${modeText}`;
  }, [rule, wall.anchorLocalDate, wall.localTime, mode]);

  const organizeSummary = useMemo(() => {
    const parts: string[] = [];
    if (priority === 'IMPORTANT') parts.push('重要');
    const cat = labels?.categories.find((c) => c.id === categoryId)?.name;
    if (cat) parts.push(cat);
    if (tagIds.length > 0) parts.push(`${tagIds.length} 个标签`);
    return parts.length ? parts.join(' · ') : '普通 · 未分类';
  }, [priority, labels, categoryId, tagIds.length]);

  const alertSummary = useMemo(() => {
    const customized =
      !!alertDraft.duration ||
      !!alertDraft.alarmInterval ||
      !!alertDraft.notificationInterval ||
      alertDraft.repeatNotification ||
      alertDraft.vibrate !== 'inherit' ||
      alertDraft.quietMode !== 'inherit' ||
      alertDraft.ringtoneId !== null;
    if (mode === 'NOTIFICATION' && alertDraft.repeatNotification) return '未完成时重复通知';
    return customized ? '已自定义' : '跟随全局默认';
  }, [alertDraft, mode]);

  const modes: {
    value: ReminderMode;
    label: string;
    desc: string;
    icon: 'bell-outline' | 'alarm';
  }[] = [
    {
      value: 'NOTIFICATION',
      label: '普通通知',
      desc: '安静推送，不持续响铃',
      icon: 'bell-outline',
    },
    {
      value: 'ALARM',
      label: '闹钟响铃',
      desc: '持续响铃，锁屏强提醒',
      icon: 'alarm',
    },
  ];

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: tone.background }}
    >
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, formStyles.scrollBody]}
      >
        <View style={styles.content}>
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
                placeholder="例如：交房租、吃药、周报、保险续费"
                value={title}
                onChangeText={(nextTitle) => updateValues({ title: nextTitle })}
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
                placeholder="补充金额、账号或注意事项"
                value={note}
                onChangeText={(nextNote) => updateValues({ note: nextNote })}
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

          <RuleForm
            value={rule}
            wall={wall}
            busy={busy}
            split={split}
            onChange={(nextRule) => updateValues({ rule: nextRule })}
            onWallChange={(nextWall) => updateValues({ wall: nextWall })}
          />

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
                      <View style={formStyles.modeTop}>
                        <IconBadge
                          icon={option.icon}
                          variant={selected ? 'accent' : 'neutral'}
                          size={34}
                        />
                        <Text
                          variant="titleSmall"
                          style={{
                            color: selected ? tone.accentText : tone.text,
                            fontWeight: '700',
                            flex: 1,
                          }}
                        >
                          {option.label}
                        </Text>
                      </View>
                      <Text variant="bodySmall" style={{ color: tone.muted, lineHeight: 17 }}>
                        {option.desc}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Panel>
          )}

          {!split && (
            <Panel padded={false}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: organizing }}
                onPress={() => setOrganizing((open) => !open)}
                style={({ pressed }) => [
                  formStyles.collapseRow,
                  pressed && { backgroundColor: tone.elevated },
                ]}
              >
                <IconBadge icon="tag-outline" variant="neutral" size={36} />
                <View style={formStyles.collapseCopy}>
                  <Text variant="titleSmall" style={{ color: tone.text, fontWeight: '600' }}>
                    分类、标签和优先级
                  </Text>
                  <Text variant="bodySmall" style={{ color: tone.muted }}>
                    {organizeSummary}
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name={organizing ? 'chevron-up' : 'chevron-down'}
                  size={22}
                  color={tone.muted}
                />
              </Pressable>
              {organizing && (
                <View style={[formStyles.collapseBody, { borderTopColor: tone.divider }]}>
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
                        compact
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
                        compact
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
                          compact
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
                    mode="text"
                    contentStyle={styles.button}
                    disabled={busy}
                    onPress={() => router.push('/labels')}
                  >
                    管理分类和标签
                  </Button>
                </View>
              )}
            </Panel>
          )}

          {!split && (
            <Panel padded={false}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: advancedAlerts }}
                onPress={() => {
                  setAlertLoadError('');
                  setAdvancedAlerts((open) => !open);
                }}
                style={({ pressed }) => [
                  formStyles.collapseRow,
                  pressed && { backgroundColor: tone.elevated },
                ]}
              >
                <IconBadge icon="tune" variant="neutral" size={36} />
                <View style={formStyles.collapseCopy}>
                  <Text variant="titleSmall" style={{ color: tone.text, fontWeight: '600' }}>
                    高级提醒设置
                  </Text>
                  <Text variant="bodySmall" style={{ color: tone.muted }}>
                    {alertSummary}
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name={advancedAlerts ? 'chevron-up' : 'chevron-down'}
                  size={22}
                  color={tone.muted}
                />
              </Pressable>
            </Panel>
          )}

          {advancedAlerts && alertDefaults && !split && (
            <AlertOptions
              value={alertDraft}
              defaults={alertDefaults.policy}
              mode={mode}
              onChange={(nextAlertDraft) => updateValues({ alertDraft: nextAlertDraft })}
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
                <Text variant="bodyMedium" style={{ flex: 1, color: tone.text }}>
                  同时替换已到期未完成的期次
                </Text>
                <Switch
                  value={includeExisting}
                  disabled={busy}
                  accessibilityLabel="同时替换已到期未完成的期次"
                  onValueChange={(nextValue) => {
                    setIncludeExisting(nextValue);
                    clearPreview();
                  }}
                />
              </View>
              <Hint>
                {editPreview?.impact.rebuild
                  ? `分界日期 ${editPreview.impact.boundaryLocalDate}，将替换 ${editPreview.impact.affectedCount} 项未完成期次，保留历史。`
                  : previewLoading
                    ? '正在评估修改影响…'
                    : includeExisting
                      ? '计划范围内的积压期次也会被替换。'
                      : '仅改标题或资料时不影响已有期次与提醒时间。'}
              </Hint>
            </Panel>
          )}

          {!!error && field !== 'title' && field !== 'note' && (
            <Banner variant="danger" message={error} />
          )}
          {!!draftError && <Banner variant="danger" message={draftError} />}
        </View>
      </ScrollView>

      {/* 底部常驻操作栏：无需滚到底即可一键保存 */}
      <View
        style={[
          formStyles.stickyFooter,
          { backgroundColor: tone.surface, borderTopColor: tone.divider },
        ]}
      >
        <View style={formStyles.stickyInner}>
          <Text
            variant="labelMedium"
            numberOfLines={1}
            style={{ color: tone.muted, fontVariant: ['tabular-nums'] }}
          >
            {footerSummary}
          </Text>
          <View style={formStyles.stickyActions}>
            {hasDraft && (
              <IconButton
                icon="trash-can-outline"
                mode="outlined"
                iconColor={tone.danger}
                accessibilityLabel="放弃草稿"
                disabled={busy}
                style={[formStyles.discardBtn, { borderColor: tone.divider }]}
                onPress={discardDraft}
              />
            )}
            <Button
              mode="contained"
              icon="check"
              contentStyle={styles.button}
              style={[formStyles.roundedButton, formStyles.saveBtn]}
              loading={busy}
              disabled={busy}
              onPress={() => void handlePrimaryPress()}
            >
              {edit ? '保存修改' : '保存提醒'}
            </Button>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const formStyles = StyleSheet.create({
  scrollBody: {
    paddingBottom: 24,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stackedCol: {
    flexDirection: 'column',
  },
  flexTile: {
    flex: 1,
    minWidth: 0,
  },
  modeGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  modeCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    gap: 6,
  },
  modeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  collapseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 62,
  },
  collapseCopy: {
    flex: 1,
    gap: 2,
  },
  collapseBody: {
    padding: 16,
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  stickyFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },
  stickyInner: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    gap: 8,
  },
  stickyActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  discardBtn: {
    margin: 0,
    width: 48,
    height: 48,
    borderRadius: 14,
  },
  saveBtn: {
    flex: 1,
  },
  roundedButton: {
    borderRadius: 14,
  },
});
