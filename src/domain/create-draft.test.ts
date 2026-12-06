import assert from 'node:assert/strict';
import test from 'node:test';
import { makeAlertDraft } from './alert-config.ts';
import { decodeCreateDraft, encodeCreateDraft, type CreateDraftValues } from './create-draft.ts';

const input: CreateDraftValues = {
  title: '',
  note: '完成后提醒我整理资料',
  mode: 'ALARM',
  priority: 'IMPORTANT',
  categoryId: '5ba652a5-60d9-4a79-a494-97692cc74f07',
  tagIds: [],
  wall: { anchorLocalDate: '2027-01-02', localTime: '09:30:00' },
  rule: {
    frequency: 'WEEKLY',
    interval: '',
    weekdays: [2, 4],
    monthKind: 'DAY_OF_MONTH',
    monthDay: '',
    yearMonth: '',
    yearDay: '',
    weekday: 1,
    ordinal: 1,
    endKind: 'COUNT',
    count: 'abc',
    until: '',
  },
  alertDraft: { ...makeAlertDraft(), alarmInterval: 'abc', quietMode: 'disabled' },
};

test('FR-058: restores unfinished inputs without coercing invalid values', () => {
  assert.deepEqual(decodeCreateDraft(encodeCreateDraft(input)), input);
});

test('FR-058: refuses unreadable and unsupported draft snapshots', () => {
  assert.throws(() => decodeCreateDraft('{'), /无法读取/);
  assert.throws(() => decodeCreateDraft(JSON.stringify({ version: 2, values: input })), /无法读取/);
});

test('WORKDAYS draft snapshots round-trip cleanly', () => {
  const workdaysDraft: CreateDraftValues = {
    ...input,
    rule: {
      ...input.rule,
      frequency: 'WORKDAYS',
      interval: '1',
      weekdays: [1, 2, 3, 4, 5],
      customAnchor: true,
    },
  };
  assert.deepEqual(decodeCreateDraft(encodeCreateDraft(workdaysDraft)), workdaysDraft);
});
