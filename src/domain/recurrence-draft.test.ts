import assert from 'node:assert/strict';
import test from 'node:test';
import { initialRecurrence, recurrenceDraft, ruleFromDraft } from './recurrence-draft.ts';
import { isWorkdaysRule, previewFutureLocalDateTimes, recurrenceSchema } from './recurrence.ts';

test('WORKDAYS draft converts to WEEKLY Mon-Fri rule and round-trips cleanly', () => {
  const anchor = new Date('2026-12-06T00:00:00Z');
  const rule = ruleFromDraft(
    { ...initialRecurrence, frequency: 'WORKDAYS', endKind: 'COUNT', count: '10' },
    anchor,
  );
  assert.deepEqual(rule, {
    version: 2,
    frequency: 'WEEKLY',
    interval: 1,
    byWeekdays: [1, 2, 3, 4, 5],
    end: { kind: 'COUNT', count: 10 },
  });
  assert.equal(recurrenceSchema.safeParse(rule).success, true);
  assert.equal(isWorkdaysRule(rule), true);

  const restored = recurrenceDraft(rule);
  assert.equal(restored.frequency, 'WORKDAYS');
  assert.deepEqual(restored.weekdays, [1, 2, 3, 4, 5]);
  assert.equal(restored.endKind, 'COUNT');
  assert.equal(restored.count, '10');
});

test('every-2-weeks Mon-Fri stays WEEKLY and is not misclassified as WORKDAYS', () => {
  const rule = {
    version: 2 as const,
    frequency: 'WEEKLY' as const,
    interval: 2,
    byWeekdays: [1, 2, 3, 4, 5],
  };
  assert.equal(isWorkdaysRule(rule), false);
  assert.equal(recurrenceDraft(rule).frequency, 'WEEKLY');
});

test('WORKDAYS live preview skips Saturday and Sunday', () => {
  const rule = ruleFromDraft(
    { ...initialRecurrence, frequency: 'WORKDAYS' },
    new Date('2026-12-04T00:00:00Z'),
  );
  // 2026-12-04 is Friday; 10:00 local time in Asia/Shanghai -> 02:00Z
  const nowMs = Date.parse('2026-12-04T01:00:00Z');
  const preview = previewFutureLocalDateTimes(
    '2026-12-04',
    '10:00:00',
    rule,
    4,
    nowMs,
    'Asia/Shanghai',
  );
  assert.deepEqual(preview, [
    '2026-12-04T10:00:00',
    '2026-12-07T10:00:00',
    '2026-12-08T10:00:00',
    '2026-12-09T10:00:00',
  ]);
});

test('MONTHLY and YEARLY drafts preserve explicit day/monthDay independently of anchor', () => {
  const anchor = new Date('2026-12-06T00:00:00Z');
  const monthly = ruleFromDraft(
    { ...initialRecurrence, frequency: 'MONTHLY', monthKind: 'DAY_OF_MONTH', monthDay: '31' },
    anchor,
  );
  assert.deepEqual(monthly, {
    version: 2,
    frequency: 'MONTHLY',
    interval: 1,
    monthPattern: { kind: 'DAY_OF_MONTH', day: 31 },
  });

  const yearly = ruleFromDraft(
    { ...initialRecurrence, frequency: 'YEARLY', yearMonth: '2', yearDay: '29' },
    anchor,
  );
  assert.deepEqual(yearly, {
    version: 2,
    frequency: 'YEARLY',
    interval: 1,
    yearPattern: { month: 2, day: 29 },
  });
  assert.equal(recurrenceSchema.safeParse(yearly).success, true);
  assert.deepEqual(
    previewFutureLocalDateTimes(
      '2026-12-06',
      '09:00:00',
      yearly,
      3,
      Date.parse('2026-12-06T00:00:00Z'),
      'Asia/Shanghai',
    ),
    ['2027-02-28T09:00:00', '2028-02-29T09:00:00', '2029-02-28T09:00:00'],
  );
});
