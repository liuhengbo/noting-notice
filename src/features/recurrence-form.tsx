import { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, List, TextInput } from 'react-native-paper';
import type { Frequency, RecurrenceRuleV2 } from '../../contracts/domain';
import { Heading, Hint, Panel, styles } from './ui';

export const frequencyLabels: Record<Frequency, string> = {
  ONCE: '一次性',
  DAILY: '每天',
  WEEKLY: '每周',
  MONTHLY: '每月',
  YEARLY: '每年',
};

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const patterns = {
  DAY_OF_MONTH: '指定日期',
  LAST_DAY: '最后一天',
  NTH_WEEKDAY: '第 N 个星期',
  LAST_WEEKDAY: '最后一个星期',
} as const;
type Pattern = keyof typeof patterns;

export interface RecurrenceDraft {
  frequency: Frequency;
  interval: string;
  weekdays: number[];
  monthKind: Pattern;
  monthDay: string;
  yearMonth: string;
  yearDay: string;
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  ordinal: 1 | 2 | 3 | 4 | 5;
  endKind: 'NEVER' | 'COUNT' | 'UNTIL_LOCAL_DATE';
  count: string;
  until: string;
}

export const initialRecurrence: RecurrenceDraft = {
  frequency: 'ONCE',
  interval: '1',
  weekdays: [],
  monthKind: 'DAY_OF_MONTH',
  monthDay: '',
  yearMonth: '',
  yearDay: '',
  weekday: 1,
  ordinal: 1,
  endKind: 'NEVER',
  count: '10',
  until: '',
};

export function recurrenceDraft(rule: RecurrenceRuleV2): RecurrenceDraft {
  const month = rule.monthPattern;
  const end = rule.end;
  return {
    ...initialRecurrence,
    frequency: rule.frequency,
    interval: String(rule.interval),
    weekdays: rule.byWeekdays ?? [],
    monthKind: month?.kind ?? 'DAY_OF_MONTH',
    monthDay: month?.kind === 'DAY_OF_MONTH' ? String(month.day) : '',
    yearMonth: rule.yearPattern ? String(rule.yearPattern.month) : '',
    yearDay: rule.yearPattern ? String(rule.yearPattern.day) : '',
    weekday: month?.kind === 'LAST_WEEKDAY' || month?.kind === 'NTH_WEEKDAY' ? month.weekday : 1,
    ordinal: month?.kind === 'NTH_WEEKDAY' ? month.ordinal : 1,
    endKind: end?.kind ?? 'NEVER',
    count: end?.kind === 'COUNT' ? String(end.count) : initialRecurrence.count,
    until: end?.kind === 'UNTIL_LOCAL_DATE' ? end.date : '',
  };
}

export function ruleFromDraft(draft: RecurrenceDraft, date: Date): RecurrenceRuleV2 {
  const { frequency } = draft;
  const rule: RecurrenceRuleV2 = {
    version: 2,
    frequency,
    interval: frequency === 'ONCE' ? 1 : Number(draft.interval),
  };
  if (frequency === 'WEEKLY')
    rule.byWeekdays = draft.weekdays.length ? draft.weekdays : [date.getUTCDay() || 7];
  if (frequency === 'YEARLY')
    rule.yearPattern = {
      month: Number(draft.yearMonth || date.getUTCMonth() + 1),
      day: Number(draft.yearDay || date.getUTCDate()),
    };
  if (frequency === 'MONTHLY') {
    switch (draft.monthKind) {
      case 'DAY_OF_MONTH':
        rule.monthPattern = {
          kind: draft.monthKind,
          day: Number(draft.monthDay || date.getUTCDate()),
        };
        break;
      case 'LAST_DAY':
        rule.monthPattern = { kind: draft.monthKind };
        break;
      case 'LAST_WEEKDAY':
        rule.monthPattern = { kind: draft.monthKind, weekday: draft.weekday };
        break;
      case 'NTH_WEEKDAY':
        rule.monthPattern = {
          kind: draft.monthKind,
          weekday: draft.weekday,
          ordinal: draft.ordinal,
        };
        break;
    }
  }
  if (frequency !== 'ONCE') {
    if (draft.endKind === 'COUNT') rule.end = { kind: 'COUNT', count: Number(draft.count) };
    if (draft.endKind === 'UNTIL_LOCAL_DATE')
      rule.end = { kind: 'UNTIL_LOCAL_DATE', date: draft.until.trim() };
  }
  return rule;
}

export function RuleForm({
  value,
  onChange,
  date,
  onPreview,
}: {
  value: RecurrenceDraft;
  onChange: (value: RecurrenceDraft) => void;
  date: Date;
  onPreview?: () => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const update = (patch: Partial<RecurrenceDraft>) => onChange({ ...value, ...patch });
  const selected = value.weekdays.length ? value.weekdays : [date.getUTCDay() || 7];
  const monthlyWeekday =
    value.frequency === 'MONTHLY' && ['NTH_WEEKDAY', 'LAST_WEEKDAY'].includes(value.monthKind);
  return (
    <Panel>
      <Heading>重复</Heading>
      <View style={styles.row}>
        {(Object.keys(frequencyLabels) as Frequency[]).map((key) => (
          <Chip
            style={styles.button}
            hitSlop={8}
            key={key}
            selected={key === value.frequency}
            accessibilityState={{ selected: key === value.frequency }}
            onPress={() => update({ frequency: key })}
          >
            {frequencyLabels[key]}
          </Chip>
        ))}
      </View>
      {value.frequency === 'WEEKLY' && (
        <View style={styles.row}>
          {weekdays.map((label, index) => {
            const day = index + 1;
            const active = selected.includes(day);
            return (
              <Chip
                style={styles.button}
                hitSlop={8}
                key={label}
                selected={active}
                accessibilityLabel={`星期${label}`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  if (!active) update({ weekdays: [...selected, day] });
                  else if (selected.length > 1)
                    update({ weekdays: selected.filter((entry) => entry !== day) });
                }}
              >
                {label}
              </Chip>
            );
          })}
        </View>
      )}
      {value.frequency === 'YEARLY' && (
        <Hint>
          每期采用 {value.yearMonth || date.getUTCMonth() + 1} 月{' '}
          {value.yearDay || date.getUTCDate()} 日。
        </Hint>
      )}
      {value.frequency !== 'ONCE' && (
        <List.Accordion
          title="高级重复设置"
          expanded={advanced}
          onPress={() => setAdvanced((current) => !current)}
        >
          <View style={{ gap: 12, paddingTop: 8 }}>
            <TextInput
              mode="outlined"
              label={`重复间隔（${frequencyLabels[value.frequency].slice(1)}）`}
              value={value.interval}
              onChangeText={(interval) => update({ interval })}
              keyboardType="number-pad"
            />
            {value.frequency === 'MONTHLY' && (
              <View style={styles.row}>
                {(Object.keys(patterns) as Pattern[]).map((key) => (
                  <Chip
                    style={styles.button}
                    hitSlop={8}
                    key={key}
                    selected={key === value.monthKind}
                    accessibilityState={{ selected: key === value.monthKind }}
                    onPress={() => update({ monthKind: key })}
                  >
                    {patterns[key]}
                  </Chip>
                ))}
              </View>
            )}
            {value.frequency === 'MONTHLY' && value.monthKind === 'DAY_OF_MONTH' && (
              <>
                <TextInput
                  mode="outlined"
                  label="每月几日"
                  placeholder={String(date.getUTCDate())}
                  keyboardType="number-pad"
                  value={value.monthDay}
                  onChangeText={(monthDay) => update({ monthDay })}
                />
                <Hint>留空时采用锚点的日期。短月落在月末。</Hint>
              </>
            )}
            {value.frequency === 'YEARLY' && (
              <>
                <TextInput
                  mode="outlined"
                  label="每年几月"
                  placeholder={String(date.getUTCMonth() + 1)}
                  keyboardType="number-pad"
                  value={value.yearMonth}
                  onChangeText={(yearMonth) => update({ yearMonth })}
                />
                <TextInput
                  mode="outlined"
                  label="每年几日"
                  placeholder={String(date.getUTCDate())}
                  keyboardType="number-pad"
                  value={value.yearDay}
                  onChangeText={(yearDay) => update({ yearDay })}
                />
              </>
            )}
            {value.frequency === 'MONTHLY' && value.monthKind === 'NTH_WEEKDAY' && (
              <View style={styles.row}>
                {([1, 2, 3, 4, 5] as const).map((ordinal) => (
                  <Chip
                    style={styles.button}
                    hitSlop={8}
                    key={ordinal}
                    selected={value.ordinal === ordinal}
                    accessibilityState={{ selected: value.ordinal === ordinal }}
                    onPress={() => update({ ordinal })}
                  >
                    第 {ordinal} 个
                  </Chip>
                ))}
              </View>
            )}
            {monthlyWeekday && (
              <View style={styles.row}>
                {([1, 2, 3, 4, 5, 6, 7] as const).map((weekday) => (
                  <Chip
                    style={styles.button}
                    hitSlop={8}
                    key={weekday}
                    selected={weekday === value.weekday}
                    accessibilityState={{ selected: weekday === value.weekday }}
                    onPress={() => update({ weekday })}
                  >
                    星期{weekdays[weekday - 1]}
                  </Chip>
                ))}
              </View>
            )}
            <View style={styles.row}>
              {(
                [
                  { key: 'NEVER', label: '一直重复' },
                  { key: 'COUNT', label: '限制次数' },
                  { key: 'UNTIL_LOCAL_DATE', label: '截止日期' },
                ] as const
              ).map(({ key, label }) => (
                <Chip
                  style={styles.button}
                  hitSlop={8}
                  key={key}
                  selected={key === value.endKind}
                  accessibilityState={{ selected: key === value.endKind }}
                  onPress={() => update({ endKind: key })}
                >
                  {label}
                </Chip>
              ))}
            </View>
            {value.endKind === 'COUNT' && (
              <TextInput
                mode="outlined"
                label="总期数"
                keyboardType="number-pad"
                value={value.count}
                onChangeText={(count) => update({ count })}
              />
            )}
            {value.endKind === 'UNTIL_LOCAL_DATE' && (
              <TextInput
                mode="outlined"
                label="截止日（含当天）"
                placeholder="YYYY-MM-DD"
                value={value.until}
                onChangeText={(until) => update({ until })}
              />
            )}
          </View>
        </List.Accordion>
      )}
      {onPreview && (
        <Button mode="outlined" contentStyle={styles.button} onPress={onPreview}>
          预览未来期次
        </Button>
      )}
    </Panel>
  );
}
