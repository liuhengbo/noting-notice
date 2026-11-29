import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatAlertTime,
  formatReminderClock,
  formatReminderDate,
  resetReminderDateFormats,
} from './task-display.ts';

test('reminder formats can be refreshed after the device time zone changes', () => {
  const original = process.env.TZ;
  const timestamp = Date.UTC(2027, 0, 1, 20, 30);
  try {
    process.env.TZ = 'Etc/UTC';
    resetReminderDateFormats();
    const utc = [
      formatAlertTime(timestamp),
      formatReminderClock(timestamp),
      formatReminderDate(timestamp),
    ];
    process.env.TZ = 'Asia/Shanghai';
    resetReminderDateFormats();
    const local = [
      formatAlertTime(timestamp),
      formatReminderClock(timestamp),
      formatReminderDate(timestamp),
    ];
    assert.notEqual(local[0], utc[0]);
    assert.notEqual(local[1], utc[1]);
    assert.notEqual(local[2], utc[2]);
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
    resetReminderDateFormats();
  }
});
