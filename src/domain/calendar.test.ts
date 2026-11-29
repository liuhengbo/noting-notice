import { Temporal } from '@js-temporal/polyfill';
import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarWeeks } from './calendar.ts';

test('TC-U-001: a calendar month aligns to Monday and has no extra week when February fits', () => {
  const weeks = calendarWeeks(Temporal.PlainYearMonth.from('2027-02'));
  assert.equal(weeks.length, 4);
  assert.equal(weeks[0][0], '2027-02-01');
  assert.equal(weeks[3][6], '2027-02-28');
});

test('TC-U-001: leap-day month cells preserve their actual dates', () => {
  const weeks = calendarWeeks(Temporal.PlainYearMonth.from('2028-02'));
  assert.equal(weeks[0][0], null);
  assert.equal(weeks[0][1], '2028-02-01');
  assert.equal(weeks[4][1], '2028-02-29');
  assert.equal(weeks[4][2], null);
});
