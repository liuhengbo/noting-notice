import { Temporal } from '@js-temporal/polyfill';
import type { OccurrenceStatus, RecurrenceRuleV2, TaskInput } from '../../contracts/domain';
import { isAllWeekdaysRule, isWeekendRule, isWorkdaysRule } from '../domain/recurrence.ts';
import type { TaskSummary } from './native';

const weekdays = ['日', '一', '二', '三', '四', '五', '六', '日'];
const units = { DAILY: '天', WEEKLY: '周', MONTHLY: '个月', YEARLY: '年' };
const direct = { DAILY: '每天', WEEKLY: '每周', MONTHLY: '每月', YEARLY: '每年' };

export const occurrenceStatusText: Record<OccurrenceStatus, string> = {
  PENDING: '待处理',
  SNOOZED: '已延迟',
  COMPLETED: '已完成',
  SKIPPED: '已跳过',
  MISSED: '错过',
};

let partsFormatter: Intl.DateTimeFormat | null = null;

export function resetReminderDateFormats() {
  partsFormatter = null;
}

function getLocalParts(timestamp: number | Date) {
  partsFormatter ??= new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const map = new Map(
    partsFormatter.formatToParts(timestamp).map((part) => [part.type, part.value]),
  );
  const weekdayMap: Record<string, string> = {
    Sun: '日',
    Mon: '一',
    Tue: '二',
    Wed: '三',
    Thu: '四',
    Fri: '五',
    Sat: '六',
  };
  return {
    year: map.get('year') ?? '',
    month: map.get('month') ?? '',
    day: map.get('day') ?? '',
    hour: map.get('hour') ?? '00',
    minute: map.get('minute') ?? '00',
    weekday: weekdayMap[map.get('weekday') ?? ''] ?? '',
  };
}

export const formatAlertTime = (timestamp: number) => {
  const { year, month, day, hour, minute } = getLocalParts(timestamp);
  return `${year} 年 ${month} 月 ${day} 日 ${hour}:${minute}`;
};

export const formatReminderClock = (timestamp: number) => {
  const { hour, minute } = getLocalParts(timestamp);
  return `${hour}:${minute}`;
};

export const formatReminderDate = (timestamp: number) => {
  const { year, month, day } = getLocalParts(timestamp);
  return `${year} 年 ${month} 月 ${day} 日`;
};

export const formatHeroDate = (timestamp: number | Date) => {
  const { year, month, day, weekday } = getLocalParts(timestamp);
  return `${year} 年 ${month} 月 ${day} 日${weekday ? ` · 星期${weekday}` : ''}`;
};

function plainDateFromParts(timestamp: number | Date): Temporal.PlainDate {
  const { year, month, day } = getLocalParts(timestamp);
  return Temporal.PlainDate.from({
    year: Number(year),
    month: Number(month),
    day: Number(day),
  });
}

export function relativeDayTag(isoDate: string, nowMs = Date.now()): string | null {
  try {
    const target = Temporal.PlainDate.from(isoDate);
    const today = plainDateFromParts(nowMs);
    const diff = today.until(target, { largestUnit: 'day' }).days;
    if (diff === 0) return '今天';
    if (diff === 1) return '明天';
    if (diff === 2) return '后天';
    if (diff === -1) return '昨天';
    return null;
  } catch {
    return null;
  }
}

export function formatReminderDateWithRelative(timestamp: number, nowMs = Date.now()): string {
  const dateText = formatReminderDate(timestamp);
  const target = plainDateFromParts(timestamp);
  const tag = relativeDayTag(target.toString(), nowMs);
  return tag ? `${tag} · ${dateText}` : dateText;
}

export function formatLocalDateFriendly(isoDate: string, nowMs = Date.now()): string {
  try {
    const parsed = Temporal.PlainDate.from(isoDate);
    const tag = relativeDayTag(isoDate, nowMs);
    const base = `${parsed.year} 年 ${parsed.month} 月 ${parsed.day} 日 · 星期${weekdays[parsed.dayOfWeek]}`;
    return tag ? `${tag} · ${base}` : base;
  } catch {
    return isoDate;
  }
}

export function formatLocalDateTimePreview(localDateTime: string, nowMs = Date.now()): string {
  const [isoDate = '', rawTime = ''] = localDateTime.split('T');
  const hhmm = rawTime.slice(0, 5);
  try {
    const parsed = Temporal.PlainDate.from(isoDate);
    const tag = relativeDayTag(isoDate, nowMs);
    const prefix = tag ? `${tag} · ` : '';
    return `${prefix}${parsed.year}年${parsed.month}月${parsed.day}日 ${hhmm} 周${weekdays[parsed.dayOfWeek]}`;
  } catch {
    return `${isoDate} ${hhmm}`.trim();
  }
}

export function describeRecurrenceShort(recurrence: RecurrenceRuleV2): string {
  const { frequency, interval, byWeekdays, monthPattern, yearPattern } = recurrence;
  if (frequency === 'ONCE') return '一次性';
  if (isWorkdaysRule(recurrence)) return '每天（工作日）';
  if (isWeekendRule(recurrence)) return '每周末';
  if (isAllWeekdaysRule(recurrence)) return '每天';
  const frequencyText = interval === 1 ? direct[frequency] : `每 ${interval} ${units[frequency]}`;
  if (frequency === 'WEEKLY' && byWeekdays) {
    const day = [...new Set(byWeekdays)]
      .sort((a, b) => a - b)
      .map((value) => weekdays[value])
      .join('、');
    return interval === 1 ? `每周${day}` : `${frequencyText} 周${day}`;
  }
  if (frequency === 'YEARLY' && yearPattern) {
    return `${frequencyText} ${yearPattern.month} 月 ${yearPattern.day} 日`;
  }
  if (frequency === 'MONTHLY' && monthPattern) {
    switch (monthPattern.kind) {
      case 'DAY_OF_MONTH':
        return `${frequencyText} ${monthPattern.day} 日`;
      case 'LAST_DAY':
        return interval === 1 ? '每月末' : `${frequencyText}最后一天`;
      case 'NTH_WEEKDAY':
        return `${frequencyText}第 ${monthPattern.ordinal} 个周${weekdays[monthPattern.weekday]}`;
      case 'LAST_WEEKDAY':
        return `${frequencyText}最后一个周${weekdays[monthPattern.weekday]}`;
    }
  }
  return frequencyText;
}

export function describeRecurrence({
  recurrence,
  anchorLocalDate,
}: Pick<TaskInput, 'recurrence' | 'anchorLocalDate'>): string {
  const { frequency, end } = recurrence;
  if (frequency === 'ONCE') return `${anchorLocalDate} · 一次性`;
  const core = describeRecurrenceShort(recurrence);
  const endText =
    end?.kind === 'COUNT'
      ? `共 ${end.count} 期`
      : end?.kind === 'UNTIL_LOCAL_DATE'
        ? `截至 ${end.date}`
        : '';
  return [core, endText].filter(Boolean).join(' · ');
}

export function taskStatus(task: TaskSummary): string {
  if (task.lifecycle === 'DELETED') return '已删除';
  if (task.lifecycle === 'TERMINATED') return '已终止';
  return task.input.enabled ? '活动' : '已暂停';
}
