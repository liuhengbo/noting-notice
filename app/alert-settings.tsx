import { randomUUID } from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Button, Text, useTheme } from 'react-native-paper';
import { makeAlertDraft, serializeAlertDraft, type AlertDraft } from '../src/domain/alert-config';
import { AlertOptions } from '../src/features/alert-options';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type AlertDefaults,
} from '../src/features/native';
import { formatAlertTime } from '../src/features/task-display';
import { Heading, Hint, Page, Panel, styles } from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

export default function AlertSettingsPage() {
  const { tone } = useTheme<AppTheme>();
  const [defaults, setDefaults] = useState<AlertDefaults | null>(null);
  const [draft, setDraft] = useState<AlertDraft | null>(null);
  const [lastAudio, setLastAudio] = useState<{ atMs: number; message: string | null } | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ key: string; id: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const values = await reminder.getAlertDefaults();
      setDefaults(values);
      setDraft(makeAlertDraft(values.policy));
      setError('');
      setLastAudio(await reminder.getLatestAudioStatus());
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function save() {
    if (!defaults || !draft || busy) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const policy = serializeAlertDraft(draft, true);
      const key = JSON.stringify([policy, defaults.revision]);
      if (pending.current?.key !== key) pending.current = { key, id: randomUUID() };
      const result = await reminder.updateAlertDefaults(
        policy,
        pending.current.id,
        defaults.revision,
      );
      pending.current = null;
      await load();
      setMessage(scheduleMessage(result) || '默认提醒设置已保存。');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      {lastAudio?.message && (
        <Panel>
          <Heading>最近一次响铃</Heading>
          <Hint>{formatAlertTime(lastAudio.atMs)}</Hint>
          <Text accessibilityLiveRegion="polite" style={{ color: tone.warning }}>
            {lastAudio.message}
          </Text>
        </Panel>
      )}
      {!draft && !error && <ActivityIndicator accessibilityLabel="正在读取提醒默认值" />}
      {defaults && draft && (
        <>
          <AlertOptions
            value={draft}
            defaults={defaults.policy}
            onChange={(next) => {
              setDraft(next);
              setMessage('');
            }}
          />
          {!!message && (
            <Panel>
              <Text accessibilityLiveRegion="polite">{message}</Text>
            </Panel>
          )}
          <Button
            mode="contained"
            contentStyle={styles.button}
            disabled={busy}
            loading={busy}
            onPress={save}
          >
            保存默认设置
          </Button>
        </>
      )}
      {!!error && (
        <Panel>
          <Text accessibilityLiveRegion="polite" style={{ color: tone.danger }}>
            {error}
          </Text>
          {!draft && <Button onPress={load}>重试</Button>}
        </Panel>
      )}
    </Page>
  );
}
