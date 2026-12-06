import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Temporal } from '@js-temporal/polyfill';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Button, IconButton, Text, TextInput, useTheme } from 'react-native-paper';
import {
  draftFrequencyLabels,
  frequencyLabels,
  initialRecurrence,
  recurrenceDraft,
  ruleFromDraft,
  type DraftFrequency,
  type MonthPatternKind,
  type RecurrenceDraft,
} from '../domain/recurrence-draft';
import {
  previewFutureLocalDateTimes,
  recurrenceSchema,
  WORKDAY_WEEKDAYS,
  WEEKEND_WEEKDAYS,
} from '../domain/recurrence';
import type { WallTime } from '../domain/task-input';
import type { AppTheme } from '../theme/theme';
import {
  describeRecurrenceShort,
  formatLocalDateFriendly,
  formatLocalDateTimePreview,
} from './task-display';
import { ChoiceChip, Heading, Hint, Panel, styles } from './ui';
import { pickDayOfMonth, pickMonthDay, pickWallPart } from './wall-time-picker';

export {
  draftFrequencyLabels,
  frequencyLabels,
  initialRecurrence,
  recurrenceDraft,
  ruleFromDraft,
  type DraftFrequency,
  type MonthPatternKind,
  type RecurrenceDraft,
};

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const frequencyOrder: DraftFrequency[] = [
  'ONCE',
  'DAILY',
  'WORKDAYS',
  'WEEKLY',
  'MONTHLY',
  'YEARLY',
];
const intervalUnits: Record<Exclude<DraftFrequency, 'ONCE' | 'WORKDAYS'>, string> = {
  DAILY: '天',
  WEEKLY: '周',
  MONTHLY: '个月',
  YEARLY: '年',
};

function clampPositiveInt(raw: string, delta: number, min = 1, max = 3650): string {
  const current = Number.parseInt(raw, 10);
  const base = Number.isFinite(current) ? current : min;
  return String(Math.min(max, Math.max(min, base + delta)));
}

function StepperField({
  label,
  unit,
  value,
  min = 1,
  max = 3650,
  disabled,
  onChange,
}: {
  label: string;
  unit: string;
  value: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const num = Number.parseInt(value, 10);
  const canDecrement = !disabled && Number.isFinite(num) && num > min;
  const canIncrement = !disabled && (!Number.isFinite(num) || num < max);
  return (
    <View
      style={[
        ruleStyles.stepperCard,
        { backgroundColor: tone.elevated, borderColor: tone.divider },
      ]}
    >
      <View style={ruleStyles.stepperCopy}>
        <Text variant="labelLarge" style={{ color: tone.text, fontWeight: '600' }}>
          {label}
        </Text>
        <Text variant="bodySmall" style={{ color: tone.muted }}>
          每 {value || min} {unit}
        </Text>
      </View>
      <View style={ruleStyles.stepperControls}>
        <IconButton
          icon="minus"
          size={18}
          disabled={!canDecrement}
          accessibilityLabel={`减少${label}`}
          style={[ruleStyles.stepBtn, { backgroundColor: tone.surface, borderColor: tone.divider }]}
          onPress={() => onChange(clampPositiveInt(value, -1, min, max))}
        />
        <TextInput
          mode="outlined"
          dense
          keyboardType="number-pad"
          value={value}
          editable={!disabled}
          onChangeText={onChange}
          accessibilityLabel={label}
          style={ruleStyles.stepInput}
          contentStyle={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}
        />
        <IconButton
          icon="plus"
          size={18}
          disabled={!canIncrement}
          accessibilityLabel={`增加${label}`}
          style={[ruleStyles.stepBtn, { backgroundColor: tone.surface, borderColor: tone.divider }]}
          onPress={() => onChange(clampPositiveInt(value, 1, min, max))}
        />
      </View>
    </View>
  );
}

export function RuleForm({
  value,
  wall,
  onChange,
  onWallChange,
  busy = false,
  split = false,
}: {
  value: RecurrenceDraft;
  wall: WallTime;
  onChange: (value: RecurrenceDraft) => void;
  onWallChange: (wall: WallTime) => void;
  busy?: boolean;
  split?: boolean;
}) {
  const { tone } = useTheme<AppTheme>();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 330 || fontScale >= 1.55;
  const [advanced, setAdvanced] = useState(false);
  const [showAllPreview, setShowAllPreview] = useState(false);

  const todayIso = useMemo(() => Temporal.Now.plainDateISO().toString(), []);
  const anchorDate = useMemo(
    () => new Date(`${wall.anchorLocalDate}T00:00:00Z`),
    [wall.anchorLocalDate],
  );
  const selectedWeekdays = value.weekdays.length ? value.weekdays : [anchorDate.getUTCDay() || 7];
  const monthDayNumber = Number(value.monthDay) || anchorDate.getUTCDate();
  const yearMonthNumber = Number(value.yearMonth) || anchorDate.getUTCMonth() + 1;
  const yearDayNumber = Number(value.yearDay) || anchorDate.getUTCDate();

  const update = (patch: Partial<RecurrenceDraft>) => onChange({ ...value, ...patch });

  function selectFrequency(next: DraftFrequency) {
    if (next === value.frequency) return;
    const patch: Partial<RecurrenceDraft> = { frequency: next };
    if (next === 'WORKDAYS') {
      patch.interval = '1';
      patch.weekdays = [...WORKDAY_WEEKDAYS];
    } else if (next === 'WEEKLY') {
      if (!value.weekdays.length) patch.weekdays = [anchorDate.getUTCDay() || 7];
    } else if (next === 'MONTHLY') {
      if (!value.monthDay) patch.monthDay = String(anchorDate.getUTCDate());
    } else if (next === 'YEARLY') {
      if (!value.yearMonth) patch.yearMonth = String(anchorDate.getUTCMonth() + 1);
      if (!value.yearDay) patch.yearDay = String(anchorDate.getUTCDate());
    }
    update(patch);
  }

  const quickOnceDates = useMemo(() => {
    const today = Temporal.Now.plainDateISO();
    const daysUntilNextMonday = (8 - today.dayOfWeek) % 7 || 7;
    return [
      { label: '今天', iso: today.toString() },
      { label: '明天', iso: today.add({ days: 1 }).toString() },
      { label: '后天', iso: today.add({ days: 2 }).toString() },
      { label: '下周一', iso: today.add({ days: daysUntilNextMonday }).toString() },
    ];
  }, []);

  const monthlyMode: 'DAY_OF_MONTH' | 'LAST_DAY' | 'BY_WEEKDAY' =
    value.monthKind === 'DAY_OF_MONTH'
      ? 'DAY_OF_MONTH'
      : value.monthKind === 'LAST_DAY'
        ? 'LAST_DAY'
        : 'BY_WEEKDAY';

  const livePreview = useMemo(() => {
    const built = ruleFromDraft(value, anchorDate);
    const parsed = recurrenceSchema.safeParse(built);
    if (!parsed.success) {
      return {
        valid: false as const,
        summary: '',
        dates: [] as string[],
        issue: '请检查重复间隔、截止日期或次数设置。',
      };
    }
    try {
      const dates = previewFutureLocalDateTimes(wall.anchorLocalDate, wall.localTime, built, 10);
      return {
        valid: true as const,
        summary: describeRecurrenceShort(built),
        dates,
        issue:
          dates.length === 0
            ? value.frequency === 'ONCE'
              ? '所选日期和时间已过，请调整为未来时间。'
              : '当前规则在未来没有可触发的期次，请检查开始日期或结束条件。'
            : '',
      };
    } catch {
      return {
        valid: false as const,
        summary: '',
        dates: [] as string[],
        issue: '日期或重复规则无效，请检查设置。',
      };
    }
  }, [value, anchorDate, wall.anchorLocalDate, wall.localTime]);

  const hasCustomAdvanced =
    (value.frequency !== 'ONCE' && value.frequency !== 'WORKDAYS' && value.interval !== '1') ||
    value.endKind !== 'NEVER' ||
    (value.frequency !== 'ONCE' && (value.customAnchor || wall.anchorLocalDate > todayIso));

  const advancedBadge = useMemo(() => {
    const parts: string[] = [];
    if (value.frequency !== 'ONCE' && value.frequency !== 'WORKDAYS' && value.interval !== '1') {
      parts.push(`每 ${value.interval} ${intervalUnits[value.frequency]}`);
    }
    if (value.frequency !== 'ONCE' && wall.anchorLocalDate > todayIso) {
      parts.push(`${wall.anchorLocalDate} 起`);
    }
    if (value.endKind === 'COUNT') parts.push(`共 ${value.count || '?'} 期`);
    if (value.endKind === 'UNTIL_LOCAL_DATE' && value.until) parts.push(`至 ${value.until}`);
    return parts.join(' · ');
  }, [value, wall.anchorLocalDate, todayIso]);

  const isWorkdaysPresetActive =
    selectedWeekdays.length === 5 && WORKDAY_WEEKDAYS.every((d) => selectedWeekdays.includes(d));
  const isWeekendPresetActive =
    selectedWeekdays.length === 2 && WEEKEND_WEEKDAYS.every((d) => selectedWeekdays.includes(d));

  function openTimePicker() {
    pickWallPart('time', wall, onWallChange, undefined, '选择提醒时间');
  }

  function openOnceDatePicker() {
    pickWallPart('date', wall, onWallChange, undefined, '选择提醒日期');
  }

  function openAnchorDatePicker() {
    pickWallPart(
      'date',
      wall,
      (next) => {
        onWallChange(next);
        update({ customAnchor: true });
      },
      undefined,
      '选择开始生效日期',
    );
  }

  function openUntilDatePicker() {
    const initialUntil = /^\d{4}-\d{2}-\d{2}$/.test(value.until)
      ? value.until
      : wall.anchorLocalDate;
    pickWallPart(
      'date',
      { anchorLocalDate: initialUntil, localTime: wall.localTime },
      (picked) => update({ endKind: 'UNTIL_LOCAL_DATE', until: picked.anchorLocalDate }),
      wall.anchorLocalDate,
      '选择截止日期（含当天）',
    );
  }

  const timeTile = (label: string, subtitle?: string, fullWidth = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${wall.localTime.slice(0, 5)}`}
      disabled={busy}
      onPress={openTimePicker}
      style={({ pressed }) => [
        ruleStyles.pickerTile,
        !stacked && !fullWidth && ruleStyles.flexTile,
        fullWidth && ruleStyles.fullTimeTile,
        { backgroundColor: tone.elevated, borderColor: tone.divider },
        pressed && { opacity: 0.78 },
      ]}
    >
      {fullWidth ? (
        <>
          <View style={ruleStyles.fullTimeCopy}>
            <View style={ruleStyles.pickerTileHead}>
              <MaterialCommunityIcons name="clock-outline" size={16} color={tone.accent} />
              <Text variant="labelLarge" style={{ color: tone.text, fontWeight: '600' }}>
                {label}
              </Text>
            </View>
            {!!subtitle && (
              <Text variant="bodySmall" style={{ color: tone.muted }}>
                {subtitle}
              </Text>
            )}
          </View>
          <View style={ruleStyles.fullTimeRight}>
            <Text
              variant="headlineSmall"
              numberOfLines={1}
              style={{ color: tone.accent, fontWeight: '700', fontVariant: ['tabular-nums'] }}
            >
              {wall.localTime.slice(0, 5)}
            </Text>
            <MaterialCommunityIcons name="chevron-right" size={20} color={tone.muted} />
          </View>
        </>
      ) : (
        <>
          <View style={ruleStyles.pickerTileHead}>
            <MaterialCommunityIcons name="clock-outline" size={16} color={tone.accent} />
            <Text variant="labelMedium" style={{ color: tone.muted }}>
              {label}
            </Text>
          </View>
          <Text
            variant="titleLarge"
            numberOfLines={1}
            style={{ color: tone.accent, fontWeight: '700', fontVariant: ['tabular-nums'] }}
          >
            {wall.localTime.slice(0, 5)}
          </Text>
        </>
      )}
    </Pressable>
  );

  const visiblePreviewDates = showAllPreview ? livePreview.dates : livePreview.dates.slice(0, 3);

  return (
    <Panel>
      <View style={ruleStyles.headerRow}>
        <Heading>时间与重复</Heading>
        <Hint>设备当地时间</Hint>
      </View>

      <View style={styles.row}>
        {frequencyOrder.map((key) => (
          <ChoiceChip
            key={key}
            label={draftFrequencyLabels[key]}
            selected={key === value.frequency}
            disabled={busy}
            compact
            onPress={() => selectFrequency(key)}
          />
        ))}
      </View>

      {/* ONCE: 一次性 -> 完整日期 + 快捷日期 + 时间 */}
      {value.frequency === 'ONCE' && (
        <View style={ruleStyles.block}>
          <View style={ruleStyles.quickChipRow}>
            {quickOnceDates.map(({ label, iso }) => {
              const active = wall.anchorLocalDate === iso;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  disabled={busy}
                  onPress={() => onWallChange({ ...wall, anchorLocalDate: iso })}
                  style={[
                    ruleStyles.miniChip,
                    {
                      backgroundColor: active ? tone.subtle : tone.elevated,
                      borderColor: active ? tone.accent : tone.divider,
                    },
                  ]}
                >
                  <Text
                    variant="labelMedium"
                    style={{
                      color: active ? tone.accentText : tone.muted,
                      fontWeight: active ? '700' : '600',
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[ruleStyles.pickerRow, stacked && ruleStyles.stackedCol]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`选择日期 ${wall.anchorLocalDate}`}
              disabled={busy}
              onPress={openOnceDatePicker}
              style={({ pressed }) => [
                ruleStyles.pickerTile,
                !stacked && ruleStyles.flexTile,
                { backgroundColor: tone.elevated, borderColor: tone.divider },
                pressed && { opacity: 0.78 },
              ]}
            >
              <View style={ruleStyles.pickerTileHead}>
                <MaterialCommunityIcons
                  name="calendar-month-outline"
                  size={16}
                  color={tone.accent}
                />
                <Text variant="labelMedium" style={{ color: tone.muted }}>
                  提醒日期
                </Text>
              </View>
              <Text
                variant="titleMedium"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={{ color: tone.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}
              >
                {wall.anchorLocalDate.replace(/^(\d{4})-0?(\d+)-0?(\d+)$/, '$1年$2月$3日')}
              </Text>
            </Pressable>
            {timeTile('提醒时间')}
          </View>
        </View>
      )}

      {/* DAILY: 每天 -> 只需选时间，不展示冗余日期 */}
      {value.frequency === 'DAILY' && (
        <View style={ruleStyles.block}>
          {timeTile(
            value.interval === '1' ? '每天提醒时间' : `每 ${value.interval} 天提醒时间`,
            '每天按此时刻准时提醒',
            true,
          )}
        </View>
      )}

      {/* WORKDAYS: 每天（工作日） -> 只需选时间，说明周一至周五 */}
      {value.frequency === 'WORKDAYS' && (
        <View style={ruleStyles.block}>
          {timeTile('工作日提醒时间', '周一至周五提醒，跳过周末', true)}
        </View>
      )}

      {/* WEEKLY: 每周 -> 星期多选 + 提醒时间 */}
      {value.frequency === 'WEEKLY' && (
        <View style={ruleStyles.block}>
          <View style={ruleStyles.weekHeader}>
            <Text variant="labelLarge" style={{ color: tone.muted, fontWeight: '600' }}>
              选择星期
            </Text>
            <View style={ruleStyles.quickChipRow}>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => update({ weekdays: [...WORKDAY_WEEKDAYS] })}
                style={[
                  ruleStyles.miniChip,
                  {
                    backgroundColor: isWorkdaysPresetActive ? tone.subtle : tone.elevated,
                    borderColor: isWorkdaysPresetActive ? tone.accent : tone.divider,
                  },
                ]}
              >
                <Text
                  variant="labelSmall"
                  style={{
                    color: isWorkdaysPresetActive ? tone.accentText : tone.muted,
                    fontWeight: '600',
                  }}
                >
                  周一至五
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => update({ weekdays: [...WEEKEND_WEEKDAYS] })}
                style={[
                  ruleStyles.miniChip,
                  {
                    backgroundColor: isWeekendPresetActive ? tone.subtle : tone.elevated,
                    borderColor: isWeekendPresetActive ? tone.accent : tone.divider,
                  },
                ]}
              >
                <Text
                  variant="labelSmall"
                  style={{
                    color: isWeekendPresetActive ? tone.accentText : tone.muted,
                    fontWeight: '600',
                  }}
                >
                  周末
                </Text>
              </Pressable>
            </View>
          </View>
          <View style={ruleStyles.weekdayRow}>
            {weekdays.map((label, index) => {
              const day = index + 1;
              const active = selectedWeekdays.includes(day);
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityLabel={`星期${label}`}
                  accessibilityState={{ selected: active }}
                  disabled={busy}
                  onPress={() => {
                    if (!active)
                      update({ weekdays: [...selectedWeekdays, day].sort((a, b) => a - b) });
                    else if (selectedWeekdays.length > 1) {
                      update({ weekdays: selectedWeekdays.filter((entry) => entry !== day) });
                    }
                  }}
                  style={({ pressed }) => [
                    ruleStyles.weekdayCell,
                    {
                      backgroundColor: active ? tone.accent : tone.elevated,
                      borderColor: active ? tone.accent : tone.divider,
                    },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <Text
                    variant="labelLarge"
                    style={{
                      color: active ? tone.onAccent : tone.text,
                      fontWeight: active ? '700' : '600',
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {timeTile('提醒时间', undefined, true)}
        </View>
      )}

      {/* MONTHLY: 每月 -> 明面模式切换 + 1–31点选 / 月末 / 按星期 + 提醒时间 */}
      {value.frequency === 'MONTHLY' && (
        <View style={ruleStyles.block}>
          <View style={styles.row}>
            {(
              [
                { key: 'DAY_OF_MONTH', label: '按几号' },
                { key: 'LAST_DAY', label: '月末最后一天' },
                { key: 'BY_WEEKDAY', label: '按星期' },
              ] as const
            ).map(({ key, label }) => (
              <ChoiceChip
                key={key}
                label={label}
                selected={monthlyMode === key}
                disabled={busy}
                compact
                onPress={() => {
                  if (key === 'DAY_OF_MONTH') {
                    update({
                      monthKind: 'DAY_OF_MONTH',
                      monthDay: value.monthDay || String(anchorDate.getUTCDate()),
                    });
                  } else if (key === 'LAST_DAY') {
                    update({ monthKind: 'LAST_DAY' });
                  } else {
                    update({
                      monthKind:
                        value.monthKind === 'LAST_WEEKDAY' ? 'LAST_WEEKDAY' : 'NTH_WEEKDAY',
                    });
                  }
                }}
              />
            ))}
          </View>

          {monthlyMode === 'DAY_OF_MONTH' && (
            <>
              <View style={[ruleStyles.pickerRow, stacked && ruleStyles.stackedCol]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`选择每月几日，当前每月 ${monthDayNumber} 日`}
                  disabled={busy}
                  onPress={() =>
                    pickDayOfMonth(
                      monthDayNumber,
                      (day) => update({ monthKind: 'DAY_OF_MONTH', monthDay: String(day) }),
                      '选择每月几日',
                    )
                  }
                  style={({ pressed }) => [
                    ruleStyles.pickerTile,
                    !stacked && ruleStyles.flexTile,
                    { backgroundColor: tone.elevated, borderColor: tone.divider },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <View style={ruleStyles.pickerTileHead}>
                    <MaterialCommunityIcons
                      name="calendar-today-outline"
                      size={16}
                      color={tone.accent}
                    />
                    <Text variant="labelMedium" style={{ color: tone.muted }}>
                      每月几日
                    </Text>
                  </View>
                  <Text
                    variant="titleMedium"
                    numberOfLines={1}
                    style={{ color: tone.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}
                  >
                    每月 {monthDayNumber} 日
                  </Text>
                </Pressable>
                {timeTile('提醒时间')}
              </View>
              {monthDayNumber >= 29 && (
                <Hint>遇短月（如 2 月、4 月）将自动落在当月最后一天提醒。</Hint>
              )}
            </>
          )}

          {monthlyMode === 'LAST_DAY' &&
            timeTile('提醒时间', '自动适配 28 / 29 / 30 / 31 日的当月最后一天', true)}

          {monthlyMode === 'BY_WEEKDAY' && (
            <View style={ruleStyles.block}>
              <Text variant="labelLarge" style={{ color: tone.muted, fontWeight: '600' }}>
                第几个星期
              </Text>
              <View style={styles.row}>
                {([1, 2, 3, 4, 5] as const).map((ordinal) => {
                  const active = value.monthKind === 'NTH_WEEKDAY' && value.ordinal === ordinal;
                  return (
                    <ChoiceChip
                      key={ordinal}
                      label={`第 ${ordinal} 个`}
                      selected={active}
                      disabled={busy}
                      compact
                      onPress={() => update({ monthKind: 'NTH_WEEKDAY', ordinal })}
                    />
                  );
                })}
                <ChoiceChip
                  label="最后一个"
                  selected={value.monthKind === 'LAST_WEEKDAY'}
                  disabled={busy}
                  compact
                  onPress={() => update({ monthKind: 'LAST_WEEKDAY' })}
                />
              </View>
              <View style={ruleStyles.weekdayRow}>
                {([1, 2, 3, 4, 5, 6, 7] as const).map((day) => {
                  const active = value.weekday === day;
                  return (
                    <Pressable
                      key={day}
                      accessibilityRole="button"
                      accessibilityLabel={`星期${weekdays[day - 1]}`}
                      accessibilityState={{ selected: active }}
                      disabled={busy}
                      onPress={() => update({ weekday: day })}
                      style={[
                        ruleStyles.weekdayCell,
                        {
                          backgroundColor: active ? tone.accent : tone.elevated,
                          borderColor: active ? tone.accent : tone.divider,
                        },
                      ]}
                    >
                      <Text
                        variant="labelLarge"
                        style={{
                          color: active ? tone.onAccent : tone.text,
                          fontWeight: active ? '700' : '600',
                        }}
                      >
                        {weekdays[day - 1]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {value.monthKind === 'NTH_WEEKDAY' && value.ordinal === 5 && (
                <Hint>当月若不存在第 5 个星期{weekdays[value.weekday - 1]}，该月将跳过。</Hint>
              )}
              {timeTile('提醒时间', undefined, true)}
            </View>
          )}
        </View>
      )}

      {/* YEARLY: 每年 -> 专属无年份月日选择器 + 提醒时间 */}
      {value.frequency === 'YEARLY' && (
        <View style={ruleStyles.block}>
          <View style={[ruleStyles.pickerRow, stacked && ruleStyles.stackedCol]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`选择每年月日，当前 ${yearMonthNumber} 月 ${yearDayNumber} 日`}
              disabled={busy}
              onPress={() =>
                pickMonthDay(
                  yearMonthNumber,
                  yearDayNumber,
                  (month, day) => update({ yearMonth: String(month), yearDay: String(day) }),
                  '选择每年日期',
                )
              }
              style={({ pressed }) => [
                ruleStyles.pickerTile,
                !stacked && ruleStyles.flexTile,
                { backgroundColor: tone.elevated, borderColor: tone.divider },
                pressed && { opacity: 0.78 },
              ]}
            >
              <View style={ruleStyles.pickerTileHead}>
                <MaterialCommunityIcons
                  name="calendar-star-outline"
                  size={16}
                  color={tone.accent}
                />
                <Text variant="labelMedium" style={{ color: tone.muted }}>
                  每年日期
                </Text>
              </View>
              <Text
                variant="titleMedium"
                numberOfLines={1}
                style={{ color: tone.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}
              >
                {yearMonthNumber} 月 {yearDayNumber} 日
              </Text>
            </Pressable>
            {timeTile('提醒时间')}
          </View>
          {yearMonthNumber === 2 && yearDayNumber === 29 && (
            <Hint>非闰年没有 2 月 29 日，届时会自动在 2 月 28 日提醒。</Hint>
          )}
        </View>
      )}

      {/* 实时自然语言预览 */}
      <View
        style={[
          ruleStyles.previewBox,
          {
            backgroundColor: livePreview.issue ? tone.warningSubtle : tone.subtle,
            borderColor: livePreview.issue ? tone.warning : tone.divider,
          },
        ]}
      >
        {livePreview.issue ? (
          <View style={ruleStyles.previewWarnRow}>
            <MaterialCommunityIcons name="alert-outline" size={18} color={tone.warning} />
            <Text variant="bodySmall" style={{ color: tone.warning, flex: 1, lineHeight: 19 }}>
              {livePreview.issue}
            </Text>
          </View>
        ) : (
          <>
            <View style={ruleStyles.previewHead}>
              <MaterialCommunityIcons name="calendar-check-outline" size={16} color={tone.accent} />
              <Text
                variant="labelLarge"
                style={{ color: tone.accentText, fontWeight: '700', flex: 1 }}
              >
                {livePreview.summary} · {wall.localTime.slice(0, 5)}
              </Text>
            </View>
            {visiblePreviewDates.map((localDateTime, index) => (
              <View key={localDateTime} style={ruleStyles.previewItemRow}>
                <Text
                  variant="bodySmall"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.88}
                  style={{
                    color: index === 0 ? tone.text : tone.muted,
                    fontWeight: index === 0 ? '600' : '400',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {index === 0 ? '下次：' : `第${index + 1}次：`}
                  {formatLocalDateTimePreview(localDateTime)}
                </Text>
              </View>
            ))}
            {livePreview.dates.length > 3 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowAllPreview((open) => !open)}
                style={ruleStyles.previewToggle}
              >
                <Text variant="labelMedium" style={{ color: tone.accent, fontWeight: '600' }}>
                  {showAllPreview ? '收起预览' : `展开查看未来 ${livePreview.dates.length} 次排期`}
                </Text>
                <MaterialCommunityIcons
                  name={showAllPreview ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={tone.accent}
                />
              </Pressable>
            )}
          </>
        )}
      </View>

      {/* 更多重复选项（低频高级能力，折叠保持页面清爽） */}
      {value.frequency !== 'ONCE' && (
        <View style={[ruleStyles.advancedWrap, { borderColor: tone.divider }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: advanced }}
            disabled={busy}
            onPress={() => setAdvanced((open) => !open)}
            style={({ pressed }) => [
              ruleStyles.advancedTrigger,
              pressed && { backgroundColor: tone.elevated },
            ]}
          >
            <View style={ruleStyles.advancedCopy}>
              <Text variant="titleSmall" style={{ color: tone.text, fontWeight: '600' }}>
                更多重复选项
              </Text>
              <Text
                variant="bodySmall"
                style={{ color: hasCustomAdvanced ? tone.accent : tone.muted }}
              >
                {advancedBadge || '间隔、开始日期与结束条件'}
              </Text>
            </View>
            <MaterialCommunityIcons
              name={advanced ? 'chevron-up' : 'chevron-down'}
              size={22}
              color={tone.muted}
            />
          </Pressable>

          {advanced && (
            <View style={[ruleStyles.advancedBody, { borderTopColor: tone.divider }]}>
              {value.frequency !== 'WORKDAYS' && (
                <StepperField
                  label="重复间隔"
                  unit={intervalUnits[value.frequency]}
                  value={value.interval}
                  disabled={busy}
                  onChange={(interval) => update({ interval })}
                />
              )}

              {!split && (
                <View style={ruleStyles.fieldBlock}>
                  <Text variant="labelLarge" style={{ color: tone.muted, fontWeight: '600' }}>
                    开始生效日期
                  </Text>
                  <View style={ruleStyles.inlineRow}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={openAnchorDatePicker}
                      style={[
                        ruleStyles.dateFieldBtn,
                        { backgroundColor: tone.elevated, borderColor: tone.divider },
                      ]}
                    >
                      <MaterialCommunityIcons name="calendar-start" size={18} color={tone.accent} />
                      <Text
                        variant="bodyMedium"
                        style={{ color: tone.text, flex: 1, fontVariant: ['tabular-nums'] }}
                      >
                        {wall.anchorLocalDate === todayIso
                          ? `今天起（${wall.anchorLocalDate}）`
                          : formatLocalDateFriendly(wall.anchorLocalDate)}
                      </Text>
                      <MaterialCommunityIcons name="chevron-right" size={18} color={tone.muted} />
                    </Pressable>
                    {wall.anchorLocalDate !== todayIso && (
                      <Button
                        mode="text"
                        compact
                        disabled={busy}
                        onPress={() => {
                          onWallChange({ ...wall, anchorLocalDate: todayIso });
                          update({ customAnchor: false });
                        }}
                      >
                        改回今天
                      </Button>
                    )}
                  </View>
                  <Hint>默认从今天开始按规则计算，需要从未来某一天才生效时可在此调整。</Hint>
                </View>
              )}

              <View style={ruleStyles.fieldBlock}>
                <Text variant="labelLarge" style={{ color: tone.muted, fontWeight: '600' }}>
                  结束条件
                </Text>
                <View style={styles.row}>
                  {(
                    [
                      { key: 'NEVER', label: '一直重复' },
                      { key: 'COUNT', label: '限制次数' },
                      { key: 'UNTIL_LOCAL_DATE', label: '截止日期' },
                    ] as const
                  ).map(({ key, label }) => (
                    <ChoiceChip
                      key={key}
                      label={label}
                      selected={key === value.endKind}
                      disabled={busy}
                      compact
                      onPress={() => {
                        if (key === 'UNTIL_LOCAL_DATE' && !value.until) {
                          const defaultUntil = Temporal.PlainDate.from(wall.anchorLocalDate)
                            .add({ months: 3 })
                            .toString();
                          update({ endKind: key, until: defaultUntil });
                        } else {
                          update({ endKind: key });
                        }
                      }}
                    />
                  ))}
                </View>

                {value.endKind === 'COUNT' && (
                  <StepperField
                    label="总期数"
                    unit="期"
                    value={value.count}
                    max={9999}
                    disabled={busy}
                    onChange={(count) => update({ count })}
                  />
                )}

                {value.endKind === 'UNTIL_LOCAL_DATE' && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`选择截止日期 ${value.until || '未选择'}`}
                    disabled={busy}
                    onPress={openUntilDatePicker}
                    style={[
                      ruleStyles.dateFieldBtn,
                      { backgroundColor: tone.elevated, borderColor: tone.divider },
                    ]}
                  >
                    <MaterialCommunityIcons name="calendar-end" size={18} color={tone.accent} />
                    <Text
                      variant="bodyMedium"
                      style={{
                        color: value.until ? tone.text : tone.muted,
                        flex: 1,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {value.until ? `截至 ${value.until}（含当天）` : '点此选择截止日期'}
                    </Text>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={tone.muted} />
                  </Pressable>
                )}
              </View>
            </View>
          )}
        </View>
      )}
    </Panel>
  );
}

const ruleStyles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  block: {
    gap: 10,
  },
  quickChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniChip: {
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stackedCol: {
    flexDirection: 'column',
  },
  flexTile: {
    flex: 1,
    minWidth: 0,
  },
  pickerTile: {
    minHeight: 72,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'space-between',
    gap: 4,
  },
  fullTimeTile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 68,
    gap: 12,
  },
  fullTimeCopy: {
    flex: 1,
    gap: 3,
  },
  fullTimeRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  pickerTileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  weekdayRow: {
    flexDirection: 'row',
    gap: 6,
  },
  weekdayCell: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  previewHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewWarnRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  previewItemRow: {
    paddingLeft: 4,
  },
  previewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 4,
    paddingTop: 2,
    alignSelf: 'flex-start',
  },
  advancedWrap: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  advancedTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 54,
    gap: 8,
  },
  advancedCopy: {
    flex: 1,
    gap: 2,
  },
  advancedBody: {
    padding: 14,
    gap: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  stepperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  stepperCopy: {
    flex: 1,
    gap: 2,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    width: 36,
    height: 36,
    margin: 0,
    borderRadius: 10,
    borderWidth: 1,
  },
  stepInput: {
    width: 64,
    height: 38,
    backgroundColor: 'transparent',
  },
  fieldBlock: {
    gap: 8,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateFieldBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
});
