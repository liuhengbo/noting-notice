import { z } from 'zod';
import type { TaskInput } from '../../contracts/domain';

const localDate = z.iso.date({ error: '请选择有效日期' });
const localTime = z.iso.time({ precision: 0, error: '请选择有效时间' });
const textLength = (value: string) => Array.from(value).length;

export const taskFormSchema = z.object({
  title: z
    .string()
    .trim()
    .refine(
      (value) => textLength(value) >= 1 && textLength(value) <= 100 && !value.includes('\0'),
      '标题须为 1–100 个字符',
    ),
  note: z
    .string()
    .refine((value) => textLength(value) <= 4000 && !value.includes('\0'), '备注最多 4000 个字符'),
  mode: z.enum(['ALARM', 'NOTIFICATION']),
  anchorLocalDate: localDate,
  localTime,
});

export type TaskForm = z.input<typeof taskFormSchema>;
export type WallTime = Pick<TaskForm, 'anchorLocalDate' | 'localTime'>;

export const wallTimeString = ({ anchorLocalDate, localTime }: WallTime) =>
  `${anchorLocalDate}T${localTime}`;

// The native picker returns the edited field in UTC, without interpreting it in the device zone.
export function applyPickerSelection(
  fields: WallTime,
  mode: 'date' | 'time',
  selected: Date,
): WallTime {
  const iso = selected.toISOString();
  return mode === 'date'
    ? { ...fields, anchorLocalDate: iso.slice(0, 10) }
    : { ...fields, localTime: `${iso.slice(11, 16)}:00` };
}

export function onceTask(form: TaskForm): TaskInput {
  return {
    ...taskFormSchema.parse(form),
    recurrence: { version: 2, frequency: 'ONCE', interval: 1 },
    alertSettings: {},
    enabled: true,
    tagIds: [],
    priority: 'NORMAL',
  };
}

const pad = (value: number) => String(value).padStart(2, '0');

export function suggestedTaskTime(now = new Date()): Date {
  const minTarget = new Date(now.getTime() + 5 * 60_000);
  const remainder = minTarget.getMinutes() % 5;
  const roundedMinutes =
    remainder === 0 && minTarget.getSeconds() === 0 && minTarget.getMilliseconds() === 0
      ? 0
      : 5 - remainder;
  const next = new Date(minTarget.getTime());
  next.setMinutes(next.getMinutes() + roundedMinutes, 0, 0);
  return next;
}

export function localFields(date: Date): WallTime {
  return {
    anchorLocalDate: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    localTime: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  };
}
