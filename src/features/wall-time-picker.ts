import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { applyPickerSelection, wallTimeString, type WallTime } from '../domain/task-input';
import { openWallTimePicker } from './calm-date-time-picker';

export function pickWallPart(
  mode: 'date' | 'time',
  fields: WallTime,
  onPick: (fields: WallTime) => void,
  earliestDate?: string,
) {
  if (openWallTimePicker({ mode, fields, onPick, earliestDate })) return;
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
