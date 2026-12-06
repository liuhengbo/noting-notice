import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { decodeCreateDraft, type CreateDraftValues } from '../src/domain/create-draft';
import { errorMessage, reminder } from '../src/features/native';
import { TaskForm } from '../src/features/task-form';
import { Page, Panel, styles } from '../src/features/ui';

export default function CreateReminder() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const [draft, setDraft] = useState<{
    revision: number;
    body: string | null;
    values: CreateDraftValues | null;
  } | null>(null);
  const [invalidRevision, setInvalidRevision] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setError('');
      setInvalidRevision(null);
      try {
        const snapshot = await reminder.getCreateDraft();
        if (!active) return;
        setInvalidRevision(snapshot.revision);
        const values = snapshot.body === null ? null : decodeCreateDraft(snapshot.body);
        setDraft({ ...snapshot, values });
        setInvalidRevision(null);
      } catch (failure) {
        if (active) setError(errorMessage(failure));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [attempt]);

  function clearInvalid() {
    if (invalidRevision === null || clearing) return;
    Alert.alert('清除无法读取的草稿？', '可以清除草稿后重新填写提醒。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清除',
        style: 'destructive',
        onPress: async () => {
          setClearing(true);
          try {
            const revision = await reminder.saveCreateDraft(invalidRevision, null);
            setDraft({ revision, body: null, values: null });
          } catch (failure) {
            setError(errorMessage(failure));
          } finally {
            setClearing(false);
          }
        },
      },
    ]);
  }

  if (draft !== null) return <TaskForm createDraft={draft} defaultDate={date} />;
  return (
    <Page>
      {error ? (
        <Panel>
          <Text accessibilityLiveRegion="polite">{error}</Text>
          <Button
            disabled={clearing}
            contentStyle={styles.button}
            onPress={() => setAttempt((n) => n + 1)}
          >
            重试
          </Button>
          {invalidRevision !== null && (
            <Button disabled={clearing} contentStyle={styles.button} onPress={clearInvalid}>
              清除草稿
            </Button>
          )}
        </Panel>
      ) : (
        <ActivityIndicator accessibilityLabel="正在读取草稿" />
      )}
    </Page>
  );
}
