import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { makeAlertDraft, serializeAlertDraft } from './alert-config.ts';

test('task alert draft keeps unspecified options inheritable and notifications one-shot by default', () => {
  assert.deepEqual(serializeAlertDraft(makeAlertDraft()), {});
  assert.deepEqual(
    serializeAlertDraft({
      ...makeAlertDraft(),
      repeatNotification: true,
      notificationInterval: '8',
    }),
    { repeatNotification: true, notificationRepeatMinutes: 8 },
  );
});

test('explicit sound, vibration and quiet-time choices survive a task form round trip', () => {
  const settings = {
    vibrate: false,
    ringtoneId: 'system',
    quietHoursOverride: { enabled: false, start: '23:00:00', end: '07:00:00' },
  };
  assert.deepEqual(serializeAlertDraft(makeAlertDraft(settings)), settings);
});

test('alert policy rejects invalid ranges, equal enabled quiet boundaries and raw URI strings', () => {
  assert.throws(() => serializeAlertDraft({ ...makeAlertDraft(), duration: '601' }), /响铃时长/);
  assert.throws(
    () => serializeAlertDraft({ ...makeAlertDraft(), ringtoneId: 'content://media/example' }),
    /铃声/,
  );
  assert.throws(
    () =>
      serializeAlertDraft({
        ...makeAlertDraft(),
        quietMode: 'enabled',
        quietStart: '08:00:00',
        quietEnd: '08:00:00',
      }),
    /安静时段/,
  );
});
