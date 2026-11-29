import { z } from 'zod';
import type { AlertSettings } from '../../contracts/domain';

type Preference = 'inherit' | 'enabled' | 'disabled';

export interface AlertDraft {
  duration: string;
  alarmInterval: string;
  notificationInterval: string;
  repeatNotification: boolean;
  vibrate: Preference;
  quietMode: Preference;
  quietStart: string;
  quietEnd: string;
  ringtoneId: string | null;
}

export function makeAlertDraft(input: Partial<AlertSettings> = {}): AlertDraft {
  const choice = (value: boolean | undefined): Preference =>
    value === undefined ? 'inherit' : value ? 'enabled' : 'disabled';
  return {
    duration: input.ringingDurationSeconds?.toString() ?? '',
    alarmInterval: input.autoRepeatIntervalMinutes?.toString() ?? '',
    notificationInterval: input.notificationRepeatMinutes?.toString() ?? '',
    repeatNotification: input.repeatNotification ?? false,
    vibrate: choice(input.vibrate),
    quietMode: choice(input.quietHoursOverride?.enabled),
    quietStart: input.quietHoursOverride?.start ?? '',
    quietEnd: input.quietHoursOverride?.end ?? '',
    ringtoneId: input.ringtoneId ?? null,
  };
}

const clock = z.iso.time({ precision: 0 });
const tone = z.string().regex(/^(system|android-tone:[a-f0-9]{64})$/);

function interval(value: string, label: string, max: number, required: boolean) {
  const text = value.trim();
  if (!required && !text) return undefined;
  if (!/^\d+$/.test(text) || !z.number().int().min(1).max(max).safeParse(Number(text)).success) {
    throw new Error(`${label}须为 1–${max} 的整数。`);
  }
  return Number(text);
}

export function serializeAlertDraft(draft: AlertDraft, global = false): Partial<AlertSettings> {
  const settings: Partial<AlertSettings> = {};
  const duration = interval(draft.duration, '响铃时长', 600, global);
  const alarm = interval(draft.alarmInterval, '闹钟重响间隔', 10_080, global);
  const notification = interval(draft.notificationInterval, '重复通知间隔', 10_080, global);
  if (duration !== undefined) settings.ringingDurationSeconds = duration;
  if (alarm !== undefined) settings.autoRepeatIntervalMinutes = alarm;
  if (notification !== undefined) settings.notificationRepeatMinutes = notification;
  if (!global && draft.repeatNotification) settings.repeatNotification = true;
  if (draft.vibrate !== 'inherit') settings.vibrate = draft.vibrate === 'enabled';
  if (draft.ringtoneId !== null) {
    if (!tone.safeParse(draft.ringtoneId).success) throw new Error('铃声选择无效。');
    settings.ringtoneId = draft.ringtoneId;
  }
  if (draft.quietMode !== 'inherit') {
    const enabled = draft.quietMode === 'enabled';
    const { quietStart: start, quietEnd: end } = draft;
    if (
      !clock.safeParse(start).success ||
      !clock.safeParse(end).success ||
      (enabled && start === end)
    ) {
      throw new Error('请选择不同的安静时段开始和结束时间。');
    }
    settings.quietHoursOverride = { enabled, start, end };
  }
  return settings;
}
