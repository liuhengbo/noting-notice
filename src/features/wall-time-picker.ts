import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { applyPickerSelection, wallTimeString, type WallTime } from '../domain/task-input';
import { openWallTimePicker } from './calm-date-time-picker';

export function pickWallPart(
  mode: 'date' | 'time',
  fields: WallTime,
  onPick: (fields: WallTime) => void,
  earliestDate?: string,
  title?: string,
) {
  if (openWallTimePicker({ mode, fields, onPick, earliestDate, title })) return;
  // Fallback when rendered outside WallTimePickerHost.
  DateTimePickerAndroid.open({
    mode,
    value: new Date(`${wallTimeString(fields)}Z`),
    timeZoneName: 'UTC',
    is24Hour: true,
    minimumDate:
      mode === 'date' && earliestDate ? new Date(`${earliestDate}T00:00:00Z`) : undefined,
    onChange: (event, date) => {
      if (event.type !== 'set' || !date) return;
      onPick(applyPickerSelection(fields, mode, date));
    },
  });
}

export function pickWallDateTime(
  fields: WallTime,
  onPick: (fields: WallTime) => void,
  options?: { earliestDate?: string; title?: string; initialTab?: 'date' | 'time' },
) {
  if (
    openWallTimePicker({
      mode: 'datetime',
      fields,
      onPick,
      earliestDate: options?.earliestDate,
      title: options?.title,
      initialTab: options?.initialTab,
    })
  ) {
    return;
  }
  pickWallPart(
    'date',
    fields,
    (date) => pickWallPart('time', date, onPick),
    options?.earliestDate,
    options?.title,
  );
}

export function pickMonthDay(
  month: number,
  day: number,
  onPick: (month: number, day: number) => void,
  title?: string,
) {
  openWallTimePicker({ mode: 'monthDay', month, day, onPick, title });
}

export function pickDayOfMonth(day: number, onPick: (day: number) => void, title?: string) {
  openWallTimePicker({ mode: 'dayOfMonth', day, onPick, title });
}
