import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
import type { MonthPattern, RecurrenceRuleV2 } from '../../contracts/domain';

export const WORKDAY_WEEKDAYS = [1, 2, 3, 4, 5] as const;
export const WEEKEND_WEEKDAYS = [6, 7] as const;

function normalizedWeekdays(values: readonly number[] | undefined): number[] {
  return [...new Set(values ?? [])].sort((a, b) => a - b);
}

export function isWorkdaysRule(
  rule: Pick<RecurrenceRuleV2, 'frequency' | 'interval' | 'byWeekdays'>,
): boolean {
  if (rule.frequency !== 'WEEKLY' || rule.interval !== 1) return false;
  const days = normalizedWeekdays(rule.byWeekdays);
  return days.length === 5 && WORKDAY_WEEKDAYS.every((day, index) => days[index] === day);
}

export function isWeekendRule(
  rule: Pick<RecurrenceRuleV2, 'frequency' | 'interval' | 'byWeekdays'>,
): boolean {
  if (rule.frequency !== 'WEEKLY' || rule.interval !== 1) return false;
  const days = normalizedWeekdays(rule.byWeekdays);
  return days.length === 2 && WEEKEND_WEEKDAYS.every((day, index) => days[index] === day);
}

export function isAllWeekdaysRule(
  rule: Pick<RecurrenceRuleV2, 'frequency' | 'interval' | 'byWeekdays'>,
): boolean {
  if (rule.frequency !== 'WEEKLY' || rule.interval !== 1) return false;
  return normalizedWeekdays(rule.byWeekdays).length === 7;
}

type Day = Temporal.PlainDate;
const compare = Temporal.PlainDate.compare;
const latest = (a: Day, b: Day) => (compare(a, b) >= 0 ? a : b);
const earliest = (a: Day, b: Day) => (compare(a, b) <= 0 ? a : b);
const lastSupportedDay = Temporal.PlainDate.from('9999-12-31');
const weekday = z.number().int().min(1).max(7);
const date = z.iso.date();
const rawMonthPattern = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('DAY_OF_MONTH'), day: z.number().int().min(1).max(31) }),
  z.strictObject({
    kind: z.literal('NTH_WEEKDAY'),
    ordinal: z.number().int().min(1).max(5),
    weekday,
  }),
  z.strictObject({ kind: z.literal('LAST_DAY') }),
  z.strictObject({ kind: z.literal('LAST_WEEKDAY'), weekday }),
]);
const end = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('NEVER') }),
  z.strictObject({ kind: z.literal('COUNT'), count: z.number().int().min(1).max(2_147_483_647) }),
  z.strictObject({ kind: z.literal('UNTIL_LOCAL_DATE'), date }),
]);
const common = {
  version: z.literal(2),
  interval: z.number().int().min(1).max(3650),
  end: end.optional(),
};
const yearPattern = z
  .strictObject({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) })
  .refine(({ month, day }) => {
    const first = Temporal.PlainDate.from({ year: 2000, month, day: 1 });
    return day <= first.daysInMonth;
  }, '请选择有效的月日');

export const recurrenceSchema = z.discriminatedUnion('frequency', [
  z.strictObject({ ...common, frequency: z.literal('ONCE'), interval: z.literal(1) }),
  z.strictObject({ ...common, frequency: z.literal('DAILY') }),
  z.strictObject({
    ...common,
    frequency: z.literal('WEEKLY'),
    byWeekdays: z.array(weekday).min(1),
  }),
  z.strictObject({ ...common, frequency: z.literal('MONTHLY'), monthPattern: rawMonthPattern }),
  z.strictObject({ ...common, frequency: z.literal('YEARLY'), yearPattern }),
]);

type Rule = z.infer<typeof recurrenceSchema>;
type Range = {
  fromLocalDate?: string;
  effectiveFromLocalDate?: string;
  effectiveUntilExclusiveLocalDate?: string;
};

export function previewDates(
  anchorLocalDate: string,
  input: RecurrenceRuleV2,
  limit: number,
  range: Range = {},
): string[] {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError('预览数量须为 1–100');
  const rule = recurrenceSchema.parse(input);
  const anchor = Temporal.PlainDate.from(date.parse(anchorLocalDate));
  const start = latest(
    anchor,
    Temporal.PlainDate.from(date.parse(range.effectiveFromLocalDate ?? anchorLocalDate)),
  );
  const from = latest(
    start,
    Temporal.PlainDate.from(date.parse(range.fromLocalDate ?? anchorLocalDate)),
  );
  const count = rule.end?.kind === 'COUNT' ? rule.end.count : null;
  const until =
    rule.end?.kind === 'UNTIL_LOCAL_DATE'
      ? Temporal.PlainDate.from(rule.end.date)
      : lastSupportedDay;
  const endDate = range.effectiveUntilExclusiveLocalDate
    ? earliest(
        until,
        Temporal.PlainDate.from(date.parse(range.effectiveUntilExclusiveLocalDate)).subtract({
          days: 1,
        }),
      )
    : until;
  if (compare(from, endDate) > 0) return [];
  const output: string[] = [];
  let generated = 0;
  for (const candidate of candidates(anchor, count === null ? from : start, endDate, rule)) {
    if (compare(candidate, start) < 0 || compare(candidate, endDate) > 0) continue;
    generated++;
    if (compare(candidate, from) >= 0) output.push(candidate.toString());
    if (generated === count || output.length === limit) break;
  }
  return output;
}

function* candidates(anchor: Day, start: Day, endDate: Day, rule: Rule): Generator<Day> {
  const step = rule.interval;
  if (rule.frequency === 'ONCE') {
    yield anchor;
    return;
  }
  if (rule.frequency === 'DAILY') {
    const elapsed = anchor.until(start, { largestUnit: 'day' }).days;
    for (
      let day = anchor.add({ days: Math.ceil(elapsed / step) * step });
      compare(day, endDate) <= 0;
      day = day.add({ days: step })
    )
      yield day;
    return;
  }
  if (rule.frequency === 'WEEKLY') {
    const monday = anchor.subtract({ days: anchor.dayOfWeek - 1 });
    const elapsed = monday.until(start, { largestUnit: 'day' }).days;
    const weekdays = [...new Set(rule.byWeekdays)].sort((a, b) => a - b);
    for (
      let week = monday.add({ weeks: Math.floor(elapsed / (7 * step)) * step });
      compare(week, endDate) <= 0;
      week = week.add({ weeks: step })
    ) {
      for (const value of weekdays) yield week.add({ days: value - 1 });
    }
    return;
  }
  if (rule.frequency === 'MONTHLY') {
    const first = anchor.with({ day: 1 });
    const elapsed = (start.year - first.year) * 12 + start.month - first.month;
    for (
      let month = first.add({ months: Math.floor(elapsed / step) * step });
      compare(month, endDate) <= 0;
      month = month.add({ months: step })
    ) {
      const day = monthDate(month, rule.monthPattern as MonthPattern);
      if (day) yield day;
    }
    return;
  }
  for (
    let year = anchor.year + Math.floor((start.year - anchor.year) / step) * step;
    year <= endDate.year;
    year += step
  ) {
    const month = Temporal.PlainDate.from({ year, month: rule.yearPattern.month, day: 1 });
    yield month.with({ day: Math.min(rule.yearPattern.day, month.daysInMonth) });
  }
}

function monthDate(first: Day, pattern: MonthPattern): Day | null {
  const last = first.with({ day: first.daysInMonth });
  switch (pattern.kind) {
    case 'DAY_OF_MONTH':
      return first.with({ day: Math.min(pattern.day, first.daysInMonth) });
    case 'LAST_DAY':
      return last;
    case 'LAST_WEEKDAY':
      return last.subtract({ days: (last.dayOfWeek - pattern.weekday + 7) % 7 });
    case 'NTH_WEEKDAY': {
      const day = 1 + ((pattern.weekday - first.dayOfWeek + 7) % 7) + (pattern.ordinal - 1) * 7;
      return day <= first.daysInMonth ? first.with({ day }) : null;
    }
  }
}

export function resolveWallTime(localDateTime: string, timeZone: string): number {
  const local = Temporal.PlainDateTime.from(localDateTime);
  const earlier = local.toZonedDateTime(timeZone, { disambiguation: 'earlier' });
  if (earlier.toPlainDateTime().equals(local)) return earlier.epochMilliseconds;
  // A gap moves the clock to the transition instant, including when the gap spans a calendar day.
  const transition = earlier.getTimeZoneTransition('next');
  if (!transition) throw new RangeError('无法解析当地时间');
  return transition.epochMilliseconds;
}

function deviceTimeZone(timeZone?: string): string {
  return timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
}

export function firstFutureLocalDate(
  localTime: string,
  nowMs = Date.now(),
  timeZone?: string,
): string {
  const zone = deviceTimeZone(timeZone);
  const today = Temporal.Instant.fromEpochMilliseconds(nowMs)
    .toZonedDateTimeISO(zone)
    .toPlainDate();
  const todayIso = today.toString();
  return resolveWallTime(`${todayIso}T${localTime}`, zone) > nowMs
    ? todayIso
    : today.add({ days: 1 }).toString();
}

export function previewFutureLocalDateTimes(
  anchorLocalDate: string,
  localTime: string,
  rule: RecurrenceRuleV2,
  limit: number,
  nowMs = Date.now(),
  timeZone?: string,
): string[] {
  const fromLocalDate = firstFutureLocalDate(localTime, nowMs, timeZone);
  return previewDates(anchorLocalDate, rule, limit, { fromLocalDate }).map(
    (day) => `${day}T${localTime}`,
  );
}
