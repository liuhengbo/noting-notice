import type { OccurrenceStatus, TaskInput } from '../../contracts/domain';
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

let dateFormatters: {
  dateTime: Intl.DateTimeFormat;
  time: Intl.DateTimeFormat;
  date: Intl.DateTimeFormat;
} | null = null;

export function resetReminderDateFormats() {
  dateFormatters = null;
}

function reminderDateFormats() {
  dateFormatters ??= {
    dateTime: new Intl.DateTimeFormat(undefined, {
      dateStyle: 'long',
      timeStyle: 'short',
      hourCycle: 'h23',
    }),
    time: new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }),
    date: new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' }),
  };
  return dateFormatters;
}

export const formatAlertTime = (timestamp: number) =>
  reminderDateFormats().dateTime.format(timestamp);
export const formatReminderClock = (timestamp: number) =>
  reminderDateFormats().time.format(timestamp);
export const formatReminderDate = (timestamp: number) =>
  reminderDateFormats().date.format(timestamp);

export function describeRecurrence({ recurrence, anchorLocalDate }: TaskInput): string {
  const { frequency, interval, byWeekdays, monthPattern, yearPattern, end } = recurrence;
  if (frequency === 'ONCE') return `${anchorLocalDate} · 一次性`;
  const frequencyText = interval === 1 ? direct[frequency] : `每 ${interval} ${units[frequency]}`;
  let day = '';
  if (frequency === 'WEEKLY' && byWeekdays) {
    day = [...new Set(byWeekdays)]
      .sort()
      .map((value) => `星期${weekdays[value]}`)
      .join('、');
  }
  if (frequency === 'YEARLY' && yearPattern) {
    day = `${yearPattern.month} 月 ${yearPattern.day} 日`;
  }
  if (frequency === 'MONTHLY' && monthPattern) {
    switch (monthPattern.kind) {
      case 'DAY_OF_MONTH':
        day = `${monthPattern.day} 日`;
        break;
      case 'LAST_DAY':
        day = '最后一天';
        break;
      case 'NTH_WEEKDAY':
        day = `第 ${monthPattern.ordinal} 个星期${weekdays[monthPattern.weekday]}`;
        break;
      case 'LAST_WEEKDAY':
        day = `最后一个星期${weekdays[monthPattern.weekday]}`;
        break;
    }
  }
  const endText =
    end?.kind === 'COUNT'
      ? `共 ${end.count} 期`
      : end?.kind === 'UNTIL_LOCAL_DATE'
        ? `截至 ${end.date}`
        : '';
  return [day ? `${frequencyText} ${day}` : frequencyText, endText].filter(Boolean).join(' · ');
}

export function taskStatus(task: TaskSummary): string {
  if (task.lifecycle === 'DELETED') return '已删除';
  if (task.lifecycle === 'TERMINATED') return '已终止';
  return task.input.enabled ? '活动' : '已暂停';
}
