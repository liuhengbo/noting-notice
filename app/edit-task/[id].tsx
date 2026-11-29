import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import type { TaskInput } from '../../contracts/domain';
import { errorMessage, reminder } from '../../src/features/native';
import { TaskForm } from '../../src/features/task-form';
import { Heading, Page, Panel } from '../../src/features/ui';

type Draft = { input: TaskInput; revision: number };
export default function EditTask() {
  const { id, occurrenceId } = useLocalSearchParams<{ id: string; occurrenceId?: string }>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let valid = true;
    async function load() {
      setError('');
      try {
        const details = await reminder.getTaskDetails(id);
        if (!details || details.task.lifecycle !== 'ACTIVE') {
          if (valid) setError('这个计划已经归档或删除。');
          return;
        }
        const from = occurrenceId ? await reminder.getTaskEditOccurrence(id, occurrenceId) : null;
        if (valid)
          setDraft({ input: { ...details.task.input, ...from }, revision: details.task.revision });
      } catch (failure) {
        if (valid) setError(errorMessage(failure));
      }
    }
    void load();
    return () => {
      valid = false;
    };
  }, [id, occurrenceId, retry]);
  if (draft) {
    return (
      <TaskForm
        initial={draft.input}
        edit={{ taskId: id, revision: draft.revision, fromOccurrenceId: occurrenceId }}
      />
    );
  }
  return (
    <Page>
      {error ? (
        <Panel>
          <Heading>无法打开编辑</Heading>
          <Text accessibilityLiveRegion="polite">{error}</Text>
          <Button onPress={() => setRetry((value) => value + 1)}>重试</Button>
        </Panel>
      ) : (
        <ActivityIndicator accessibilityLabel="正在读取计划" />
      )}
    </Page>
  );
}
