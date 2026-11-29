import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { applyPickerSelection, wallTimeString, type WallTime } from '../domain/task-input';

export function pickWallPart(
  mode: 'date' | 'time',
  fields: WallTime,
  onPick: (fields: WallTime) => void,
  earliestDate?: string,
) {
  // The picker edits calendar fields. Kotlin resolves these fields in the device zone when scheduling.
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
