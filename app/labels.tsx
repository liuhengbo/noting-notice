import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { ActivityIndicator, Button, Dialog, Portal, Text, TextInput } from 'react-native-paper';
import {
  errorMessage,
  reminder,
  type LabelKind,
  type TaskLabel,
  type TaskLabels,
} from '../src/features/native';
import { Heading, Hint, Page, Panel, styles } from '../src/features/ui';

const kindText = { CATEGORY: '分类', TAG: '标签' };
const kinds = ['CATEGORY', 'TAG'] as const;

export default function LabelsPage() {
  const [labels, setLabels] = useState<TaskLabels | null>(null);
  const [editing, setEditing] = useState<{ kind: LabelKind; id: string | null } | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const data = await reminder.getTaskLabels();
      if (id === request.current) setLabels(data);
    } catch (failure) {
      if (id === request.current) setError(errorMessage(failure));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const updates = reminder.addListener('reminderDataChanged', refresh);
      return () => {
        request.current++;
        updates.remove();
      };
    }, [refresh]),
  );

  function edit(kind: LabelKind, label?: TaskLabel) {
    setName(label?.name ?? '');
    setError('');
    setEditing({ kind, id: label?.id ?? null });
  }

  async function run(operation: () => Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setError('');
    setBusy(true);
    try {
      await operation();
      setEditing(null);
      await refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function remove(kind: LabelKind, label: TaskLabel) {
    const description =
      kind === 'CATEGORY' ? '相关任务会移到未分类。' : '相关任务会移除此标签并保留。';
    Alert.alert(`删除${kindText[kind]}「${label.name}」？`, description, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => void run(() => reminder.deleteTaskLabel(kind, label.id)),
      },
    ]);
  }

  return (
    <Page>
      {!labels && !error && <ActivityIndicator accessibilityLabel="正在读取分类与标签" />}
      {!editing && !!error && (
        <Panel>
          <Text accessibilityLiveRegion="polite">{error}</Text>
          <Button
            onPress={() => {
              setError('');
              void refresh();
            }}
          >
            重试
          </Button>
        </Panel>
      )}
      {labels &&
        kinds.map((kind) => {
          const items = kind === 'CATEGORY' ? labels.categories : labels.tags;
          return (
            <Panel key={kind}>
              <Heading>{kindText[kind]}</Heading>
              {kind === 'CATEGORY' && (
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  onPress={() => router.push({ pathname: '/tasks', params: { category: 'none' } })}
                >
                  未分类
                </Button>
              )}
              {items.length === 0 && <Hint>还没有自定义{kindText[kind]}。</Hint>}
              {items.map((label) => (
                <View key={label.id} style={styles.row}>
                  <Button
                    mode="contained-tonal"
                    contentStyle={styles.button}
                    onPress={() =>
                      router.push({
                        pathname: '/tasks',
                        params: kind === 'CATEGORY' ? { category: label.id } : { tag: label.id },
                      })
                    }
                  >
                    {label.name}
                  </Button>
                  <Button
                    disabled={busy}
                    contentStyle={styles.button}
                    accessibilityLabel={`重命名 ${label.name}`}
                    onPress={() => edit(kind, label)}
                  >
                    重命名
                  </Button>
                  <Button
                    disabled={busy}
                    contentStyle={styles.button}
                    accessibilityLabel={`删除 ${label.name}`}
                    onPress={() => remove(kind, label)}
                  >
                    删除
                  </Button>
                </View>
              ))}
              <Button
                mode="outlined"
                contentStyle={styles.button}
                disabled={busy}
                onPress={() => edit(kind)}
              >
                新建{kindText[kind]}
              </Button>
            </Panel>
          );
        })}
      <Portal>
        <Dialog visible={editing !== null} dismissable={!busy} onDismiss={() => setEditing(null)}>
          {editing && (
            <>
              <Dialog.Title>
                {editing.id ? '重命名' : '新建'}
                {kindText[editing.kind]}
              </Dialog.Title>
              <Dialog.Content>
                <TextInput
                  mode="outlined"
                  label={`${kindText[editing.kind]}名称`}
                  value={name}
                  editable={!busy}
                  onChangeText={setName}
                />
                {!!error && <Text accessibilityLiveRegion="polite">{error}</Text>}
              </Dialog.Content>
              <Dialog.Actions>
                <Button
                  disabled={busy}
                  onPress={() => {
                    setEditing(null);
                    setError('');
                  }}
                >
                  取消
                </Button>
                <Button
                  loading={busy}
                  disabled={busy || !name.trim()}
                  onPress={() =>
                    void run(() => reminder.saveTaskLabel(editing.kind, editing.id, name))
                  }
                >
                  保存
                </Button>
              </Dialog.Actions>
            </>
          )}
        </Dialog>
      </Portal>
    </Page>
  );
}
