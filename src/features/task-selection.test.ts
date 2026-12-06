import assert from 'node:assert/strict';
import test from 'node:test';
import type { TaskSummary } from './native';
import { defaultFilters, selectTasks } from './task-selection.ts';

function task(id: string, due: number | null, important = false): TaskSummary {
  return {
    id,
    revision: 1,
    lifecycle: 'ACTIVE',
    categoryName: '生活',
    nextAlertAtMs: due,
    segmentId: 'segment',
    effectiveFromLocalDate: '2027-01-01',
    updatedAtMs: 0,
    createdAtMs: 0,
    input: {
      title: '提醒',
      note: '周末去超市',
      mode: 'ALARM',
      enabled: true,
      recurrence: { version: 2, frequency: 'ONCE', interval: 1 },
      anchorLocalDate: '2027-01-01',
      localTime: '08:00:00',
      categoryId: 'life',
      tagIds: ['grocery'],
      priority: important ? 'IMPORTANT' : 'NORMAL',
      alertSettings: {},
    },
  };
}

test('TC-U-005: combines status, labels, mode and priority with stable sorting', () => {
  const tasks = [task('c', 3), task('b', 1), task('z', null), task('d', 20, true), task('a', 1)];
  const tagNames = new Map([['grocery', 'Ｇｒｏｃｅｒｙ']]);
  assert.deepEqual(
    selectTasks(tasks, defaultFilters, '', tagNames).map(({ id }) => id),
    ['d', 'a', 'b', 'c', 'z'],
  );
  const filters = {
    ...defaultFilters,
    status: '活动' as const,
    category: 'life',
    tag: 'grocery',
    mode: 'ALARM' as const,
    priority: 'IMPORTANT' as const,
  };
  assert.deepEqual(
    selectTasks(tasks, filters, 'grocery', tagNames).map(({ id }) => id),
    ['d'],
  );
  assert.deepEqual(selectTasks(tasks, { ...filters, category: 'none' }, '超市', tagNames), []);
  assert.equal(selectTasks(tasks, defaultFilters, '超市', tagNames).length, 5);
});

test('FR-055: sorting and combined search stay stable with 1000 tasks', () => {
  const tasks = Array.from({ length: 1000 }, (_, index) => {
    const entry = task(String(index).padStart(4, '0'), 1, index % 5 === 0);
    entry.input.title = `计划 ${index}`;
    entry.input.note = index % 10 === 0 ? 'ＡＡ 采购' : '日常';
    return entry;
  });
  const filters = { ...defaultFilters, frequency: 'ONCE' as const, priority: 'IMPORTANT' as const };
  const tagNames = new Map<string, string>();
  const first = selectTasks(tasks, filters, 'aa 采购', tagNames).map(({ id }) => id);
  const second = selectTasks([...tasks].reverse(), filters, 'ＡＡ 采购', tagNames).map(
    ({ id }) => id,
  );
  assert.equal(first.length, 100);
  assert.equal(first[0], '0000');
  assert.equal(first.at(-1), '0990');
  assert.deepEqual(first, second);
});

test('WORKDAYS frequency filter matches Mon-Fri weekly interval=1 rules only', () => {
  const workday = task('workday', 10);
  workday.input.recurrence = {
    version: 2,
    frequency: 'WEEKLY',
    interval: 1,
    byWeekdays: [1, 2, 3, 4, 5],
  };
  const biweeklyWorkday = task('biweekly', 20);
  biweeklyWorkday.input.recurrence = {
    version: 2,
    frequency: 'WEEKLY',
    interval: 2,
    byWeekdays: [1, 2, 3, 4, 5],
  };
  const daily = task('daily', 30);
  daily.input.recurrence = { version: 2, frequency: 'DAILY', interval: 1 };

  const result = selectTasks(
    [workday, biweeklyWorkday, daily],
    { ...defaultFilters, frequency: 'WORKDAYS' },
    '',
    new Map(),
  );
  assert.deepEqual(
    result.map(({ id }) => id),
    ['workday'],
  );
});
