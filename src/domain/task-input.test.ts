import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  applyPickerSelection,
  onceTask,
  suggestedTaskTime,
  taskFormSchema,
  wallTimeString,
} from './task-input.ts';

const valid = {
  title: '  房租  ',
  note: '',
  mode: 'ALARM' as const,
  anchorLocalDate: '2028-02-29',
  localTime: '09:00:00',
};

test('TC-S-001: creates a single primary reminder and trims the title', () => {
  assert.equal(onceTask(valid).title, '房租');
  assert.deepEqual(onceTask(valid).recurrence, { version: 2, frequency: 'ONCE', interval: 1 });
});

test('TC-R-013: rejects nonexistent local dates and out-of-range clock times', () => {
  assert.equal(
    taskFormSchema.safeParse({ ...valid, anchorLocalDate: '2027-02-29' }).success,
    false,
  );
  assert.equal(taskFormSchema.safeParse({ ...valid, localTime: '24:00:00' }).success, false);
});

test('FR-001: checks Unicode code points and rejects embedded NUL', () => {
  assert.equal(taskFormSchema.safeParse({ ...valid, title: '𠮷'.repeat(100) }).success, true);
  assert.equal(taskFormSchema.safeParse({ ...valid, title: '𠮷'.repeat(101) }).success, false);
  assert.equal(taskFormSchema.safeParse({ ...valid, note: '甲'.repeat(4001) }).success, false);
  assert.equal(taskFormSchema.safeParse({ ...valid, note: '甲\0乙' }).success, false);
});

test('TC-R-016: editing one calendar field preserves a wall time in a DST gap', () => {
  const fields = { anchorLocalDate: '2027-03-13', localTime: '02:45:00' };
  const intoGap = applyPickerSelection(fields, 'date', new Date('2027-03-14T00:00:00Z'));
  assert.equal(wallTimeString(intoGap), '2027-03-14T02:45:00');
  const timeEdit = applyPickerSelection(intoGap, 'time', new Date('2000-01-01T02:30:00Z'));
  assert.equal(wallTimeString(timeEdit), '2027-03-14T02:30:00');
});

test('suggestedTaskTime rounds up to clean 5-minute marks at least 5 minutes ahead', () => {
  const fromExact = suggestedTaskTime(new Date(2026, 11, 6, 16, 0, 0, 0));
  assert.equal(fromExact.getHours(), 16);
  assert.equal(fromExact.getMinutes(), 5);
  assert.equal(fromExact.getSeconds(), 0);

  const fromOdd = suggestedTaskTime(new Date(2026, 11, 6, 16, 2, 15, 0));
  assert.equal(fromOdd.getHours(), 16);
  assert.equal(fromOdd.getMinutes(), 10);
  assert.equal(fromOdd.getSeconds(), 0);
});
