import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeRecurrence,
  describeRecurrenceShort,
  formatAlertTime,
  formatReminderClock,
  formatReminderDate,
  formatReminderDateWithRelative,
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

test('describes workdays, weekend, monthly and yearly rules concisely', () => {
  assert.equal(
    describeRecurrenceShort({
      version: 2,
      frequency: 'WEEKLY',
      interval: 1,
      byWeekdays: [1, 2, 3, 4, 5],
    }),
    '每天（工作日）',
  );
  assert.equal(
    describeRecurrence({
      anchorLocalDate: '2026-12-06',
      recurrence: {
        version: 2,
        frequency: 'WEEKLY',
        interval: 1,
        byWeekdays: [5, 1, 3, 2, 4],
        end: { kind: 'COUNT', count: 20 },
      },
    }),
    '每天（工作日） · 共 20 期',
  );
  assert.equal(
    describeRecurrenceShort({
      version: 2,
      frequency: 'WEEKLY',
      interval: 1,
      byWeekdays: [6, 7],
    }),
    '每周末',
  );
  assert.equal(
    describeRecurrenceShort({
      version: 2,
      frequency: 'YEARLY',
      interval: 1,
      yearPattern: { month: 12, day: 6 },
    }),
    '每年 12 月 6 日',
  );
  assert.equal(
    describeRecurrenceShort({
      version: 2,
      frequency: 'MONTHLY',
      interval: 1,
      monthPattern: { kind: 'LAST_DAY' },
    }),
    '每月末',
  );
});

test('relative date label keeps full year to avoid ambiguity', () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Shanghai';
    resetReminderDateFormats();
    const base = Date.parse('2026-12-06T08:00:00+08:00');
    assert.equal(
      formatReminderDateWithRelative(Date.parse('2026-12-06T18:00:00+08:00'), base),
      '今天 · 2026 年 12 月 6 日',
    );
    assert.equal(
      formatReminderDateWithRelative(Date.parse('2026-12-07T09:00:00+08:00'), base),
      '明天 · 2026 年 12 月 7 日',
    );
    assert.equal(
      formatReminderDateWithRelative(Date.parse('2027-01-01T09:00:00+08:00'), base),
      '2027 年 1 月 1 日',
    );
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
    resetReminderDateFormats();
  }
});
