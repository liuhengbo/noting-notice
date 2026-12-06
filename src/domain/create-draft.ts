import { z } from 'zod';
import type { AlertDraft } from './alert-config';
import type { RecurrenceDraft } from './recurrence-draft';

const preference = z.enum(['inherit', 'enabled', 'disabled']);
const input = z.string();
const weekday = z.literal([1, 2, 3, 4, 5, 6, 7]);

const rule = z.object({
  frequency: z.enum(['ONCE', 'DAILY', 'WORKDAYS', 'WEEKLY', 'MONTHLY', 'YEARLY']),
  interval: input,
  weekdays: z.array(weekday).max(7),
  monthKind: z.enum(['DAY_OF_MONTH', 'LAST_DAY', 'NTH_WEEKDAY', 'LAST_WEEKDAY']),
  monthDay: input,
  yearMonth: input,
  yearDay: input,
  weekday,
  ordinal: z.literal([1, 2, 3, 4, 5]),
  endKind: z.enum(['NEVER', 'COUNT', 'UNTIL_LOCAL_DATE']),
  count: input,
  until: input,
  customAnchor: z.boolean().optional(),
}) satisfies z.ZodType<RecurrenceDraft>;

const alertDraft = z.object({
  duration: input,
  alarmInterval: input,
  notificationInterval: input,
  repeatNotification: z.boolean(),
  vibrate: preference,
  quietMode: preference,
  quietStart: z.union([z.literal(''), z.iso.time({ precision: 0 })]),
  quietEnd: z.union([z.literal(''), z.iso.time({ precision: 0 })]),
  ringtoneId: z
    .string()
    .regex(/^(system|android-tone:[a-f0-9]{64})$/)
    .nullable(),
}) satisfies z.ZodType<AlertDraft>;

const values = z.object({
  title: z.string(),
  note: z.string(),
  mode: z.enum(['ALARM', 'NOTIFICATION']),
  priority: z.enum(['NORMAL', 'IMPORTANT']),
  categoryId: z.uuid().nullable(),
  tagIds: z.array(z.uuid()),
  wall: z.object({ anchorLocalDate: z.iso.date(), localTime: z.iso.time({ precision: 0 }) }),
  rule,
  alertDraft,
});

const schema = z.object({ version: z.literal(1), values });

export type CreateDraftValues = Omit<z.infer<typeof values>, 'rule'> & { rule: RecurrenceDraft };

export function encodeCreateDraft(values: CreateDraftValues) {
  return JSON.stringify({ version: 1, values });
}

export function decodeCreateDraft(body: string): CreateDraftValues {
  try {
    return schema.parse(JSON.parse(body)).values;
  } catch {
    throw new Error('无法读取已保存的草稿。');
  }
}
