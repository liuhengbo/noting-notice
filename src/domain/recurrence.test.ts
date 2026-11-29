import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { previewDates, recurrenceSchema, resolveWallTime } from './recurrence.ts';
import type { RecurrenceRuleV2 } from '../../contracts/domain';

type Vector = {
  id: string;
  anchorLocalDate: string;
  localTime: string;
  rule: RecurrenceRuleV2;
  expectedLocalDates: string[];
  expectedUtc?: string[];
  zoneId?: string;
  fromLocalDate?: string;
  effectiveFromLocalDate?: string;
  effectiveUntilExclusiveLocalDate?: string;
  limit?: number;
};
const fixture: { cases: Vector[] } = JSON.parse(
  readFileSync(new URL('../../fixtures/recurrence_vectors.json', import.meta.url), 'utf8'),
);
for (const vector of fixture.cases) {
  test(`TC-R-025: ${vector.id}`, () => {
    const dates = previewDates(
      vector.anchorLocalDate,
      vector.rule,
      vector.limit ?? vector.expectedLocalDates.length,
      vector,
    );
    assert.deepEqual(dates, vector.expectedLocalDates);
    if (vector.zoneId && vector.expectedUtc) {
      assert.deepEqual(
        dates.map((date) => resolveWallTime(`${date}T${vector.localTime}`, vector.zoneId!)),
        vector.expectedUtc.map(Date.parse),
      );
    }
  });
}

test('TC-R-013: rejects invalid and incompatible rule fields', () => {
  for (const rule of [
    { version: 2, frequency: 'DAILY', interval: 0 },
    { version: 2, frequency: 'WEEKLY', interval: 1, byWeekdays: [] },
    { version: 2, frequency: 'YEARLY', interval: 1, yearPattern: { month: 2, day: 30 } },
    {
      version: 2,
      frequency: 'MONTHLY',
      interval: 1,
      monthPattern: { kind: 'NTH_WEEKDAY', ordinal: 6, weekday: 1 },
    },
    { version: 2, frequency: 'DAILY', interval: 1, byWeekdays: [1] },
    { version: 2, frequency: 'DAILY', interval: 3651 },
  ])
    assert.equal(recurrenceSchema.safeParse(rule).success, false);
});
