import type { Frequency, RecurrenceRuleV2 } from '../../contracts/domain';
import { isWorkdaysRule, WORKDAY_WEEKDAYS } from './recurrence.ts';

export type DraftFrequency = Frequency | 'WORKDAYS';

export const draftFrequencyLabels: Record<DraftFrequency, string> = {
  ONCE: '一次性',
  DAILY: '每天',
  WORKDAYS: '工作日',
  WEEKLY: '每周',
  MONTHLY: '每月',
  YEARLY: '每年',
};

export const frequencyLabels: Record<Frequency, string> = {
  ONCE: '一次性',
  DAILY: '每天',
  WEEKLY: '每周',
  MONTHLY: '每月',
  YEARLY: '每年',
};

export const monthPatternLabels = {
  DAY_OF_MONTH: '按日期',
  LAST_DAY: '月末最后一天',
  NTH_WEEKDAY: '第 N 个星期',
  LAST_WEEKDAY: '最后一个星期',
} as const;

export type MonthPatternKind = keyof typeof monthPatternLabels;

export interface RecurrenceDraft {
  frequency: DraftFrequency;
  interval: string;
  weekdays: number[];
  monthKind: MonthPatternKind;
  monthDay: string;
  yearMonth: string;
  yearDay: string;
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  ordinal: 1 | 2 | 3 | 4 | 5;
  endKind: 'NEVER' | 'COUNT' | 'UNTIL_LOCAL_DATE';
  count: string;
  until: string;
  customAnchor?: boolean;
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
  const workdays = isWorkdaysRule(rule);
  return {
    ...initialRecurrence,
    frequency: workdays ? 'WORKDAYS' : rule.frequency,
    interval: workdays ? '1' : String(rule.interval),
    weekdays: workdays ? [...WORKDAY_WEEKDAYS] : (rule.byWeekdays ?? []),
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
  if (frequency === 'WORKDAYS') {
    const rule: RecurrenceRuleV2 = {
      version: 2,
      frequency: 'WEEKLY',
      interval: 1,
      byWeekdays: [...WORKDAY_WEEKDAYS],
    };
    if (draft.endKind === 'COUNT') rule.end = { kind: 'COUNT', count: Number(draft.count) };
    if (draft.endKind === 'UNTIL_LOCAL_DATE') {
      rule.end = { kind: 'UNTIL_LOCAL_DATE', date: draft.until.trim() };
    }
    return rule;
  }

  const rule: RecurrenceRuleV2 = {
    version: 2,
    frequency,
    interval: frequency === 'ONCE' ? 1 : Number(draft.interval),
  };
  if (frequency === 'WEEKLY') {
    rule.byWeekdays = draft.weekdays.length
      ? [...new Set(draft.weekdays)].sort((a, b) => a - b)
      : [date.getUTCDay() || 7];
  }
  if (frequency === 'YEARLY') {
    rule.yearPattern = {
      month: Number(draft.yearMonth || date.getUTCMonth() + 1),
      day: Number(draft.yearDay || date.getUTCDate()),
    };
  }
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
    if (draft.endKind === 'UNTIL_LOCAL_DATE') {
      rule.end = { kind: 'UNTIL_LOCAL_DATE', date: draft.until.trim() };
    }
  }
  return rule;
}
